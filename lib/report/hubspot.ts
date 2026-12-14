import "server-only";

// Small HubSpot client for the report module only. The intake app's lib/hubspot.ts
// is left untouched. Needs the private app token scopes:
//   crm.objects.users.read, crm.objects.contacts.read, crm.objects.deals.read,
//   crm.objects.contacts.write (notes on contacts), crm.objects.deals.write, files
const BASE = "https://api.hubapi.com";

export class HubSpotReportError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

function token() {
  const t = process.env.HUBSPOT_PRIVATE_APP_TOKEN;
  if (!t) throw new HubSpotReportError("HUBSPOT_PRIVATE_APP_TOKEN is not set on the server.");
  return t;
}

async function hs<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token()}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const res = await fetch(`${BASE}${path}`, { ...init, headers, cache: "no-store" });
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const j = await res.json();
      msg = j.message ? `${j.message}${j.category ? ` (${j.category})` : ""}` : msg;
    } catch {}
    throw new HubSpotReportError(`HubSpot: ${msg}`, res.status);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

type SearchRes = { total: number; results: { id: string; properties: Record<string, string | null> }[] };

export type ProducerProfile = { name: string; email: string; phone: string; title: string; ownerId: string | null };

/** Producer name, phone, title from the HubSpot users object (hs_main_phone). */
export async function lookupProducer(email: string): Promise<ProducerProfile> {
  const blank: ProducerProfile = { name: "", email, phone: "", title: "", ownerId: null };
  try {
    const r = await hs<SearchRes>("/crm/v3/objects/users/search", {
      method: "POST",
      body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: "hs_email", operator: "EQ", value: email.toLowerCase() }] }],
        properties: ["hs_given_name", "hs_family_name", "hs_main_phone", "hs_job_title", "hubspot_owner_id", "hs_email"],
        limit: 1,
      }),
    });
    const p = r.results[0]?.properties;
    if (!p) return blank;
    return {
      name: [p.hs_given_name, p.hs_family_name].filter(Boolean).join(" "),
      email,
      phone: formatPhone(p.hs_main_phone ?? ""),
      title: p.hs_job_title ?? "",
      ownerId: p.hubspot_owner_id ?? null,
    };
  } catch {
    return blank; // Missing scope or no match: the form lets the producer type it in.
  }
}

/** +16475551234 -> (647) 555-1234. Leaves anything else as typed. */
export function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, "");
  const n = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : raw.trim();
}

export async function findContactIdByEmail(email: string): Promise<string | null> {
  const r = await hs<SearchRes>("/crm/v3/objects/contacts/search", {
    method: "POST",
    body: JSON.stringify({
      filterGroups: [{ filters: [{ propertyName: "email", operator: "EQ", value: email.toLowerCase() }] }],
      properties: ["email"],
      limit: 1,
    }),
  });
  return r.results[0]?.id ?? null;
}

export async function dealExists(dealId: string): Promise<boolean> {
  try {
    await hs(`/crm/v3/objects/deals/${dealId}?properties=dealname`);
    return true;
  } catch (e) {
    if (e instanceof HubSpotReportError && e.status === 404) return false;
    throw e;
  }
}

/** Uploads the PDF to HubSpot Files as a private file. Returns the file ID. */
export async function uploadPdf(pdf: Buffer, fileName: string): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), fileName);
  form.append("fileName", fileName);
  form.append("folderPath", "/industry-reports");
  form.append("options", JSON.stringify({ access: "PRIVATE", overwrite: false, duplicateValidationStrategy: "NONE" }));
  const r = await hs<{ id: string }>("/files/v3/files", { method: "POST", body: form });
  return r.id;
}

// HubSpot-defined association type IDs (same values the intake app uses).
const NOTE_TO_CONTACT = 202;
const NOTE_TO_DEAL = 214;

export async function createReportNote(opts: {
  bodyHtml: string; fileId: string; contactId?: string | null; dealId?: string | null; ownerId?: string | null;
}): Promise<string> {
  const associations = [
    ...(opts.contactId ? [{ to: { id: opts.contactId }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: NOTE_TO_CONTACT }] }] : []),
    ...(opts.dealId ? [{ to: { id: opts.dealId }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: NOTE_TO_DEAL }] }] : []),
  ];
  const r = await hs<{ id: string }>("/crm/v3/objects/notes", {
    method: "POST",
    body: JSON.stringify({
      properties: {
        hs_timestamp: new Date().toISOString(),
        hs_note_body: opts.bodyHtml,
        hs_attachment_ids: opts.fileId,
        ...(opts.ownerId ? { hubspot_owner_id: opts.ownerId } : {}),
      },
      associations,
    }),
  });
  return r.id;
}
