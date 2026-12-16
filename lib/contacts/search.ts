import "server-only";
import type { CrmRecord, HubSpotApi } from "../hubspot";

// Read-only contact lookup for the intake's client field. Only contacts with
// an email come back, because the intake matches and creates by email.
// Never log the query: it is usually a client's name.

export interface ContactHit {
  id: string;
  name: string;
  email: string;
  company: string;
}

const PROPS = ["firstname", "lastname", "email", "company"];
const HAS_EMAIL = { propertyName: "email", operator: "HAS_PROPERTY" };

export const MIN_QUERY = 2;
export const MAX_QUERY = 100;

export function toHit(r: CrmRecord): ContactHit | null {
  const p = r.properties ?? {};
  const email = (p.email ?? "").trim();
  if (!email) return null;
  const name = [p.firstname, p.lastname].map((s) => (s ?? "").trim()).filter(Boolean).join(" ");
  return { id: r.id, name: name || email, email, company: (p.company ?? "").trim() };
}

const hits = (rs: CrmRecord[]) => rs.map(toHit).filter((h): h is ContactHit => !!h);

const ownedBy = (ownerId: string) => ({ propertyName: "hubspot_owner_id", operator: "EQ", value: ownerId });

/** HubSpot's own search over name, email, phone and company, limited to the
 *  producer's own contacts (Aaron, 2026-12-16: producers log their own clients). */
export async function searchContacts(api: HubSpotApi, query: string, ownerId: string, limit = 8): Promise<ContactHit[]> {
  const q = query.trim().slice(0, MAX_QUERY);
  if (q.length < MIN_QUERY || !ownerId) return [];
  const res = await api.search("contacts", { query: q, filterGroups: [{ filters: [ownedBy(ownerId), HAS_EMAIL] }], properties: PROPS, limit });
  return hits(res.results);
}

/** The producer's own contacts, most recently changed first. */
export async function recentContacts(api: HubSpotApi, ownerId: string, limit = 10): Promise<ContactHit[]> {
  const res = await api.search("contacts", {
    filterGroups: [{ filters: [ownedBy(ownerId), HAS_EMAIL] }],
    sorts: [{ propertyName: "lastmodifieddate", direction: "DESCENDING" }],
    properties: PROPS,
    limit,
  });
  return hits(res.results);
}
