import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { hubspot } from "@/lib/hubspot";
import { resolveOwner } from "@/lib/book/service";
import { MAX_QUERY, MIN_QUERY, recentContacts, searchContacts } from "@/lib/contacts/search";

export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };
const unauthorized = () => NextResponse.json({ error: "Sign in required" }, { status: 401, headers });

// Read-only contact lookup for the intake. Failures return an empty list, so
// the producer falls back to typing the details by hand.

/** GET: the signed-in producer's recent contacts. */
export async function GET() {
  const session = await getStaffSession();
  if (!session) return unauthorized();
  try {
    const owner = await resolveOwner(session.user!.email!);
    const contacts = owner ? await recentContacts(hubspot, owner.id) : [];
    return NextResponse.json({ mode: "recent", contacts }, { headers });
  } catch {
    return NextResponse.json({ mode: "recent", contacts: [], unavailable: true }, { headers });
  }
}

/** POST { q }: HubSpot search over the producer's own contacts. The term
 *  rides in the body, never the URL, so client names stay out of request logs. */
export async function POST(req: Request) {
  const session = await getStaffSession();
  if (!session) return unauthorized();
  const body = (await req.json().catch(() => null)) as { q?: unknown } | null;
  const q = typeof body?.q === "string" ? body.q.trim().slice(0, MAX_QUERY) : "";
  if (q.length < MIN_QUERY) return NextResponse.json({ mode: "search", contacts: [] }, { headers });
  try {
    const owner = await resolveOwner(session.user!.email!);
    const contacts = owner ? await searchContacts(hubspot, q, owner.id) : [];
    return NextResponse.json({ mode: "search", contacts }, { headers });
  } catch {
    return NextResponse.json({ mode: "search", contacts: [], unavailable: true }, { headers });
  }
}
