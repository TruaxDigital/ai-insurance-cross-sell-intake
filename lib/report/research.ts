import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { PROVINCES, REPORT_YEAR, type ProvinceCode } from "./options";
import { ReportContent } from "./types";
import { BANNED_PHRASES, findCopyIssues, normalizeContent } from "./copy-rules";

export const REPORT_MODEL = "claude-opus-5-5";
// Opus 5.5 can decline in rare safety categories. "default" lets the API retry on
// Anthropic's recommended fallback model inside the same call.
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[], fallbacks: "default" as const };

export class ReportGenerationError extends Error {}

let _client: Anthropic | null = null;
function client() {
  if (!process.env.ANTHROPIC_API_KEY) throw new ReportGenerationError("ANTHROPIC_API_KEY is not set on the server.");
  // Research turns with web search can take a few minutes.
  // Each step runs in its own request, capped at 300s on Vercel. Calls get an abort signal
  // from the step's deadline, so no automatic retry (a retry would blow the budget).
  return (_client ??= new Anthropic({ timeout: 280_000, maxRetries: 0 }));
}

export type Source = { url: string; title: string; pageAge: string | null };

/** Per-step time budget, kept well under Vercel's 300s function limit. */
export const STEP_BUDGET_MS = 240_000;
// Don't start another research turn unless this much time is left.
const MIN_TURN_MS = 90_000;
// Don't start the copy repair pass unless this much time is left.
const MIN_REPAIR_MS = 100_000;

function isAbort(e: unknown) {
  return e instanceof Error && (e.name === "AbortError" || e.name === "APIUserAbortError" || e.name === "TimeoutError");
}

const WRITING_RULES = `Writing rules (strict):
- Audience: a Canadian business owner. Plain language, short sentences, active voice, "you" and "your".
- No em dashes or en dashes. Use commas, parentheses or a new sentence. No emojis. No ellipses.
- Never use these words or phrases (or their -s/-ed/-ing forms): ${BANNED_PHRASES.join(", ")}.
- The brokerage is "Ai Insurance Organization" exactly. Never start a sentence with "At Ai Insurance Organization".
- Ai Insurance Organization does not operate in Quebec. Never mention Quebec.
- No fear-mongering and no promises. This is general information, not advice on any specific policy.`;

function researchPrompt(sector: string, specialty: string, province: ProvinceCode) {
  const where = PROVINCES[province];
  const who = specialty ? `${specialty} (part of the ${sector} sector)` : `the ${sector} sector`;
  return {
    system: `You are a senior commercial insurance research analyst at a Canadian brokerage. You research one industry in one province and write tight, factual briefing notes that a producer can turn into a client-facing report.

Rules for research:
- Use web search. Prefer primary and authoritative Canadian sources: federal and ${where} government sites, provincial regulators and workers compensation boards, Statistics Canada, Insurance Bureau of Canada, Canadian Centre for Occupational Health and Safety, industry associations, insurer and broker loss bulletins, court decisions (CanLII), and reputable Canadian news.
- Focus on ${REPORT_YEAR}: new or changing rules, cost pressures, claim trends, weather and climate exposure, cyber, labour, supply chain, contract requirements.
- Every number, date, rule or named case must come from a page you actually found. Note its URL next to the fact. If you cannot confirm something, leave it out.
- Do not invent claim amounts, court cases or statistics. If you cannot find real published claim examples, say so; the report will use clearly labelled illustrative scenarios instead.
- Canadian terms: CGL, E&O, cyber, D&O, commercial property, equipment breakdown, business interruption, builders risk, surety bonds, commercial auto, pollution liability, tools and equipment floater, crime and fidelity, WSIB or the provincial board.`,
    user: `Research ${who} in ${where}, Canada, for a "${REPORT_YEAR} industry report".

Write briefing notes with these sections:
1. Top 4 to 5 issues for this industry in ${where} in ${REPORT_YEAR}, each with the facts and source URLs.
2. Coverages these businesses often forget or misunderstand, and what usually goes wrong.
3. Real claim examples or published losses for this industry in Canada (with source URLs). Up to 3. If none are published, say "none found".
4. The coverage program you would recommend, core first.
5. 3 to 4 questions the owner should ask about their current insurance.

Keep notes factual and dense. Cite the URL beside each fact.`,
  };
}

export async function runResearch(sector: string, specialty: string, province: ProvinceCode, deadline = Date.now() + STEP_BUDGET_MS) {
  const { system, user } = researchPrompt(sector, specialty, province);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: user }];
  const sources = new Map<string, Source>();
  let notes = "";
  let container: string | undefined;

  for (let turn = 0; turn < 5; turn++) {
    if (turn > 0 && deadline - Date.now() < MIN_TURN_MS) break; // use what we have
    const stream = client().beta.messages.stream({
      model: REPORT_MODEL,
      max_tokens: 32000,
      system,
      messages,
      output_config: { effort: "high" },
      tools: [
        {
          type: "web_search_20260318",
          name: "web_search",
          max_uses: 10,
          user_location: { type: "approximate", country: "CA", region: PROVINCES[province], timezone: "America/Toronto" },
        },
      ],
      ...(container ? { container } : {}),
      ...FALLBACK,
    }, { signal: AbortSignal.timeout(Math.max(1_000, deadline - Date.now())) });
    let msg: Anthropic.Beta.BetaMessage;
    try {
      msg = await stream.finalMessage();
    } catch (e) {
      if (!isAbort(e)) throw e;
      if (notes.trim()) break; // keep notes from earlier turns
      throw new ReportGenerationError("The research took too long. Try again, or narrow the specialty.");
    }
    if (msg.container?.id) container = msg.container.id;

    for (const block of msg.content) {
      if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) {
          if (r.type === "web_search_result" && !sources.has(r.url))
            sources.set(r.url, { url: r.url, title: r.title, pageAge: r.page_age ?? null });
        }
      }
      if (block.type === "text") {
        notes += block.text;
        for (const c of block.citations ?? []) {
          if (c.type === "web_search_result_location" && !sources.has(c.url))
            sources.set(c.url, { url: c.url, title: c.title ?? c.url, pageAge: null });
        }
      }
    }

    if (msg.stop_reason === "refusal") throw new ReportGenerationError("The model declined this research request. Try a broader industry description.");
    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    break;
  }

  if (!notes.trim()) throw new ReportGenerationError("Research came back empty. Try again.");
  return { notes, sources: [...sources.values()] };
}

