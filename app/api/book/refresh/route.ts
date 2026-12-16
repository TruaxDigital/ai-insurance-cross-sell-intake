import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { resolveViewer } from "@/lib/book/viewer";
import { getBook } from "@/lib/book/service";
import { readCache } from "@/lib/book/store";
import { describeError } from "@/lib/hubspot";

export const runtime = "nodejs";
export const maxDuration = 60;

const MIN_GAP_MS = 5 * 60 * 1000;

/** Refresh button. Rebuilds one book from HubSpot, at most every 5 minutes. */
export async function POST(req: Request) {
  const session = await getStaffSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { as?: string };
  // Same rule as the pages: only admins, and only for a staff address.
  const who = resolveViewer(session.user!.email!, body.as).subject;
  const cached = await readCache(who, "actuals").catch(() => null);
  if (cached && Date.now() - cached.refreshedAt.getTime() < MIN_GAP_MS) {
    return NextResponse.json({ ok: true, skipped: true, refreshedAt: cached.refreshedAt.toISOString() });
  }
  try {
    const book = await getBook(who, { force: true });
    return NextResponse.json({ ok: true, refreshedAt: book.refreshedAt });
  } catch (e) {
    return NextResponse.json({ ok: false, error: describeError(e) }, { status: 502 });
  }
}
