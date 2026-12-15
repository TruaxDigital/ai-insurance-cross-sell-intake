import "server-only";
import type { CrmRecord, HubSpotApi } from "../hubspot";
import type { DealRow, LeadRow, MonthActual } from "./scorecard";
import { MONTHS, monthKey } from "./scorecard";
import { localDayAsUtc, localMidnight, localParts } from "./time";

// Read-only HubSpot queries behind My Book. Every query is
// filtered by hubspot_owner_id, so a producer only ever sees their own records.

const DAY = 86_400_000;

type Filter = { propertyName: string; operator: string; value?: string; values?: string[]; highValue?: string };

async function searchAll(
  api: HubSpotApi,
  type: string,
  body: { filterGroups: { filters: Filter[] }[]; properties: string[]; sorts?: unknown[] },
  cap: number,
): Promise<CrmRecord[]> {
  const out: CrmRecord[] = [];
  let after: string | undefined;
  do {
    const page = (await api.search(type, { ...body, limit: 100, ...(after ? { after } : {}) })) as {
      results: CrmRecord[];
      paging?: { next?: { after: string } };
    };
    out.push(...page.results);
    after = page.paging?.next?.after;
  } while (after && out.length < cap);
  return out.slice(0, cap);
}

const owner = (id: string): Filter => ({ propertyName: "hubspot_owner_id", operator: "EQ", value: id });
const open: Filter = { propertyName: "hs_is_closed", operator: "EQ", value: "false" };
const num = (v: string | null | undefined) => (v == null || v === "" ? 0 : Number(v) || 0);

export const DEAL_PROPS = ["dealname", "dealstage", "x_date", "expiry_date", "notes_last_updated", "amount_in_home_currency", "line_of_business", "closedate", "renewal_month"];

export function toDealRow(r: CrmRecord): DealRow {
  const p = r.properties;
  return {
    id: r.id,
    name: p.dealname || `Deal ${r.id}`,
    stage: p.dealstage,
    xDate: p.x_date,
    expiryDate: p.expiry_date,
    lastActivity: p.notes_last_updated,
    amount: p.amount_in_home_currency ? num(p.amount_in_home_currency) : null,
    renewalMonth: p.renewal_month,
  };
}

/** Closed-won deals and new leads for the producer, by month, for one calendar year. */
export async function fetchActuals(api: HubSpotApi, ownerId: string, year: number, today: Date): Promise<MonthActual[]> {
  const from = localMidnight(year, 0, 1);
  const to = localMidnight(year + 1, 0, 1) - 1;
  const won = await searchAll(
    api,
    "deals",
    {
      filterGroups: [{
        filters: [
          owner(ownerId),
          { propertyName: "hs_is_closed_won", operator: "EQ", value: "true" },
          { propertyName: "closedate", operator: "BETWEEN", value: String(from), highValue: String(to) },
        ],
      }],
      properties: ["closedate", "amount_in_home_currency"],
    },
    2000,
  );
  const byMonth = new Map<string, MonthActual>();
  const row = (m: string) => {
    let r = byMonth.get(m);
    if (!r) byMonth.set(m, (r = { month: m, newBusiness: 0, newPolicies: 0, leads: 0 }));
    return r;
  };
  for (const d of won) {
    const ms = Date.parse(d.properties.closedate ?? "");
    if (Number.isNaN(ms)) continue;
    const r = row(monthKey(new Date(ms)));
    r.newBusiness += num(d.properties.amount_in_home_currency);
    r.newPolicies += 1;
  }
  // Leads: one count query per elapsed month (total only, no records pulled).
  const now = localParts(today.getTime());
  const lastMonth = now.y > year ? 11 : now.m;
  for (let m = 0; m <= lastMonth; m++) {
    const start = localMidnight(year, m, 1);
    const end = localMidnight(year, m + 1, 1) - 1;
    const res = await api.search("contacts", {
      filterGroups: [{ filters: [owner(ownerId), { propertyName: "createdate", operator: "BETWEEN", value: String(start), highValue: String(end) }] }],
      properties: ["createdate"],
      limit: 1,
    });
    row(monthKey(new Date(start))).leads = res.total;
  }
  return [...byMonth.values()];
}

