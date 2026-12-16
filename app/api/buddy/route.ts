import { NextResponse } from "next/server";
import { z } from "zod";
import { getStaffSession } from "@/lib/auth";
import { hubspot, describeError } from "@/lib/hubspot";
import { resolveOwner } from "@/lib/book/service";
import { BuddyError, chat, MAX_HISTORY_TURNS, MAX_MESSAGE_CHARS } from "@/lib/buddy/chat";
import { recordInView } from "@/lib/buddy/proposals";
import { resolveViewer } from "@/lib/book/viewer";
import { addTokens, getAllowance, reserve } from "@/lib/buddy/usage";

export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(8000) }))
    .max(MAX_HISTORY_TURNS * 2 + 2)
    .default([]),
  deep: z.boolean().default(false),
  /** The record open on screen (docked Buddy). Checked for ownership before use. */
  context: z
    .object({ objectType: z.enum(["deals", "contacts"]), recordId: z.string().regex(/^\d{1,20}$/), label: z.string().max(200).optional() })
    .nullish(),
  /** Admins only: the producer to view as. Ignored for everyone else. */
  as: z.string().max(200).nullish(),
});

async function me() {
  const s = await getStaffSession();
  return s?.user?.email?.toLowerCase() ?? null;
}

/** Today's allowance for the signed-in producer. */
export async function GET() {
  const email = await me();
  if (!email) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    return NextResponse.json(await getAllowance(email));
  } catch (e) {
    return NextResponse.json({ error: describeError(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const email = await me();
  if (!email) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Message missing or too long." }, { status: 400 });
  const { message, history, deep, context, as } = parsed.data;
  const viewer = resolveViewer(email, as);
  const subject = viewer.subject;

  const owner = await resolveOwner(subject).catch(() => null);
  if (!owner) {
    const error = viewer.viewingOther
      ? `${subject} isn't a HubSpot owner, so there's nothing to show.`
      : "Buddy works from your HubSpot records, and this account isn't a HubSpot owner.";
    return NextResponse.json({ error }, { status: 403 });
  }

  // The daily allowance always counts against the person signed in.
  const allowance = await reserve(email, deep);
  if (!allowance.ok) {
    const deepOnly = deep && allowance.used < allowance.limit;
    return NextResponse.json(
      {
        error: deepOnly
          ? `You've used today's ${allowance.deepLimit} deep analyses. Turn deep analysis off to keep chatting.`
          : `You've used today's ${allowance.limit} messages. Buddy resets at midnight.`,
        allowance,
      },
      { status: 429 },
    );
  }

  try {
    const now = new Date();
    const inView = context ? await recordInView({ email: subject, ownerId: owner.id, api: hubspot, now }, context.objectType, context.recordId) : null;
    const viewing = viewer.viewingOther ? { email, readOnly: true as const } : null;
    const result = await chat({ email: subject, ownerId: owner.id, ownerName: owner.name, api: hubspot, now, inView, viewer: viewing }, history, message, deep);
    await addTokens(email, result.usage.input, result.usage.output, now).catch(() => undefined);
    return NextResponse.json({ reply: result.reply, proposals: result.proposals, model: result.model, toolsUsed: result.toolsUsed, allowance });
  } catch (e) {
    const msg = e instanceof BuddyError ? e.message : `Buddy hit a problem: ${describeError(e)}`;
    return NextResponse.json({ error: msg, allowance }, { status: 502 });
  }
}
