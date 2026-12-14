import "server-only";
import { getStaffSession } from "@/lib/auth";
import { lookupProducer, type ProducerProfile } from "./hubspot";
import type { PersonalizeInput, ProducerInput } from "./types";

export async function requireStaff() {
  const s = await getStaffSession();
  return s?.user?.email ? { email: s.user.email.toLowerCase(), name: s.user.name ?? "" } : null;
}

/** Defaults for the producer card: HubSpot user record first, then the SSO name. */
export async function producerDefaults(email: string, ssoName: string): Promise<ProducerProfile> {
  const p = await lookupProducer(email);
  return { ...p, name: p.name || ssoName || email.split("@")[0] };
}

/**
 * The email on the PDF is always the signed-in producer's. Name, title and phone are editable
 * because HubSpot is missing phones for many users.
 */
export function lockProducer(input: PersonalizeInput, sessionEmail: string): ProducerInput {
  return { ...input.producer, email: sessionEmail };
}

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
