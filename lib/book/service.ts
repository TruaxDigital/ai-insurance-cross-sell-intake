import "server-only";
import { hubspot, type HubSpotApi } from "../hubspot";
import { loadOwners } from "../owners";
import { CACHE_MAX_AGE_MS, leadWindowHours, staleDays } from "./config";
import { fetchActuals, fetchDateDeals, fetchStaleDeals, fetchUntouchedLeads } from "./hubspot-book";
import { buildScorecard, buildTodayList, type MonthActual, type Scorecard, type TodayList } from "./scorecard";
import { getTargets, readCache, writeCache } from "./store";

export interface BookSnapshot {
  ownerEmail: string;
  ownerName: string | null;
  /** False when the email is not a HubSpot owner. Those brokers stay out of the tool. */
  inHubSpot: boolean;
  scorecard: Scorecard | null;
  today: TodayList | null;
  refreshedAt: string | null;
}

interface CachedRaw {
  year: number;
  actuals: MonthActual[];
  today: TodayList;
}

/** Pulls fresh numbers from HubSpot for one producer and caches them. */
export async function rebuild(ownerEmail: string, api: HubSpotApi = hubspot, now = new Date()): Promise<CachedRaw | null> {
  const owners = await loadOwners(api);
  const o = owners.byEmail(ownerEmail);
  if (!o) return null;
  const year = now.getUTCFullYear();
  const actuals = await fetchActuals(api, o.id, year, now);
  const [dateDeals, stale, leads] = await Promise.all([
    fetchDateDeals(api, o.id, now),
    fetchStaleDeals(api, o.id, now, staleDays()),
    fetchUntouchedLeads(api, o.id, now, leadWindowHours()),
  ]);
  const today = buildTodayList(dateDeals, stale, leads, now, { staleDays: staleDays(), leadWindowHours: leadWindowHours() });
  const raw: CachedRaw = { year, actuals, today };
  await writeCache(ownerEmail, "book", raw);
  return raw;
}

/**
 * The producer's book from the nightly cache. Rebuilt from HubSpot when the
 * cache is missing, older than a day, from last year, or when force is set.
 */
export async function getBook(ownerEmail: string, opts: { force?: boolean } = {}, now = new Date()): Promise<BookSnapshot> {
  const email = ownerEmail.toLowerCase();
  const owners = await loadOwners(hubspot);
  const o = owners.byEmail(email);
  const ownerName = o ? `${o.firstName ?? ""} ${o.lastName ?? ""}`.trim() || null : null;
  if (!o) return { ownerEmail: email, ownerName, inHubSpot: false, scorecard: null, today: null, refreshedAt: null };

  let cached = await readCache<CachedRaw>(email, "book");
  const stale = !cached || now.getTime() - cached.refreshedAt.getTime() > CACHE_MAX_AGE_MS || cached.data.year !== now.getUTCFullYear();
  if (opts.force || stale) {
    const raw = await rebuild(email, hubspot, now);
    cached = raw ? { data: raw, refreshedAt: now } : cached;
  }
  if (!cached) return { ownerEmail: email, ownerName, inHubSpot: true, scorecard: null, today: null, refreshedAt: null };
  const targets = await getTargets(email, now.getUTCFullYear());
  return {
    ownerEmail: email,
    ownerName,
    inHubSpot: true,
    scorecard: buildScorecard(targets, cached.data.actuals, now),
    today: cached.data.today,
    refreshedAt: cached.refreshedAt.toISOString(),
  };
}
