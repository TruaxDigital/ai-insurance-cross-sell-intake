import { NextResponse } from "next/server";
import { rebuild } from "@/lib/book/service";
import { targetOwners } from "@/lib/book/store";
import { describeError } from "@/lib/hubspot";

export const runtime = "nodejs";
export const maxDuration = 300;

// Nightly cache build, called by Vercel Cron (vercel.json). Vercel sends
// "Authorization: Bearer $CRON_SECRET". Anything else is refused.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const results: { owner: string; ok: boolean; error?: string }[] = [];
  for (const email of await targetOwners()) {
    try {
      const raw = await rebuild(email);
      results.push({ owner: email, ok: !!raw, ...(raw ? {} : { error: "Not a HubSpot owner" }) });
    } catch (e) {
      results.push({ owner: email, ok: false, error: describeError(e) });
    }
  }
  return NextResponse.json({ synced: results.filter((r) => r.ok).length, results });
}
