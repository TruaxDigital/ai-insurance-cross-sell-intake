import "server-only";
import { hubspot, recordUrl, type CrmRecord, type HubSpotApi } from "../hubspot";
import { getScorecard, getTodayList, resolveOwner } from "../book/service";
import type { Scorecard, TodayList } from "../book/scorecard";
import { dealsWithReports } from "../report/store";

// Next best actions for a producer. Rules only, no model calls, so a nudge
// costs nothing to produce. A model runs only if the producer clicks an
// "ask Buddy" action. Ranking follows the weekly coach's rule: find the one
// bottleneck (the weakest plan metric) and put the work that fixes it first.

export type NudgeKind = "xdate" | "expiry" | "untouched_lead" | "stale_deal" | "overdue_task" | "report_suggestion";

export type NudgeAction =
  | { type: "ask_buddy"; label: string; prompt: string }
  | { type: "link"; label: string; href: string };

export interface Nudge {
  /** Stable for snoozing: `${kind}:${recordId}`. */
  id: string;
  kind: NudgeKind;
  objectType: "deals" | "contacts" | "tasks";
  recordId: string;
  recordName: string;
  /** One plain sentence: why this is on the list. */
  reason: string;
  /** Short source label, e.g. "Blount: Law of Replacement". */
  framework: string;
  /** YYYY-MM-DD when the nudge has a date (X-date, expiry, task due). */
  dueDate: string | null;
  /** Days until dueDate (negative when overdue). */
  daysOut: number | null;
  /** Deal amount in home currency, when known. */
  premium: number | null;
  link: string;
  action: NudgeAction;
  score: number;
}

export interface TaskRow {
  id: string;
  subject: string;
  due: string | null;
  priority?: string | null;
}

export interface FreshDeal {
  id: string;
  name: string;
  amount: number | null;
  createdAt: string;
}


const url = (typeId: "0-1" | "0-3", id: string) => recordUrl(typeId, id);
const taskUrl = () => `https://app.hubspot.com/tasks/${process.env.HUBSPOT_PORTAL_ID ?? "44545004"}/view/all`;
const DAY = 86_400_000;
const COMMERCIAL_PIPELINE = "862371082";

/** Days after which a quiet deal is put up for closing out, not just a follow-up. */
export const CLOSE_OUT_DAYS = 60;

