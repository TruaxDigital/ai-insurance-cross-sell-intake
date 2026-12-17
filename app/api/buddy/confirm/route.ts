import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth";
import { describeError, hubspot } from "@/lib/hubspot";
import { resolveOwner } from "@/lib/book/service";
import { applyProposal, ProposalError, verifyProposal } from "@/lib/buddy/proposals";
import { claimToken, releaseToken } from "@/lib/buddy/confirms";

export const runtime = "nodejs";
export const maxDuration = 30;

/** The producer pressed Confirm on a Scout change card. */
export async function POST(req: Request) {
  const s = await getStaffSession();
  const email = s?.user?.email?.toLowerCase();
  if (!email) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { token } = ((await req.json().catch(() => ({}))) ?? {}) as { token?: string };
  let claimed: string | null = null;
  try {
    const p = verifyProposal(String(token ?? ""), email);
    // The owner ID in the token must still be this person's HubSpot owner record.
    const owner = await resolveOwner(email);
    if (!owner || owner.id !== p.ownerId) throw new ProposalError("Your HubSpot owner record changed. Ask Scout again.");
    if (!(await claimToken(p.jti, p.exp))) {
      return NextResponse.json({ ok: false, error: "This change was already confirmed." }, { status: 409 });
    }
    claimed = p.jti;
    const out = await applyProposal(p, owner.name ?? email, hubspot);
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    // Free the token so the producer can retry. If an undo failed and the change
    // is still live, a retry is refused by the "changed since" check anyway.
    if (claimed) await releaseToken(claimed).catch(() => undefined);
    const msg = e instanceof ProposalError ? e.message : `HubSpot didn't take the change: ${describeError(e)}`;
    return NextResponse.json({ ok: false, error: msg }, { status: e instanceof ProposalError ? 400 : 502 });
  }
}
