import "server-only";
import { hubspot } from "../hubspot";
import { loadOwners } from "../owners";
import { isBookAdmin } from "./config";

// "View as producer" for admins (BOOK_ADMIN_EMAILS). Buddy and its suggestions
// use this now; Today, My book and the shell picker adopt it next.
// Viewing as someone else is read-only: Buddy proposes no HubSpot changes.

export interface Viewer {
  /** The signed-in person. */
  me: string;
  /** Whose book is shown. Equals me unless an admin is viewing as someone. */
  subject: string;
  admin: boolean;
  viewingOther: boolean;
}

const allowedDomain = () => (process.env.ALLOWED_EMAIL_DOMAIN || "getcertain.ca").toLowerCase();

/**
 * Works out whose view to show. A non-admin, or an `as` that isn't a staff
 * address, always gets their own view. Never throws.
 */
export function resolveViewer(sessionEmail: string, as?: string | string[] | null): Viewer {
  const me = sessionEmail.toLowerCase();
  const admin = isBookAdmin(me);
  const raw = (Array.isArray(as) ? as[0] : as ?? "").trim().toLowerCase();
  const ok = admin && raw && /^[^\s@]+@[^\s@]+$/.test(raw) && raw.endsWith("@" + allowedDomain());
  const subject = ok ? raw : me;
  return { me, subject, admin, viewingOther: subject !== me };
}

export interface ProducerOption {
  email: string;
  name: string;
}

/** Active HubSpot owners on the staff domain, for the admin's producer picker. */
export async function listProducers(): Promise<ProducerOption[]> {
  const dir = await loadOwners(hubspot);
  const domain = "@" + allowedDomain();
  return dir
    .all()
    .filter((o) => o.email && o.email.toLowerCase().endsWith(domain))
    .map((o) => ({ email: o.email!.toLowerCase(), name: `${o.firstName ?? ""} ${o.lastName ?? ""}`.trim() || o.email! }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