/** The weakest metric this month (lowest share of target), or null without targets. */
export function bottleneck(sc: Scorecard | null): "newBusiness" | "newPolicies" | "leads" | null {
  const month = sc?.hasTargets ? sc.periods[0] : null;
  if (!month) return null;
  const scored = month.lines.filter((l) => l.pct != null && l.targetWithCarry > 0);
  if (!scored.length) return null;
  scored.sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
  return (scored[0].pct ?? 1) < 1 ? scored[0].metric : null;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Pure ranking, so it can be tested without HubSpot. */
export function rankNudges(
  input: { today: TodayList; tasks: TaskRow[]; freshDeals: FreshDeal[]; scorecard: Scorecard | null },
  now = new Date(),
): Nudge[] {
  const focus = bottleneck(input.scorecard);
  // Weights: work that fixes this month's weakest metric goes first.
  const dealBoost = focus === "newBusiness" || focus === "newPolicies" ? 15 : 0;
  const leadBoost = focus === "leads" ? 15 : 0;
  const out: Nudge[] = [];

  for (const d of input.today.dates) {
    const kind: NudgeKind = d.kind === "Expiry" ? "expiry" : "xdate";
    out.push({
      id: `${kind}:${d.id}`,
      kind,
      objectType: "deals",
      recordId: d.id,
      recordName: d.name,
      reason:
        d.kind === "X-date month"
          ? `Renews in ${d.renewalMonth ?? "the coming months"}. Get your pre-call plan ready now.`
          : `${d.kind === "Expiry" ? "Policy expires" : "X-date"} in ${d.daysOut} days.`,
      framework: "Schwantz: pre-call strategy",
      dueDate: d.date,
      daysOut: d.daysOut,
      premium: d.amount ?? null,
      link: url("0-3", d.id),
      action: { type: "ask_buddy", label: "Plan the renewal call", prompt: `Help me prepare for the renewal on deal ${d.id} (${d.name}). Give me a short pre-call plan.` },
      score: 60 - Math.min(d.daysOut, 90) / 3 + dealBoost,
    });
  }

  for (const d of input.today.stale) {
    const quiet = d.daysQuiet;
    const closeOut = quiet == null || quiet >= CLOSE_OUT_DAYS;
    out.push({
      id: `stale_deal:${d.id}`,
      kind: "stale_deal",
      objectType: "deals",
      recordId: d.id,
      recordName: d.name,
      reason: quiet == null ? "No activity logged on this deal yet." : `No activity in ${quiet} days.`,
      framework: closeOut ? "Sitkins: protect selling time" : "Blount: Law of Replacement",
      dueDate: null,
      daysOut: null,
      premium: d.amount ?? null,
      link: url("0-3", d.id),
      action: closeOut
        ? { type: "ask_buddy", label: "Close it out or set a next step", prompt: `Deal ${d.id} (${d.name}) has gone quiet. Should I mark it Closed Lost or log a next step? Propose the change.` }
        : { type: "ask_buddy", label: "Log a next step", prompt: `Draft a short next-step note for deal ${d.id} (${d.name}) and propose it.` },
      score: 35 + Math.min(quiet ?? 90, 120) / 6 + dealBoost,
    });
  }

  for (const l of input.today.untouched) {
    out.push({
      id: `untouched_lead:${l.id}`,
      kind: "untouched_lead",
      objectType: "contacts",
      recordId: l.id,
      recordName: l.name,
      reason: `New lead waiting ${Math.round(l.hoursWaiting)} hours with no contact logged.`,
      framework: "Blount: speed to first touch",
      dueDate: null,
      daysOut: null,
      premium: null,
      link: url("0-1", l.id),
      action: { type: "link", label: "Open and call", href: url("0-1", l.id) },
      score: 50 + Math.min(l.hoursWaiting, 72) / 6 + leadBoost,
    });
  }

  for (const t of input.tasks) {
    const dueMs = t.due ? Date.parse(t.due) : NaN;
    const daysOut = Number.isNaN(dueMs) ? null : Math.floor((dueMs - now.getTime()) / DAY);
    out.push({
      id: `overdue_task:${t.id}`,
      kind: "overdue_task",
      objectType: "tasks",
      recordId: t.id,
      recordName: t.subject || "Task",
      reason: daysOut == null ? "Open task with no due date." : `Task overdue by ${Math.max(1, -daysOut)} days.`,
      framework: "Blount: 30-Day Rule",
      dueDate: Number.isNaN(dueMs) ? null : iso(dueMs),
      daysOut,
      premium: null,
      link: taskUrl(),
      action: { type: "link", label: "Open task", href: taskUrl() },
      score: 45 + Math.min(-(daysOut ?? 0), 30) / 2 + (t.priority === "HIGH" ? 8 : 0),
    });
  }

  for (const d of input.freshDeals) {
    out.push({
      id: `report_suggestion:${d.id}`,
      kind: "report_suggestion",
      objectType: "deals",
      recordId: d.id,
      recordName: d.name,
      reason: "New commercial deal with no industry report attached. Lead with a read on their risks, not a quote.",
      framework: "Addis: sell the diagnostic",
      dueDate: null,
      daysOut: null,
      premium: d.amount,
      link: url("0-3", d.id),
      action: { type: "link", label: "Build industry report", href: `/report?deal=${encodeURIComponent(d.id)}` },
      score: 30 + dealBoost,
    });
  }

  // A deal can show up as both stale and dated. Keep the higher-scoring one.
  const best = new Map<string, Nudge>();
  for (const n of out) {
    const key = n.objectType === "deals" ? `deal:${n.recordId}` : n.id;
    const cur = best.get(key);
    if (!cur || n.score > cur.score) best.set(key, n);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

async function fetchOverdueTasks(api: HubSpotApi, ownerId: string, now: Date): Promise<TaskRow[]> {
  const res = await api.search("tasks", {
    filterGroups: [{ filters: [
      { propertyName: "hubspot_owner_id", operator: "EQ", value: ownerId },
      { propertyName: "hs_task_status", operator: "NEQ", value: "COMPLETED" },
      { propertyName: "hs_timestamp", operator: "LT", value: String(now.getTime()) },
    ] }],
    properties: ["hs_task_subject", "hs_timestamp", "hs_task_priority", "hs_task_status"],
    sorts: [{ propertyName: "hs_timestamp", direction: "ASCENDING" }],
    limit: 50,
  });
  return res.results.map((r: CrmRecord) => ({ id: r.id, subject: r.properties.hs_task_subject ?? "", due: r.properties.hs_timestamp ?? null, priority: r.properties.hs_task_priority ?? null }));
}

async function fetchFreshCommercialDeals(api: HubSpotApi, ownerId: string, now: Date): Promise<FreshDeal[]> {
  const res = await api.search("deals", {
    filterGroups: [{ filters: [
      { propertyName: "hubspot_owner_id", operator: "EQ", value: ownerId },
      { propertyName: "pipeline", operator: "EQ", value: COMMERCIAL_PIPELINE },
      { propertyName: "hs_is_closed", operator: "EQ", value: "false" },
      { propertyName: "createdate", operator: "GTE", value: String(now.getTime() - 45 * DAY) },
    ] }],
    properties: ["dealname", "amount_in_home_currency", "createdate"],
    sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
    limit: 30,
  });
  const deals = res.results.map((r: CrmRecord) => ({
    id: r.id,
    name: r.properties.dealname || `Deal ${r.id}`,
    amount: r.properties.amount_in_home_currency ? Number(r.properties.amount_in_home_currency) || null : null,
    createdAt: r.properties.createdate ?? "",
  }));
  const done = await dealsWithReports(deals.map((d) => d.id)).catch(() => new Set<string>());
  return deals.filter((d) => !done.has(d.id));
}

/**
 * Ranked next best actions for a producer. Each source fails on its own:
 * if tasks can't be read, the rest still come back.
 */
export async function getNudges(ownerEmail: string, opts: { limit?: number } = {}, api: HubSpotApi = hubspot, now = new Date()): Promise<Nudge[]> {
  const email = ownerEmail.toLowerCase();
  const owner = await resolveOwner(email);
  if (!owner) return [];
  const empty: TodayList = { dates: [], stale: [], untouched: [] };
  const [today, tasks, freshDeals, sc] = await Promise.all([
    getTodayList(owner.id, {}, api, now).catch(() => empty),
    fetchOverdueTasks(api, owner.id, now).catch(() => [] as TaskRow[]),
    fetchFreshCommercialDeals(api, owner.id, now).catch(() => [] as FreshDeal[]),
    getScorecard(email, {}, now).catch(() => null),
  ]);
  return rankNudges({ today, tasks, freshDeals, scorecard: sc?.scorecard ?? null }, now).slice(0, opts.limit ?? 10);
}
