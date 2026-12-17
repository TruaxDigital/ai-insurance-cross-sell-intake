import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { hubspot } from "@/lib/hubspot";
import { resolveOwner } from "@/lib/book/service";
import { submissionFields, validate, type Values } from "@/lib/service/form";
import { loadServiceForm, submitServiceForm } from "@/lib/service/hubspot-form";
import { prefill } from "@/lib/service/records";

export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };
const unauthorized = () => NextResponse.json({ error: "Sign in required" }, { status: 401, headers });

/** GET ?contact=ID or ?deal=ID: answers filled from a record the producer owns. IDs only, never names. */
export async function GET(req: Request) {
  const session = await getStaffSession();
  if (!session) return unauthorized();
  const q = new URL(req.url).searchParams;
  try {
    const [form, owner] = await Promise.all([loadServiceForm(), resolveOwner(session.user!.email!)]);
    const p = await prefill(hubspot, form, owner?.id ?? null, { contact: q.get("contact") ?? undefined, deal: q.get("deal") ?? undefined });
    return NextResponse.json(p, { headers });
  } catch {
    return NextResponse.json({ values: {}, source: null, note: "HubSpot didn't answer, so nothing was filled in." }, { headers });
  }
}

/** POST { values }: checks the answers against the live form, then submits it to HubSpot. */
export async function POST(req: Request) {
  const session = await getStaffSession();
  if (!session) return unauthorized();
  const body = (await req.json().catch(() => null)) as { values?: unknown } | null;
  const raw = body && typeof body.values === "object" && body.values ? (body.values as Record<string, unknown>) : null;
  if (!raw) return NextResponse.json({ error: "Nothing to send." }, { status: 400, headers });
  const values: Values = {};
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") values[k] = v.slice(0, 5000);

  let form;
  try {
    form = await loadServiceForm();
  } catch (e) {
    return NextResponse.json({ error: `Couldn't load the service form from HubSpot. ${e instanceof Error ? e.message : ""}`.trim() }, { status: 502, headers });
  }
  const errors = validate(form, values);
  if (Object.keys(errors).length) return NextResponse.json({ error: "Some answers need a fix.", fieldErrors: errors }, { status: 422, headers });

  const origin = new URL(req.url).origin;
  const result = await submitServiceForm(submissionFields(form, values), { pageUri: `${origin}/service`, pageName: "Service desk (producer portal)" });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502, headers });
  return NextResponse.json({ ok: true }, { headers });
}
