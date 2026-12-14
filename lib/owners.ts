import type { HubSpotApi, Owner } from "./hubspot";

// Owner list cached per server process (spec Part 5).

const TTL_MS = 10 * 60 * 1000;

export interface OwnerDirectory {
  byEmail(email: string): Owner | undefined;
  byName(name: string): Owner | undefined;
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
    byName: (name) => owners.find((o) => fullName(o) === name.trim().toLowerCase()),
  };
}

/**
 * Default owners for task-routed lines, by owner name, looked up live.
 * Names can be overridden with env vars without a code change.
 */
export function defaultTaskOwnerName(slot: "HOME_AUTO" | "GLIF" | "OTHER"): string {
  if (slot === "HOME_AUTO") return process.env.TASK_OWNER_HOME_AUTO || "Vivek Patel";
  if (slot === "GLIF") return process.env.TASK_OWNER_GLIF || "Naresh Vyas";
  return process.env.TASK_OWNER_OTHER || "Aaron Truax";
}

/** Optional fallback owner when a producer email does not resolve. Empty = leave unowned. */
export function fallbackOwnerEmail(): string {
  return (process.env.FALLBACK_OWNER_EMAIL || "").trim().toLowerCase();
}
