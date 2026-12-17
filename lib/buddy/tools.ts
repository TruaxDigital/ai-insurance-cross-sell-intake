import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { recordUrl, type CrmRecord, type HubSpotApi } from "../hubspot";
import { DEAL_PROPS, toDealRow } from "../book/hubspot-book";
import { getScorecard, getTodayList } from "../book/service";
import { parseHsDate } from "../book/scorecard";
import { localDayAsUtc } from "../book/time";
import { ProposalError, proposeDealUpdate, proposeLeadStatus, proposeNote } from "./proposals";

// Scout's read-only lookups. The model never chooses whose records to read:
// every lookup takes the signed-in producer's owner ID from the server session
// and filters on it. Results go back to the model as compact JSON.

export interface BuddyContext {
  email: string;
  ownerId: string;
  ownerName: string | null;
  api: HubSpotApi;
  now: Date;
  /** The record open on screen, already checked to be this producer's. */
  inView?: { objectType: "deals" | "contacts"; recordId: string; name: string } | null;
  /** Set when an admin views as this producer: lookups only, no change proposals. */
  viewer?: { email: string; readOnly: true } | null;
}

type Tool = Anthropic.Beta.BetaTool;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object" as const,
  properties,
  required,
  additionalProperties: false,
});

export const READ_TOOLS: Tool[] = [
  {
    name: "get_my_scorecard",
    description:
      "The producer's plan scorecard: new business, new policies and new leads logged in HubSpot for this month, quarter to date and year to date, against their targets. Use for questions about goals, targets, pace or how they are doing.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "get_my_today_list",
    description:
      "The producer's Today list: open deals with an X-date or expiry in the next 90 days, open deals with no logged activity in 30+ days, and new leads not yet contacted. Use for 'what should I work on' questions.",
    input_schema: obj({}),
    strict: true,
  },
  {
    name: "search_my_deals",
    description:
      "Search the producer's own deals. Optional text matches the deal name. open_only limits to deals that are not closed. Returns up to 25 deals with stage, X-date, expiry, last activity, amount and a HubSpot link.",
    input_schema: obj(
      {
        text: { type: ["string", "null"], description: "Words in the deal name, or null for all" },
        open_only: { type: "boolean" },
      },
      ["text", "open_only"],
    ),
    strict: true,
  },
  {
    name: "get_my_xdates",
    description: "The producer's open deals with an X-date or policy expiry between today and days_ahead days from now, soonest first.",
    input_schema: obj({ days_ahead: { type: "integer", description: "1 to 365" } }, ["days_ahead"]),
    strict: true,
  },
  {
    name: "find_my_contacts",
    description: "Find contacts the producer owns by name, email or company words. Returns up to 10 with their IDs, lead status and last contacted date.",
    input_schema: obj({ text: { type: "string" } }, ["text"]),
    strict: true,
  },
  {
    name: "get_contact_history",
    description:
      "One contact the producer owns: details, their open deals and the last 5 notes. Get the contact_id from find_my_contacts first. Refuses contacts owned by someone else.",
    input_schema: obj({ contact_id: { type: "string" } }, ["contact_id"]),
    strict: true,
  },
];

// Proposal tools. They never write: each returns a change for the producer to
// confirm in the chat. lib/buddy/proposals.ts does the checks and the write.
export const PROPOSE_TOOLS: Tool[] = [
  {
    name: "propose_deal_update",
    description:
      "Propose a change to one of the producer's deals: stage (by stage name in the deal's pipeline), X-date or policy expiry date (YYYY-MM-DD). Use null for fields that should not change. The producer sees a confirm card; nothing changes until they press Confirm. Get deal_id from a deal lookup first.",
    input_schema: obj(
      {
        deal_id: { type: "string" },
        stage: { type: ["string", "null"] },
        x_date: { type: ["string", "null"] },
        expiry_date: { type: ["string", "null"] },
      },
      ["deal_id", "stage", "x_date", "expiry_date"],
    ),
    strict: true,
  },
  {
    name: "propose_lead_status",
    description:
      "Propose a new lead status for one of the producer's contacts (for example Attempted to Contact, Connected, Nurture, No Response). The producer confirms before anything changes. Get contact_id from find_my_contacts first.",
    input_schema: obj({ contact_id: { type: "string" }, lead_status: { type: "string" } }, ["contact_id", "lead_status"]),
    strict: true,
  },
  {
    name: "propose_note",
    description:
      "Propose logging a note on one of the producer's deals or contacts, in their words. The producer confirms before it is saved. Keep it factual, under 150 words.",
    input_schema: obj(
      { record_type: { type: "string", enum: ["deal", "contact"] }, record_id: { type: "string" }, text: { type: "string" } },
      ["record_type", "record_id", "text"],
    ),
    strict: true,
  },
];

