// Pure scorecard and Today list math. No I/O, so it is unit tested directly.
// Actuals come from HubSpot only (Aaron, 2026-12-15).

import { localDayAsUtc, localMonthKey, localParts } from "./time";

export interface MonthTarget {
  /** First day of the month, YYYY-MM-01. */
  month: string;
  gwp: number;
  newBusiness: number;
  newPolicies: number;
  leads: number;
}

export interface MonthActual {
  month: string;
  /** Sum of amount_in_home_currency on closed-won deals, by close date. */
  newBusiness: number;
  /** Count of closed-won deals, by close date. */
  newPolicies: number;
  /** Contacts created and owned by the producer. */
  leads: number;
}

export type Metric = "newBusiness" | "newPolicies" | "leads";
export const METRICS: Metric[] = ["newBusiness", "newPolicies", "leads"];

export interface MetricLine {
  metric: Metric;
  target: number;
  /** Target plus earlier shortfall this year (the rule the plans already use). */
  targetWithCarry: number;
  actual: number;
  /** actual / targetWithCarry, or null when there is no target. */
  pct: number | null;
}

export interface PeriodCard {
  label: string;
  lines: MetricLine[];
}

export interface Scorecard {
  year: number;
  month: string;
  hasTargets: boolean;
  gwpTargetYear: number;
  periods: PeriodCard[];
}

/** Toronto month of the date, as "YYYY-MM-01". */
export function monthKey(d: Date): string {
  return localMonthKey(d.getTime());
}

