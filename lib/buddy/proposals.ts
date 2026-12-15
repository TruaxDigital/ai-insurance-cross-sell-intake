import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { ASSOC, assoc, describeError, HubSpotError, recordUrl, type HubSpotApi } from "../hubspot";

// HubSpot updates from Buddy chat. The model can only PROPOSE a change.
// A proposal is a signed token the browser shows as a confirm card. Nothing
// is written until the producer presses Confirm, and the confirm route
// re-checks ownership and that the record hasn't changed since.
// Tokens are signed, not stored. Each carries a random ID (jti) that the
// confirm route spends once, so a token can't be replayed. Only that random
// ID is recorded, never client data.

const TTL_MS = 30 * 60 * 1000;

export type ProposalKind = "update_deal" | "update_contact" | "add_note";

export interface Proposal {
  v: 1;
  kind: ProposalKind;
  email: string;
  ownerId: string;
  objectType: "deals" | "contacts";
  id: string;
  recordName: string;
  /** Properties to set. Empty for add_note. */
  set: Record<string, string>;
  /** Values seen when the proposal was made, to catch changes made since. */
  before: Record<string, string | null>;
  /** What the confirm card shows. */
  lines: { label: string; from: string; to: string }[];
  note?: string;
  /** Random one-time ID, spent on confirm. */
  jti: string;
  exp: number;
}

export interface ProposalCard {
  token: string;
  title: string;
  recordName: string;
  link: string;
  lines: Proposal["lines"];
  note?: string;
}

export class ProposalError extends Error {}

function secret(): string {
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) throw new ProposalError("NEXTAUTH_SECRET is not set on the server.");
  return s;
}

const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (body: string) => createHmac("sha256", secret()).update("buddy-proposal:" + body).digest("base64url");

export function signProposal(p: Proposal): string {
  const body = b64(JSON.stringify(p));
  return `${body}.${sign(body)}`;
}

export function verifyProposal(token: string, email: string, now = Date.now()): Proposal {
  const [body, sig] = String(token).split(".");
  if (!body || !sig) throw new ProposalError("That change request is not valid.");
  const want = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new ProposalError("That change request is not valid.");
  let p: Proposal;
  try {
    p = JSON.parse(Buffer.from(body, "base64url").toString()) as Proposal;
  } catch {
    throw new ProposalError("That change request is not valid.");
  }
  if (p?.v !== 1 || !p.jti) throw new ProposalError("That change request is out of date.");
  if (p.email !== email.toLowerCase()) throw new ProposalError("That change request belongs to someone else.");
  if (now > p.exp) throw new ProposalError("That change request expired. Ask Buddy again.");
  return p;
}

export function toCard(p: Proposal, token: string): ProposalCard {
  const title = p.kind === "add_note" ? "Add a note" : p.kind === "update_deal" ? "Update deal" : "Update contact";
  return { token, title, recordName: p.recordName, link: recordUrl(p.objectType === "deals" ? "0-3" : "0-1", p.id), lines: p.lines, note: p.note };
}

