import { GenerateInput } from "@/lib/report/types";
import { cacheKey, deleteDraft, findCached, getDraft, saveDraft, saveReport } from "@/lib/report/store";
import { ReportGenerationError, runResearch, writeReportContent } from "@/lib/report/research";
import { isProvinceCode } from "@/lib/report/options";
import { json, producerDefaults, requireStaff } from "@/lib/report/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Generation runs as two requests (research, then writing), each with a 240s budget,
// so neither hits the 300s function limit. The client calls this route twice.
export const maxDuration = 300;

export async function POST(req: Request) {
  const staff = await requireStaff();
  if (!staff) return json({ error: "Sign in with your getcertain.ca account." }, 401);

  const parsed = GenerateInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Check the form." }, 400);
  const { sector, specialty, province, forceRefresh, draftId } = parsed.data;
  if (!isProvinceCode(province)) return json({ error: "Pick a province." }, 400);
  const key = cacheKey(sector, specialty, province);

  try {
    // Step 2: write the report from saved research.
    if (draftId) {
      const draft = await getDraft(draftId, staff.email);
      if (!draft || draft.cacheKey !== key) return json({ error: "That research run expired. Build the report again." }, 404);
      const { content, copyWarnings, model } = await writeReportContent(sector, specialty, province, draft.notes, draft.sources);
      const report = await saveReport({ cacheKey: key, sector, specialty, province, content, copyWarnings, model }, staff.email);
      await deleteDraft(draftId).catch(() => {});
      const producer = await producerDefaults(staff.email, staff.name);
      return json({ step: "done", report, cached: false, producer });
    }

    // Step 1: cache hit, or research.
    if (!forceRefresh) {
      const hit = await findCached(key);
      if (hit) return json({ step: "done", report: hit, cached: true, producer: await producerDefaults(staff.email, staff.name) });
    }
    const { notes, sources } = await runResearch(sector, specialty, province);
    const id = await saveDraft({ cacheKey: key, sector, specialty, province, notes, sources, createdBy: staff.email });
    return json({ step: "research", draftId: id, sources: sources.length });
  } catch (e) {
    const msg = e instanceof ReportGenerationError ? e.message : "Report generation failed. Try again in a minute.";
    console.error("report.generate", draftId ? "write" : "research", e);
    return json({ error: msg }, 502);
  }
}