export async function runProposeTool(name: string, input: Record<string, unknown>, ctx: BuddyContext) {
  const c = { email: ctx.email, ownerId: ctx.ownerId, api: ctx.api, now: ctx.now };
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  switch (name) {
    case "propose_deal_update":
      return proposeDealUpdate(c, { deal_id: String(input.deal_id ?? ""), stage: s(input.stage), x_date: s(input.x_date), expiry_date: s(input.expiry_date) });
    case "propose_lead_status":
      return proposeLeadStatus(c, { contact_id: String(input.contact_id ?? ""), lead_status: String(input.lead_status ?? "") });
    case "propose_note":
      return proposeNote(c, { record_type: input.record_type === "deal" ? "deal" : "contact", record_id: String(input.record_id ?? ""), text: String(input.text ?? "") });
    default:
      throw new ProposalError(`Unknown tool ${name}`);
  }
}

const ownerFilter = (id: string) => ({ propertyName: "hubspot_owner_id", operator: "EQ", value: id });
const day = (v: string | null | undefined) => {
  const ms = parseHsDate(v);
  return ms == null ? null : new Date(ms).toISOString().slice(0, 10);
};

function dealOut(r: CrmRecord) {
  const d = toDealRow(r);
  return {
    id: d.id,
    name: d.name,
    stage: d.stage,
    line: r.properties.line_of_business ?? null,
    x_date: day(d.xDate),
    renewal_month: d.renewalMonth ?? null,
    expiry: day(d.expiryDate),
    last_activity: day(d.lastActivity),
    amount: d.amount,
    link: recordUrl("0-3", d.id),
  };
}

