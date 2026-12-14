import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { submissionSchema, flattenIssues, type SubmitResponse } from "@/lib/schema";
import { processSubmission } from "@/lib/submit";
import { hubspot, describeError } from "@/lib/hubspot";
import { getCarriers } from "@/lib/carriers";
import { logSubmission } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ ok: false, lines: [], warnings: [], error: "Sign in with your getcertain.ca account." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ ok: false, lines: [], warnings: [], error: "Request body is not valid JSON." }, { status: 400 });
  }

  const parsed = submissionSchema.safeParse(payload);
  if (!parsed.success) {
    const body: SubmitResponse = {
      ok: false,
      lines: [],
      warnings: [],
      error: "Some fields need attention.",
      fieldErrors: flattenIssues(parsed.error),
    };
    await safeLog(payload, null, body);
    return NextResponse.json(body, { status: 422 });
  }

  // Producer credit comes from the signed-in account, so reporting by producer can be trusted.
  parsed.data.producerEmail = session.user!.email!.toLowerCase();

  let result: SubmitResponse;
  try {
    result = await processSubmission(parsed.data, { api: hubspot, carriers: getCarriers });
  } catch (e) {
    result = { ok: false, lines: [], warnings: [], error: `Submission failed: ${describeError(e)}. Use Copy as JSON so nothing is lost.` };
  }

  const id = await safeLog(payload, parsed.data, result);
  if (id) result.submissionId = id;
  else if (process.env.DATABASE_URL || process.env.POSTGRES_URL) {
    result.warnings.push("The submission log could not be written. HubSpot records are unaffected.");
  }
  return NextResponse.json(result, { status: result.contact ? 200 : 502 });
}

async function safeLog(...args: Parameters<typeof logSubmission>) {
  try {
    return await logSubmission(...args);
  } catch (e) {
    console.error("submission log failed", describeError(e));
    return null;
  }
}
