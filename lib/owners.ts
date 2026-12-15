import type { HubSpotApi, Owner } from "./hubspot";

// Owner list cached per server process (spec Part 5).

const TTL_MS = 10 * 60 * 1000;

export interface OwnerDirectory {
  byEmail(email: string): Owner | undefined;
  byName(name: string): Owner | undefined;
  all(): Owner[];
}

let cache: { at: number; owners: Owner[] } | null = null;
let inflight: Promise<Owner[]> | null = null;

export function clearOwnerCache() {
  cache = null;
  inflight = null;
}

export async function loadOwners(api: HubSpotApi, now = Date.now()): Promise<OwnerDirectory> {
  if (!cache || now - cache.at > TTL_MS) {
    inflight ??= api.listOwners().finally(() => (inflight = null));
    const owners = await inflight;
    cache = { at: now, owners };
  }
  const owners = cache.owners.filter((o) => !o.archived);
  const fullName = (o: Owner) => `${o.firstName ?? ""} ${o.lastName ?? ""}`.trim().toLowerCase();
  return {
    byEmail: (email) => owners.find((o) => o.email?.toLowerCase() === email.trim().toLowerCase()),
    byName: (name) => owners.find((o) => fullName(o) === name.trim().toLowerCase()) ?? looseNameMatch(owners, name),
    all: () => owners,
  };
}

/**
 * Roster names are short forms ("Doug Dombroski", "Pol Perearnau"). HubSpot may
 * hold "Douglas Dombroski" or "Pol Gonzalez Perearnau". Match when the last name
 * matches the end of the owner's last name and the first names share a prefix.
 * Only a single unambiguous match counts.
 */
function looseNameMatch(owners: Owner[], name: string): Owner | undefined {
  const parts = name.trim().toLowerCase().split(/\s+/);
  if (parts.length < 2) return undefined;
  const first = parts[0];
  const last = parts[parts.length - 1];
  const hits = owners.filter((o) => {
    const of = (o.firstName ?? "").toLowerCase();
    const ol = (o.lastName ?? "").toLowerCase();
    const sameLast = ol === last || ol.endsWith(" " + last);
    const p = Math.min(3, first.length, of.length);
    return sameLast && p > 0 && of.slice(0, p) === first.slice(0, p);
  });
  return hits.length === 1 ? hits[0] : undefined;
}

/**
 * Named owners, looked up live by HubSpot owner name. Each can be changed with
 * an env var without a code change.
 * PERSONAL: every Home and Personal Auto deal. GLIF: every Group and Life line.
 * OTHER: "Other" lines that are not handed to a team.
 */
export function namedOwner(slot: "PERSONAL" | "GLIF" | "OTHER"): string {
  if (slot === "PERSONAL") return process.env.OWNER_PERSONAL_LINES || process.env.TASK_OWNER_HOME_AUTO || "Vivek Patel";
  if (slot === "GLIF") return process.env.OWNER_GROUP_LIFE || process.env.TASK_OWNER_GLIF || "Naresh Vyas";
  return process.env.TASK_OWNER_OTHER || "Aaron Truax";
}

/** Optional fallback owner when a producer email does not resolve. Empty = leave unowned. */
export function fallbackOwnerEmail(): string {
  return (process.env.FALLBACK_OWNER_EMAIL || "").trim().toLowerCase();
}