/** Stage labels in this portal start with coloured emoji. Copy rules ban emoji, so strip them. */
export function cleanLabel(label: string): string {
  return label.replace(/^[^\p{L}\p{N}]+/u, "").trim();
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export function validDay(v: string): boolean {
  if (!ISO_DAY.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** HubSpot date fields may come back as YYYY-MM-DD, ISO or epoch ms. */
function asDay(v: string | null | undefined): string | null {
  if (!v) return null;
  if (ISO_DAY.test(v)) return v;
  const ms = /^\d{10,}$/.test(v) ? Number(v) : Date.parse(v);
  return Number.isNaN(ms) ? v : new Date(ms).toISOString().slice(0, 10);
}

interface Ctx {
  email: string;
  ownerId: string;
  api: HubSpotApi;
  now: Date;
}

const DEAL_READ = ["dealname", "dealstage", "pipeline", "x_date", "expiry_date", "hubspot_owner_id"];
const CONTACT_READ = ["firstname", "lastname", "email", "hs_lead_status", "hubspot_owner_id"];

/**
 * Reads the record directly by ID (the search index can trail writes by
 * seconds) and checks it belongs to this producer.
 */
async function ownedRecord(ctx: Ctx, objectType: "deals" | "contacts", id: string) {
  const clean = String(id ?? "").replace(/\D/g, "");
  if (!clean) throw new ProposalError("A record ID is required.");
  const notYours = `That ${objectType === "deals" ? "deal" : "contact"} isn't one of yours, or it doesn't exist. Buddy only changes your own records.`;
  if (!ctx.api.get) throw new ProposalError("HubSpot record reads are not available.");
  let r;
  try {
    r = await ctx.api.get(objectType, clean, objectType === "deals" ? DEAL_READ : CONTACT_READ);
  } catch (e) {
    if (e instanceof HubSpotError && e.status === 404) throw new ProposalError(notYours);
    throw e;
  }
  if (!r || String(r.properties?.hubspot_owner_id ?? "") !== String(ctx.ownerId)) throw new ProposalError(notYours);
  return r;
}

/** The record on screen, if it exists and is this producer's. Never throws. */
export async function recordInView(ctx: Ctx, objectType: "deals" | "contacts", id: string) {
  try {
    const r = await ownedRecord(ctx, objectType, id);
    const name = objectType === "deals" ? r.properties.dealname || `Deal ${r.id}` : contactName(r.properties);
    return { objectType, recordId: r.id, name };
  } catch {
    return null;
  }
}

const contactName = (p: Record<string, string | null>) => [p.firstname, p.lastname].filter(Boolean).join(" ") || p.email || "Contact";
const base = (ctx: Ctx) => ({ v: 1 as const, email: ctx.email.toLowerCase(), ownerId: ctx.ownerId, jti: randomUUID(), exp: ctx.now.getTime() + TTL_MS });

export async function proposeDealUpdate(
  ctx: Ctx,
  input: { deal_id: string; stage: string | null; x_date: string | null; expiry_date: string | null },
): Promise<Proposal> {
  const deal = await ownedRecord(ctx, "deals", input.deal_id);
  const p = deal.properties;
  const set: Record<string, string> = {};
  const before: Record<string, string | null> = {};
  const lines: Proposal["lines"] = [];

  if (input.stage) {
    if (!ctx.api.pipelineStages || !p.pipeline) throw new ProposalError("Can't read this deal's pipeline.");
    const stages = await ctx.api.pipelineStages(p.pipeline);
    const want = cleanLabel(input.stage).toLowerCase();
    const hit = stages.find((s) => s.id === input.stage) ?? stages.find((s) => cleanLabel(s.label).toLowerCase() === want);
    if (!hit) throw new ProposalError(`No stage called "${input.stage}" in this deal's pipeline. Stages: ${stages.map((s) => cleanLabel(s.label)).join(", ")}.`);
    if (hit.id !== p.dealstage) {
      const cur = stages.find((s) => s.id === p.dealstage);
      set.dealstage = hit.id;
      before.dealstage = p.dealstage ?? null;
      lines.push({ label: "Stage", from: cur ? cleanLabel(cur.label) : "(none)", to: cleanLabel(hit.label) });
    }
  }
  for (const [key, label] of [["x_date", "X-date"], ["expiry_date", "Policy expiry"]] as const) {
    const v = input[key];
    if (!v) continue;
    if (!validDay(v)) throw new ProposalError(`${label} must be a real date like 2027-03-31.`);
    const cur = asDay(p[key]);
    if (cur !== v) {
      set[key] = v;
      before[key] = cur;
      lines.push({ label, from: cur ?? "(blank)", to: v });
    }
  }
  if (!lines.length) throw new ProposalError("Nothing would change. The deal already has those values.");
  return { ...base(ctx), kind: "update_deal", objectType: "deals", id: deal.id, recordName: p.dealname || `Deal ${deal.id}`, set, before, lines };
}

export async function proposeLeadStatus(ctx: Ctx, input: { contact_id: string; lead_status: string }): Promise<Proposal> {
  const c = await ownedRecord(ctx, "contacts", input.contact_id);
  const options = await ctx.api.getPropertyOptions("contacts", "hs_lead_status");
  const want = String(input.lead_status ?? "").trim().toLowerCase();
  const hit = options.find((o) => o.value.toLowerCase() === want || o.label.toLowerCase() === want);
  if (!hit) throw new ProposalError(`"${input.lead_status}" isn't a lead status. Options: ${options.map((o) => o.label).join(", ")}.`);
  const cur = c.properties.hs_lead_status ?? null;
  if (cur === hit.value) throw new ProposalError(`Lead status is already ${hit.label}.`);
  const curLabel = options.find((o) => o.value === cur)?.label ?? cur ?? "(blank)";
  return {
    ...base(ctx),
    kind: "update_contact",
    objectType: "contacts",
    id: c.id,
    recordName: contactName(c.properties),
    set: { hs_lead_status: hit.value },
    before: { hs_lead_status: cur },
    lines: [{ label: "Lead status", from: curLabel, to: hit.label }],
  };
}

export async function proposeNote(ctx: Ctx, input: { record_type: "deal" | "contact"; record_id: string; text: string }): Promise<Proposal> {
  const objectType = input.record_type === "deal" ? "deals" : "contacts";
  const r = await ownedRecord(ctx, objectType, input.record_id);
  const text = String(input.text ?? "").trim().slice(0, 1500);
  if (!text) throw new ProposalError("The note is empty.");
  return {
    ...base(ctx),
    kind: "add_note",
    objectType,
    id: r.id,
    recordName: objectType === "deals" ? r.properties.dealname || `Deal ${r.id}` : contactName(r.properties),
    set: {},
    before: {},
    lines: [],
    note: text,
  };
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Applies a confirmed proposal. Re-checks that the record is still the
 * producer's and unchanged since the proposal, writes it, then logs a note
 * on the record saying what changed and who confirmed it.
 */
export async function applyProposal(p: Proposal, actorName: string, api: HubSpotApi, now = new Date()) {
  const ctx = { email: p.email, ownerId: p.ownerId, api, now };
  const current = await ownedRecord(ctx, p.objectType, p.id);
  for (const [k, v] of Object.entries(p.before)) {
    const cur = k === "x_date" || k === "expiry_date" ? asDay(current.properties[k]) : current.properties[k] ?? null;
    if ((cur ?? null) !== (v ?? null)) throw new ProposalError("This record changed since Buddy suggested the update. Ask Buddy again.");
  }
  if (Object.keys(p.set).length) {
    if (!api.update) throw new ProposalError("HubSpot updates are not available.");
    await api.update(p.objectType, p.id, p.set);
  }
  const typeId = p.objectType === "deals" ? ASSOC.noteToDeal : ASSOC.noteToContact;
  const body =
    p.kind === "add_note"
      ? `${escapeHtml(p.note ?? "").replace(/\n/g, "<br>")}<br><br><em>Logged through Broker Buddy by ${escapeHtml(actorName)}.</em>`
      : `<strong>Updated through Broker Buddy by ${escapeHtml(actorName)}</strong><br>${p.lines.map((l) => `${escapeHtml(l.label)}: ${escapeHtml(l.from)} to ${escapeHtml(l.to)}`).join("<br>")}`;
  const note = () => api.create("notes", { hs_note_body: body, hs_timestamp: now.toISOString(), hubspot_owner_id: p.ownerId }, [assoc(p.id, typeId)]);
  if (p.kind === "add_note") {
    await note();
    return { link: recordUrl(p.objectType === "deals" ? "0-3" : "0-1", p.id), noteLogged: true };
  }
  try {
    await note();
  } catch (noteErr) {
    // Aaron's rule (2026-12-15): no change stays in HubSpot without its log note.
    // Put the old values back, then report that nothing changed.
    const undo = Object.fromEntries(Object.keys(p.set).map((k) => [k, p.before[k] ?? ""]));
    try {
      await api.update!(p.objectType, p.id, undo);
    } catch (undoErr) {
      throw new ProposalError(`The change saved but its log note didn't (${describeError(noteErr)}), and undoing it failed (${describeError(undoErr)}). Check the record in HubSpot and add a note by hand.`);
    }
    throw new ProposalError(`HubSpot didn't save the log note (${describeError(noteErr)}), so Buddy undid the change. Nothing changed. Try again in a minute.`);
  }
  return { link: recordUrl(p.objectType === "deals" ? "0-3" : "0-1", p.id), noteLogged: true };
}