function quarterOf(month: string): number {
  return Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const ratio = (a: number, t: number) => (t > 0 ? a / t : null);

/**
 * Builds the month, quarter and year-to-date cards.
 * Carry: each month's target grows by the shortfall of the earlier months of
 * the same year. Over-delivery does not reduce later targets.
 */
export function buildScorecard(targets: MonthTarget[], actuals: MonthActual[], today: Date): Scorecard {
  const year = localParts(today.getTime()).y;
  const current = monthKey(today);
  const inYear = (m: string) => m.startsWith(String(year));
  const t = new Map(targets.filter((x) => inYear(x.month)).map((x) => [x.month, x]));
  const a = new Map(actuals.filter((x) => inYear(x.month)).map((x) => [x.month, x]));
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`);
  const upTo = months.filter((m) => m <= current);
  const q = quarterOf(current);
  const inQuarter = upTo.filter((m) => quarterOf(m) === q);

  const tv = (m: string, k: Metric) => t.get(m)?.[k] ?? 0;
  const av = (m: string, k: Metric) => a.get(m)?.[k] ?? 0;

  const carryInto = (m: string, k: Metric) => {
    const before = months.filter((x) => x < m);
    // Shortfall is measured against plain targets, and only counts when positive.
    return Math.max(0, sum(before.map((x) => tv(x, k))) - sum(before.map((x) => av(x, k))));
  };

  const line = (k: Metric, ms: string[], carryMonth: string | null): MetricLine => {
    const target = sum(ms.map((m) => tv(m, k)));
    const carry = carryMonth ? carryInto(carryMonth, k) : 0;
    const actual = sum(ms.map((m) => av(m, k)));
    return { metric: k, target, targetWithCarry: target + carry, actual, pct: ratio(actual, target + carry) };
  };

  const quarterStart = inQuarter[0] ?? current;
  return {
    year,
    month: current,
    hasTargets: t.size > 0,
    gwpTargetYear: sum(months.map((m) => t.get(m)?.gwp ?? 0)),
    periods: [
      { label: "This month", lines: METRICS.map((k) => line(k, [current], current)) },
      { label: `Q${q} to date`, lines: METRICS.map((k) => line(k, inQuarter, quarterStart)) },
      { label: `${year} to date`, lines: METRICS.map((k) => line(k, upTo, null)) },
    ],
  };
}

// ---------- Today list ----------

export interface DealRow {
  id: string;
  name: string;
  stage?: string | null;
  xDate?: string | null;
  expiryDate?: string | null;
  lastActivity?: string | null;
  amount?: number | null;
  /** Full month name, set when the X-date was captured as a month only. */
  renewalMonth?: string | null;
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface LeadRow {
  id: string;
  name: string;
  email?: string | null;
  createdAt: string;
  leadStatus?: string | null;
}

export interface DateItem extends DealRow {
  kind: "X-date" | "Expiry" | "X-date month";
  date: string;
  daysOut: number;
  bucket: 30 | 60 | 90;
}

export interface TodayList {
  dates: DateItem[];
  stale: (DealRow & { daysQuiet: number | null })[];
  untouched: (LeadRow & { hoursWaiting: number })[];
}

const DAY = 86_400_000;

function dayStart(d: Date) {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** HubSpot dates arrive as "YYYY-MM-DD", ISO strings or epoch ms strings. */
export function parseHsDate(v: string | null | undefined): number | null {
  if (!v) return null;
  if (/^\d{10,}$/.test(v)) return Number(v);
  const ms = Date.parse(v);
  return Number.isNaN(ms) ? null : ms;
}

export function bucketFor(daysOut: number): 30 | 60 | 90 | null {
  if (daysOut < 0 || daysOut > 90) return null;
  return daysOut <= 30 ? 30 : daysOut <= 60 ? 60 : 90;
}

export function buildTodayList(
  dateDeals: DealRow[],
  staleDeals: DealRow[],
  leads: LeadRow[],
  today: Date,
  opts: { staleDays: number; leadWindowHours: number },
): TodayList {
  // HubSpot date-only fields are UTC midnight. Compare them to Toronto's calendar date.
  const t0 = localDayAsUtc(today.getTime());
  const dates: DateItem[] = [];
  for (const d of dateDeals) {
    for (const [kind, raw] of [["X-date", d.xDate], ["Expiry", d.expiryDate]] as const) {
      const ms = parseHsDate(raw);
      if (ms == null) continue;
      const daysOut = Math.round((dayStart(new Date(ms)) - t0) / DAY);
      const bucket = bucketFor(daysOut);
      if (bucket) dates.push({ ...d, kind, date: new Date(ms).toISOString().slice(0, 10), daysOut, bucket });
    }
    // Month-only X-date: count to the 1st of its next occurrence. This month counts as today.
    const mi = d.renewalMonth ? MONTHS.indexOf(d.renewalMonth) : -1;
    if (mi >= 0 && !d.xDate && !d.expiryDate) {
      const now = new Date(t0);
      const y = now.getUTCFullYear() + (mi < now.getUTCMonth() ? 1 : 0);
      const first = Date.UTC(y, mi, 1);
      const daysOut = Math.max(0, Math.round((first - t0) / DAY));
      const bucket = bucketFor(daysOut);
      if (bucket) dates.push({ ...d, kind: "X-date month", date: new Date(first).toISOString().slice(0, 10), daysOut, bucket });
    }
  }
  dates.sort((x, y) => x.daysOut - y.daysOut);

  const stale = staleDeals
    .map((d) => {
      const ms = parseHsDate(d.lastActivity);
      return { ...d, daysQuiet: ms == null ? null : Math.floor((today.getTime() - ms) / DAY) };
    })
    .filter((d) => d.daysQuiet == null || d.daysQuiet >= opts.staleDays)
    // Never-touched deals first, then the longest quiet.
    .sort((x, y) => (y.daysQuiet ?? Infinity) - (x.daysQuiet ?? Infinity));

  const untouched = leads
    .map((l) => ({ ...l, hoursWaiting: Math.floor((today.getTime() - (parseHsDate(l.createdAt) ?? today.getTime())) / 3_600_000) }))
    .filter((l) => l.hoursWaiting >= opts.leadWindowHours)
    .sort((x, y) => y.hoursWaiting - x.hoursWaiting);

  return { dates, stale, untouched };
}

// ---------- Targets CSV ----------

export interface TargetRow extends MonthTarget {
  ownerEmail: string;
}

export const TARGET_CSV_HEADER = "owner_email,month,gwp,new_business,new_policies,leads";

/**
 * Parses the targets CSV Roberta uploads. One row per producer per month.
 * month is YYYY-MM. Numbers may carry $ and thousands commas inside quotes.
 * Returns every row error so she can fix the file in one pass.
 */
export function parseTargetsCsv(text: string): { rows: TargetRow[]; errors: string[] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const errors: string[] = [];
  const rows: TargetRow[] = [];
  if (lines.length === 0) return { rows, errors: ["The file is empty."] };
  const head = splitCsv(lines[0]).map((h) => h.trim().toLowerCase());
  const want = TARGET_CSV_HEADER.split(",");
  const idx = want.map((w) => head.indexOf(w));
  const missing = want.filter((_, i) => idx[i] < 0);
  if (missing.length) return { rows, errors: [`Missing column: ${missing.join(", ")}. The first row must be: ${TARGET_CSV_HEADER}`] };
  const seen = new Set<string>();
  lines.slice(1).forEach((l, n) => {
    const line = n + 2;
    const c = splitCsv(l);
    const get = (k: string) => (c[idx[want.indexOf(k)]] ?? "").trim();
    const email = get("owner_email").toLowerCase();
    const month = get("month");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return errors.push(`Row ${line}: owner_email "${email}" is not an email.`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return errors.push(`Row ${line}: month "${month}" must look like 2027-01.`);
    const nums = ["gwp", "new_business", "new_policies", "leads"].map((k) => {
      const raw = get(k).replace(/[$,\s]/g, "");
      if (raw === "") return 0;
      const v = Number(raw);
      return Number.isFinite(v) && v >= 0 ? v : NaN;
    });
    if (nums.some((v) => Number.isNaN(v))) return errors.push(`Row ${line}: numbers must be zero or more.`);
    const key = `${email}|${month}`;
    if (seen.has(key)) return errors.push(`Row ${line}: ${email} ${month} appears twice.`);
    seen.add(key);
    rows.push({ ownerEmail: email, month: `${month}-01`, gwp: nums[0], newBusiness: nums[1], newPolicies: nums[2], leads: nums[3] });
  });
  return { rows, errors };
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
