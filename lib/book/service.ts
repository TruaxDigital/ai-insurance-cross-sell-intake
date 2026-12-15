import "server-only";
import { hubspot, type HubSpotApi } from "../hubspot";
import { loadOwners } from "../owners";
import { CACHE_MAX_AGE_MS, leadWindowHours, staleDays } from "./config";
import { fetchActuals, fetchDateDeals, fetchStaleDeals, fetchUntouchedLeads } from "./hubspot-book";
import { buildScorecard, buildTodayList, type MonthActual, type Scorecard, type TodayList } from "./scorecard";
import { getTargets, readCache, writeCache } from "./store";
import { localParts } from "./time";

// Storage rule (AGENTS.md): no client data outside the submissions table.
// So Neon caches only the scorecard's monthly totals (numbers, no names).
// The Today list holds client and deal names, so it is pulled live from
// HubSpot and kept in this server process's memory for 10 minutes only.

export interface BookSnapshot {
  ownerEmail: string;
  ownerName: string | null;
  /** False when the email is not a HubSpot owner. Those brokers stay out of the tool. */
  inHubSpot: boolean;
  scorecard: Scorecard | null;
  today: TodayList | null;
  refreshedAt: string | null;
}

interface CachedActuals {
  year: number;
  actuals: MonthActual[];
}

const TODAY_TTL_MS = 10 * 60 * 1000;
const todayMem = new Map<string, { at: number; list: TodayList }>();

/** Pulls the producer's monthly totals from HubSpot and caches them in Neon. */
export async function rebuild(ownerEmail: string, api: HubSpotApi = hubspot, now = new Date()): Promise<CachedActuals | null> {
  const owners = await loadOwners(api);
  const o = owners.byEmail(ownerEmail);
  if (!o) return null;
  const year = localParts(now.getTime()).y;
  const raw: CachedActuals = { year, actuals: await fetchActuals(api, o.id, year, now) };
  await writeCache(ownerEmail, "actuals", raw);
  return raw;
}

/** Today list, live from HubSpot (10-minute memory cache). */
export async function getTodayList(ownerId: string, opts: { force?: boolean } = {}, api: HubSpotApi = hubspot, now = new Date()): Promise<TodayList> {
  const hit = todayMem.get(ownerId);
  if (!opts.force && hit && now.getTime() - hit.at < TODAY_TTL_MS) return hit.list;
  const [dateDeals, stale, leads] = await Promise.all([
    fetchDateDeals(api, ownerId, now),
    fetchStaleDeals(api, ownerId, now, staleDays()),
    fetchUntouchedLeads(api, ownerId, now, leadWindowHours()),
  ]);
  const list = buildTodayList(dateDeals, stale, leads, now, { staleDays: staleDays(), leadWindowHours: leadWindowHours() });
  todayMem.set(ownerId, { at: now.getTime(), list });
  return list;
}

/** Scorecard for a producer, from the nightly cache unless stale or forced. */
export async function getScorecard(ownerEmail: string, opts: { force?: boolean } = {}, now = new Date()) {
  const email = ownerEmail.toLowerCase();
  const year = localParts(now.getTime()).y;
  let cached = await readCache<CachedActuals>(email, "actuals");
  const stale = !cached || now.getTime() - cached.refreshedAt.getTime() > CACHE_MAX_AGE_MS || cached.data.year !== year;
  if (opts.force || stale) {
    const raw = await rebuild(email, hubspot, now);
    cached = raw ? { data: raw, refreshedAt: now } : cached;
  }
  if (!cached) return null;
  const targets = await getTargets(email, year);
  return { scorecard: buildScorecard(targets, cached.data.actuals, now), refreshedAt: cached.refreshedAt.toISOString() };
}

export async function resolveOwner(email: string) {
  const o = (await loadOwners(hubspot)).byEmail(email.toLowerCase());
  return o ? { id: o.id, name: `${o.firstName ?? ""} ${o.lastName ?? ""}`.trim() || null } : null;
}

/** The producer's whole book: scorecard plus Today list. */
export async function getBook(ownerEmail: string, opts: { force?: boolean } = {}, now = new Date()): Promise<BookSnapshot> {
  const email = ownerEmail.toLowerCase();
  const o = await resolveOwner(email);
  if (!o) return { ownerEmail: email, ownerName: null, inHubSpot: false, scorecard: null, today: null, refreshedAt: null };
  const [sc, today] = await Promise.all([getScorecard(email, opts, now), getTodayList(o.id, opts, hubspot, now)]);
  return { ownerEmail: email, ownerName: o.name, inHubSpot: true, scorecard: sc?.scorecard ?? null, today, refreshedAt: sc?.refreshedAt ?? null };
}