async function structure(
  sector: string,
  specialty: string,
  province: ProvinceCode,
  notes: string,
  catalog: Source[],
  repair?: { draft: ReportContent; issues: string[] },
  deadline = Date.now() + STEP_BUDGET_MS,
): Promise<ReportContent> {
  const where = PROVINCES[province];
  const catalogText = catalog
    .map((s, i) => `[${i + 1}] ${s.title} | ${s.url}${s.pageAge ? ` | page age: ${s.pageAge}` : ""}`)
    .join("\n");

  const task = repair
    ? `Here is a draft report as JSON and a list of rule breaks. Rewrite only the flagged text so every rule is met. Keep the facts, numbers, kinds and source IDs exactly as they are.

Rule breaks:
${repair.issues.join("\n")}

Draft:
${JSON.stringify(repair.draft)}`
    : `Turn these research notes into the report JSON for ${specialty || sector} in ${where}, ${REPORT_YEAR}.

Source catalog (the only URLs you may cite; use the bracket number as the source id and copy the URL exactly):
${catalogText || "(no sources found)"}

Research notes:
${notes}

Requirements:
- Only include facts that appear in the notes. Attach sourceIds for every fact that has one.
- Claim examples: mark "reported" only when the notes give a real published case with a URL from the catalog. Otherwise write a realistic scenario, mark it "illustrative", and do not give a dollar figure.
- sources: list only the catalog entries you cited, keeping their catalog numbers as ids. Publisher is the site owner. Published is the date shown on the page or "n.d.".
- The report goes to a prospect as a conversation starter from a broker. Helpful, calm, specific. No sales pressure.`;

  let res;
  try {
  res = await client().beta.messages.parse({
    model: REPORT_MODEL,
    max_tokens: 16000,
    system: `You write client-facing industry briefings for Ai Insurance Organization, a Canadian commercial insurance and surety brokerage.\n\n${WRITING_RULES}`,
    messages: [{ role: "user", content: task }],
    output_config: { effort: "medium", format: betaZodOutputFormat(ReportContent) },
    ...FALLBACK,
  }, { signal: AbortSignal.timeout(Math.max(1_000, deadline - Date.now())) });
  } catch (e) {
    if (isAbort(e)) throw new ReportGenerationError("Writing the report took too long. Try again.");
    throw e;
  }
  if (res.stop_reason === "refusal") throw new ReportGenerationError("The model declined to write this report.");
  if (res.stop_reason === "max_tokens" || !res.parsed_output) throw new ReportGenerationError("The report came back incomplete. Try again.");
  return res.parsed_output;
}

/** Drop any source not found during research, and any sourceId that no longer resolves. */
export function enforceSources(content: ReportContent, catalog: Source[]): ReportContent {
  const known = new Set(catalog.map((s) => s.url));
  const sources = content.sources.filter((s) => known.has(s.url));
  const ids = new Set(sources.map((s) => s.id));
  const keep = (xs: number[]) => xs.filter((x) => ids.has(x));
  return {
    ...content,
    sources,
    issues: content.issues.map((i) => ({ ...i, sourceIds: keep(i.sourceIds) })),
    claimExamples: content.claimExamples.map((c) => {
      const sourceIds = keep(c.sourceIds);
      // A "reported" case with no surviving source is downgraded, and its figure removed.
      if (c.kind === "reported" && sourceIds.length === 0)
        return { ...c, kind: "illustrative" as const, cost: "Costs vary with the size of the loss.", sourceIds };
      return { ...c, sourceIds };
    }),
  };
}

/** Step 2: turn saved research notes into the checked report. */
export async function writeReportContent(
  sector: string, specialty: string, province: ProvinceCode, notes: string, sources: Source[],
  deadline = Date.now() + STEP_BUDGET_MS,
) {
  let content = normalizeContent(enforceSources(await structure(sector, specialty, province, notes, sources, undefined, deadline), sources));
  let issues = findCopyIssues(content);
  if (issues.length && deadline - Date.now() > MIN_REPAIR_MS) {
    try {
      const repaired = await structure(sector, specialty, province, notes, sources, { draft: content, issues }, deadline);
      content = normalizeContent(enforceSources(repaired, sources));
      issues = findCopyIssues(content);
    } catch (e) {
      if (!(e instanceof ReportGenerationError)) throw e; // keep the first draft; warnings show in the UI
    }
  }
  return { content, copyWarnings: issues, model: REPORT_MODEL };
}
