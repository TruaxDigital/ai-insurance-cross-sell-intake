import "server-only";
import { parseDefinition, type ServiceForm, type SubmitField } from "./form";

// Reads and submits the Producer Service Request form through HubSpot's public
// forms endpoints. No private app token is used: the app submits exactly what
// the shared form link would, so HubSpot's own routing, round robin, Producer
// Form reporting and CES surveys run unchanged (Aaron, 2026-12-16).

const DEFAULT_GUID = "f7f7a2a5-7174-49aa-8142-22814d87599e";
const TTL_MS = 10 * 60 * 1000;

export const portalId = () => process.env.HUBSPOT_PORTAL_ID || "44545004";
export const formGuid = () => process.env.SERVICE_FORM_GUID || DEFAULT_GUID;

let cache: { at: number; form: ServiceForm } | null = null;

export function clearServiceFormCache() {
  cache = null;
}

/** The live form, cached for 10 minutes per server process. */
export async function loadServiceForm(now = Date.now()): Promise<ServiceForm> {
  if (cache && now - cache.at < TTL_MS) return cache.form;
  const url = `https://forms.hsforms.com/embed/v4/render-definition/${portalId()}/${formGuid()}`;
  const res = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HubSpot forms returned ${res.status} for the service form`);
  const form = parseDefinition(await res.json());
  cache = { at: now, form };
  return form;
}

export interface SubmitResult {
  ok: boolean;
  /** HubSpot's own error text, when it refused the submission. */
  error?: string;
}

/** Sends one submission. Never logs field values: they name a client. */
export async function submitServiceForm(fields: SubmitField[], context: { pageUri: string; pageName: string }): Promise<SubmitResult> {
  const url = `https://api.hsforms.com/submissions/v3/integration/submit/${portalId()}/${formGuid()}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      // HubSpot's API demands every required field, even ones the form's own
      // rules hide. The app checks the shown fields with those same rules
      // (validate in ./form), so HubSpot's blanket check is skipped (Aaron, 2026-12-16).
      body: JSON.stringify({ submittedAt: Date.now(), skipValidation: true, fields, context }),
    });
  } catch (e) {
    return { ok: false, error: `Could not reach HubSpot forms: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => ({}))) as { message?: string; errors?: { message?: string }[] };
  const detail = body.errors?.map((e) => e.message).filter(Boolean).join("; ");
  return { ok: false, error: `HubSpot ${res.status}: ${detail || body.message || "submission refused"}` };
}
