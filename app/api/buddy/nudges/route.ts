import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { describeError } from "@/lib/hubspot";
import { getNudges } from "@/lib/buddy/nudges";
import { resolveViewer } from "@/lib/book/viewer";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Ranked next best actions for the signed-in producer (or, for an admin, `?as=`). Rules only, no AI cost. */
export async function GET(req: Request) {
  const s = await getStaffSession();
  const email = s?.user?.email?.toLowerCase();
  if (!email) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const limit = Math.min(25, Math.max(1, Number(params.get("limit")) || 10));
  const { subject } = resolveViewer(email, params.get("as"));
  try {
    return NextResponse.json({ nudges: await getNudges(subject, { limit }) });
  } catch (e) {
    return NextResponse.json({ error: describeError(e) }, { status: 502 });
  }
}
