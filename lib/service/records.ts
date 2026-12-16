import "server-only";
import { HubSpotError, type HubSpotApi } from "../hubspot";
import { lobPlacement, matchExecutive, type ServiceForm, type Values } from "./form";

// Read-only HubSpot lookups behind the service desk: the answers we can fill in
// from a contact or deal the producer owns, and the tickets filed under the
// producer's account executive code. Nothing here writes to HubSpot.

const CONTACT_PROPS = ["firstname", "lastname", "email", "phone", "mobilephone", "company", "hubspot_owner_id"];
const DEAL_PROPS = ["dealname", "policy_number_", "line_of_business", "insurance_company", "hubspot_owner_id"];

export interface Prefill {
  values: Values;
  /** What the form was filled from, for the page header. IDs only in URLs. */
  source: { kind: "contact" | "deal"; id: string; name: string } | null;
  /** Set when the record exists but isn't the producer's, or can't be read. */
  note?: string;
}

function hasOption(form: ServiceForm, field: string, value: string) {
  return !!value && !!form.fields.find((f) => f.name === field)?.options.some((o) => o.value === value);
}

/** Fills the client and policy answers from one contact or deal the producer owns. */
export async function prefill(
  api: HubSpotApi,
  form: ServiceForm,
  ownerId: string | null,
  ref: { contact?: string; deal?: string },
): Promise<Prefill> {
  const values: Values = {};
  const idOk = (s?: string) => !!s && /^\d{1,20}$/.test(s);
  if (!idOk(ref.contact) && !idOk(ref.deal)) return { values, source: null };
  if (!ownerId || !api.get) return { values, source: null, note: "Your email isn't a HubSpot owner, so nothing was filled in." };

  try {
    let contactId = idOk(ref.contact) ? ref.contact! : "";
    let source: Prefill["source"] = null;

    if (idOk(ref.deal)) {
      const d = await api.get("deals", ref.deal!, DEAL_PROPS);
      if (d.properties.hubspot_owner_id !== ownerId) return { values, source: null, note: "That deal isn't yours, so nothing was filled in." };
      const p = d.properties;
      source = { kind: "deal", id: d.id, name: (p.dealname ?? "").trim() || `Deal ${d.id}` };
      if (p.policy_number_) values.policy_number = p.policy_number_.trim();
      const place = lobPlacement(form, (p.line_of_business ?? "").trim());
      if (place) {
        values.policy_type = place.policyType;
        values[place.field] = (p.line_of_business ?? "").trim();
      }
      if (hasOption(form, "insurance_company", (p.insurance_company ?? "").trim())) values.insurance_company = p.insurance_company!.trim();
      if (!contactId) {
        const c = await api.search("contacts", {
          filterGroups: [{ filters: [{ propertyName: "associations.deal", operator: "EQ", value: d.id }] }],
          properties: CONTACT_PROPS,
          limit: 1,
        });
        if (c.results[0]) fillContact(values, c.results[0].properties);
      }
    }

    if (contactId) {
      const c = await api.get("contacts", contactId, CONTACT_PROPS);
      // A deal the producer owns may sit on a client someone else owns; only a
      // direct contact link needs the producer to own the contact.
      if (!source && c.properties.hubspot_owner_id !== ownerId) return { values, source: null, note: "That contact isn't yours, so nothing was filled in." };
      fillContact(values, c.properties);
      if (!source) {
        const name = [c.properties.firstname, c.properties.lastname].map((s) => (s ?? "").trim()).filter(Boolean).join(" ");
        source = { kind: "contact", id: c.id, name: name || (c.properties.email ?? "").trim() || `Contact ${c.id}` };
      }
    }
    return { values, source };
  } catch (e) {
    const status = e instanceof HubSpotError ? e.status : 0;
    return { values: {}, source: null, note: status === 404 ? "That record wasn't found in HubSpot." : "HubSpot didn't answer, so nothing was filled in." };
  }
}

function fillContact(values: Values, p: Record<string, string | null>) {
  const set = (k: string, v?: string | null) => {
    const t = (v ?? "").trim();
    if (t) values[k] = t;
  };
  set("firstname", p.firstname);
  set("lastname", p.lastname);
  set("email", p.email);
  set("phone", p.phone || p.mobilephone);
  if (p.company) {
    set("company_name", p.company);
  }
}

/** The producer's own "Submitting Account Executive" code, or "" if no single option matches. */
export function executiveFor(form: ServiceForm, first?: string | null, last?: string | null): string {
  const f = form.fields.find((x) => x.name === "account_executive");
  return f ? matchExecutive(f.options, first ?? "", last ?? "") : "";
}

// Ticket Pipeline (id 0) stages, verified against portal 44545004 on 2026-12-16.
export const STAGES: Record<string, { label: string; open: boolean }> = {
  "1": { label: "Open", open: true },
  "1288761997": { label: "In progress", open: true },
  "2": { label: "Waiting on client", open: true },
  "3": { label: "Waiting on carrier", open: true },
  "1288761998": { label: "Waiting on internal", open: true },
  "1311280396": { label: "Closed, waiting on documents", open: false },
  "1341987678": { label: "Closed, out of scope", open: false },
  "1311279980": { label: "Closed, documents sent", open: false },
  "1288762000": { label: "Cancelled or duplicate", open: false },
};

export interface TicketRow {
  id: string;
  subject: string;
  stage: string;
  open: boolean;
  request: string;
  type: string;
  createdAt: string;
  updatedAt: string;
  ownerId: string;
}

export interface TicketList {
  rows: TicketRow[];
  total: number;
  error?: string;
  /** True when the private app can't read tickets yet (missing "tickets" scope). */
  needsScope?: boolean;
}

const TICKET_PROPS = ["subject", "hs_pipeline_stage", "request_type", "ticket_type", "createdate", "hs_lastmodifieddate", "hubspot_owner_id", "account_executive"];

/** Tickets filed with this account executive code, newest first. */
export async function listTickets(api: HubSpotApi, executive: string, limit = 50): Promise<TicketList> {
  if (!executive) return { rows: [], total: 0 };
  try {
    const res = await api.search("tickets", {
      filterGroups: [{ filters: [{ propertyName: "account_executive", operator: "EQ", value: executive }] }],
      sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
      properties: TICKET_PROPS,
      limit,
    });
    const rows = res.results.map((r) => {
      const p = r.properties ?? {};
      const st = STAGES[p.hs_pipeline_stage ?? ""];
      return {
        id: r.id,
        subject: (p.subject ?? "").trim() || `Ticket ${r.id}`,
        stage: st?.label ?? "Other stage",
        open: st?.open ?? true,
        request: (p.request_type ?? "").trim(),
        type: (p.ticket_type ?? "").trim(),
        createdAt: p.createdate ?? "",
        updatedAt: p.hs_lastmodifieddate ?? "",
        ownerId: (p.hubspot_owner_id ?? "").trim(),
      };
    });
    return { rows, total: res.total };
  } catch (e) {
    if (e instanceof HubSpotError && e.status === 403) {
      return { rows: [], total: 0, needsScope: true, error: "The app can't read tickets yet. Add the HubSpot \"tickets\" scope to the private app." };
    }
    return { rows: [], total: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

export function ticketUrl(id: string): string {
  return `https://app.hubspot.com/contacts/${process.env.HUBSPOT_PORTAL_ID || "44545004"}/record/0-5/${id}`;
}