/**
 * Open deals with an X-date (x_date) or policy expiry (expiry_date) in the
 * next 90 days, plus deals that only carry a renewal month (the intake form's
 * month-only X-date) falling in this month or the next three.
 */
export async function fetchDateDeals(api: HubSpotApi, ownerId: string, today: Date): Promise<DealRow[]> {
  // Date-only HubSpot fields are stored at UTC midnight.
  const from = localDayAsUtc(today.getTime());
  const to = from + 91 * DAY - 1;
  const range = (p: string): Filter => ({ propertyName: p, operator: "BETWEEN", value: String(from), highValue: String(to) });
  const m = localParts(today.getTime()).m;
  const months = [0, 1, 2, 3].map((i) => MONTHS[(m + i) % 12]);
  const rows = await searchAll(
    api,
    "deals",
    {
      filterGroups: [
        { filters: [owner(ownerId), open, range("x_date")] },
        { filters: [owner(ownerId), open, range("expiry_date")] },
        {
          filters: [
            owner(ownerId), open,
            { propertyName: "renewal_month", operator: "IN", values: months },
            { propertyName: "x_date", operator: "NOT_HAS_PROPERTY" },
            { propertyName: "expiry_date", operator: "NOT_HAS_PROPERTY" },
          ],
        },
      ],
      properties: DEAL_PROPS,
    },
    300,
  );
  return rows.map(toDealRow);
}

/** Open deals with no logged activity since the cutoff, or none ever. */
export async function fetchStaleDeals(api: HubSpotApi, ownerId: string, today: Date, staleDays: number): Promise<DealRow[]> {
  const cutoff = String(today.getTime() - staleDays * DAY);
  const rows = await searchAll(
    api,
    "deals",
    {
      filterGroups: [
        { filters: [owner(ownerId), open, { propertyName: "notes_last_updated", operator: "LT", value: cutoff }] },
        { filters: [owner(ownerId), open, { propertyName: "notes_last_updated", operator: "NOT_HAS_PROPERTY" }] },
      ],
      properties: DEAL_PROPS,
      sorts: [{ propertyName: "notes_last_updated", direction: "ASCENDING" }],
    },
    200,
  );
  return rows.map(toDealRow);
}

/** Leads from the last 14 days with no call, email or meeting logged, lead status New, Open or blank. */
export async function fetchUntouchedLeads(api: HubSpotApi, ownerId: string, today: Date, windowHours: number): Promise<LeadRow[]> {
  const since = String(today.getTime() - 14 * DAY);
  const before = String(today.getTime() - windowHours * 3_600_000);
  const base: Filter[] = [
    owner(ownerId),
    { propertyName: "createdate", operator: "BETWEEN", value: since, highValue: before },
    { propertyName: "notes_last_contacted", operator: "NOT_HAS_PROPERTY" },
  ];
  const rows = await searchAll(
    api,
    "contacts",
    {
      filterGroups: [
        { filters: [...base, { propertyName: "hs_lead_status", operator: "IN", values: ["NEW", "OPEN"] }] },
        { filters: [...base, { propertyName: "hs_lead_status", operator: "NOT_HAS_PROPERTY" }] },
      ],
      properties: ["firstname", "lastname", "email", "createdate", "hs_lead_status"],
    },
    200,
  );
  return rows.map((r) => ({
    id: r.id,
    name: [r.properties.firstname, r.properties.lastname].filter(Boolean).join(" ") || r.properties.email || `Contact ${r.id}`,
    email: r.properties.email,
    createdAt: r.properties.createdate ?? "",
    leadStatus: r.properties.hs_lead_status,
  }));
}