/** Strips HTML from note bodies and trims them, so a long email can't flood the context. */
export function plainNote(html: string | null | undefined, max = 600): string {
  const text = (html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > max ? text.slice(0, max) + " [cut]" : text;
}

export async function runReadTool(name: string, input: Record<string, unknown>, ctx: BuddyContext): Promise<unknown> {
  const { api, ownerId, now } = ctx;
  switch (name) {
    case "get_my_scorecard": {
      const sc = await getScorecard(ctx.email, {}, now);
      if (!sc) return { error: "No scorecard yet." };
      return { ...sc.scorecard, refreshed_at: sc.refreshedAt, note: "Counts only what is logged in HubSpot. GWP is a target only, not measured." };
    }
    case "get_my_today_list": {
      const t = await getTodayList(ownerId, {}, api, now);
      return {
        dates: t.dates.slice(0, 25).map((d) => ({ name: d.name, kind: d.kind, date: d.date, days_out: d.daysOut, link: recordUrl("0-3", d.id) })),
        dates_total: t.dates.length,
        quiet_deals: t.stale.slice(0, 15).map((d) => ({ name: d.name, days_quiet: d.daysQuiet, link: recordUrl("0-3", d.id) })),
        quiet_total: t.stale.length,
        untouched_leads: t.untouched.slice(0, 15).map((l) => ({ name: l.name, hours_waiting: l.hoursWaiting, link: recordUrl("0-1", l.id) })),
        untouched_total: t.untouched.length,
      };
    }
    case "search_my_deals": {
      const text = typeof input.text === "string" ? input.text.trim().slice(0, 100) : "";
      const filters: Record<string, string>[] = [ownerFilter(ownerId)];
      if (input.open_only) filters.push({ propertyName: "hs_is_closed", operator: "EQ", value: "false" });
      const res = await api.search("deals", {
        filterGroups: [{ filters }],
        ...(text ? { query: text } : {}),
        properties: DEAL_PROPS,
        sorts: [{ propertyName: "hs_lastmodifieddate", direction: "DESCENDING" }],
        limit: 25,
      });
      return { total: res.total, deals: res.results.map(dealOut) };
    }
    case "get_my_xdates": {
      const days = Math.min(365, Math.max(1, Math.round(Number(input.days_ahead) || 90)));
      const from = localDayAsUtc(now.getTime());
      const to = from + (days + 1) * 86_400_000 - 1;
      const range = (p: string) => ({ propertyName: p, operator: "BETWEEN", value: String(from), highValue: String(to) });
      const open = { propertyName: "hs_is_closed", operator: "EQ", value: "false" };
      const res = await api.search("deals", {
        filterGroups: [{ filters: [ownerFilter(ownerId), open, range("x_date")] }, { filters: [ownerFilter(ownerId), open, range("expiry_date")] }],
        properties: DEAL_PROPS,
        limit: 100,
      });
      const rows = res.results.map(dealOut);
      const key = (d: ReturnType<typeof dealOut>) => [d.x_date, d.expiry].filter(Boolean).sort()[0] ?? "9999";
      rows.sort((a, b) => key(a).localeCompare(key(b)));
      return { total: res.total, days_ahead: days, deals: rows.slice(0, 40) };
    }
    case "find_my_contacts": {
      const text = String(input.text ?? "").trim().slice(0, 100);
      if (!text) return { error: "Give a name, email or company to search for." };
      const res = await api.search("contacts", {
        filterGroups: [{ filters: [ownerFilter(ownerId)] }],
        query: text,
        properties: ["firstname", "lastname", "email", "company", "hs_lead_status", "notes_last_contacted", "createdate"],
        limit: 10,
      });
      return {
        total: res.total,
        contacts: res.results.map((c) => ({
          id: c.id,
          name: [c.properties.firstname, c.properties.lastname].filter(Boolean).join(" ") || null,
          email: c.properties.email,
          company: c.properties.company,
          lead_status: c.properties.hs_lead_status,
          last_contacted: day(c.properties.notes_last_contacted),
          link: recordUrl("0-1", c.id),
        })),
      };
    }
    case "get_contact_history": {
      const id = String(input.contact_id ?? "").replace(/\D/g, "");
      if (!id) return { error: "contact_id is required." };
      // Ownership check: the contact must be found with the producer's owner filter.
      const res = await api.search("contacts", {
        filterGroups: [{ filters: [ownerFilter(ownerId), { propertyName: "hs_object_id", operator: "EQ", value: id }] }],
        properties: ["firstname", "lastname", "email", "phone", "company", "jobtitle", "hs_lead_status", "lead_source", "notes_last_contacted", "notes_last_updated", "createdate"],
        limit: 1,
      });
      const c = res.results[0];
      if (!c) return { error: "That contact isn't one of yours, or it doesn't exist. Scout only reads your own records." };
      const [deals, notes] = await Promise.all([
        api.search("deals", {
          filterGroups: [{ filters: [ownerFilter(ownerId), { propertyName: "associations.contact", operator: "EQ", value: id }] }],
          properties: DEAL_PROPS,
          limit: 20,
        }),
        api.search("notes", {
          filterGroups: [{ filters: [{ propertyName: "associations.contact", operator: "EQ", value: id }] }],
          properties: ["hs_note_body", "hs_timestamp"],
          sorts: [{ propertyName: "hs_timestamp", direction: "DESCENDING" }],
          limit: 5,
        }),
      ]);
      const p = c.properties;
      return {
        contact: {
          id: c.id,
          name: [p.firstname, p.lastname].filter(Boolean).join(" ") || null,
          email: p.email,
          phone: p.phone,
          company: p.company,
          title: p.jobtitle,
          lead_status: p.hs_lead_status,
          lead_source: p.lead_source,
          created: day(p.createdate),
          last_contacted: day(p.notes_last_contacted),
          last_activity: day(p.notes_last_updated),
          link: recordUrl("0-1", c.id),
        },
        deals: deals.results.map(dealOut),
        recent_notes: notes.results.map((n) => ({ date: day(n.properties.hs_timestamp), text: plainNote(n.properties.hs_note_body) })),
      };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}
