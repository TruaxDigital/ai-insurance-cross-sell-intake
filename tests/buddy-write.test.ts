import { beforeEach, describe, expect, it, vi } from "vitest";
import { HubSpotError, type CrmRecord, type HubSpotApi } from "@/lib/hubspot";

const queue: any[] = [];
const sent: any[] = [];
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = {
      messages: {
        create: async (args: any) => {
          sent.push(args);
          return queue.shift();
        },
      },
    };
  },
}));
vi.mock("@/lib/book/service", () => ({ getScorecard: async () => null, getTodayList: async () => ({ dates: [], stale: [], untouched: [] }) }));

const P = await import("@/lib/buddy/proposals");
const { chat } = await import("@/lib/buddy/chat");

function fake() {
  const records: Record<string, CrmRecord[]> = {
    deals: [
      { id: "10", properties: { dealname: "ZZTEST - Acme - CGL", dealstage: "s1", pipeline: "p1", x_date: "2027-03-01", expiry_date: null, hubspot_owner_id: "111" } },
      { id: "20", properties: { dealname: "Not mine", dealstage: "s1", pipeline: "p1", hubspot_owner_id: "999" } },
    ],
    contacts: [
      { id: "1", properties: { firstname: "Zz", lastname: "Test", hs_lead_status: "NEW", hubspot_owner_id: "111" } },
      { id: "2", properties: { firstname: "Other", lastname: "Client", hs_lead_status: "NEW", hubspot_owner_id: "999" } },
    ],
  };
  const updates: any[] = [];
  const created: any[] = [];
  const failNotes = { on: false };
  const api: HubSpotApi = {
    async search(type, body: any) {
      const rows = (records[type] ?? []).filter((r) =>
        body.filterGroups[0].filters.every((f: any) => (f.propertyName === "hs_object_id" ? r.id : r.properties[f.propertyName]) === f.value),
      );
      return { total: rows.length, results: rows };
    },
    async get(type, id) {
      const r = (records[type] ?? []).find((x) => x.id === id);
      if (!r) throw new HubSpotError("Not found", 404);
      return { id: r.id, properties: { ...r.properties } };
    },
    async create(type, properties, associations) {
      if (failNotes.on && type === "notes") throw new Error("note failed");
      created.push({ type, properties, associations });
      return { id: "n" + created.length, properties };
    },
    async update(type, id, properties) {
      updates.push({ type, id, properties });
      const r = records[type].find((x) => x.id === id)!;
      Object.assign(r.properties, properties);
      return r;
    },
    async pipelineStages() {
      return [
        { id: "s1", label: "\u{1F7E3} New Inquiry" },
        { id: "s2", label: "\u{1F7E3} Quote Generated" },
        { id: "s3", label: "\u{1F534} Closed Lost" },
      ];
    },
    async listOwners() { return []; },
    async getPropertyOptions() {
      return [{ value: "NEW", label: "New" }, { value: "ATTEMPTED_TO_CONTACT", label: "Attempted to Contact" }];
    },
  };
  return { api, updates, created, records, failNotes };
}

const now = new Date(Date.UTC(2027, 0, 10, 15));
const ctx = (api: HubSpotApi) => ({ email: "pat@getcertain.ca", ownerId: "111", api, now });

beforeEach(() => {
  process.env.NEXTAUTH_SECRET = "test-secret";
  process.env.ANTHROPIC_API_KEY = "test";
  queue.length = 0;
  sent.length = 0;
});

describe("proposal tokens", () => {
  it("round-trips, and refuses tampering, other users and expiry", async () => {
    const { api } = fake();
    const p = await P.proposeLeadStatus(ctx(api), { contact_id: "1", lead_status: "Attempted to Contact" });
    const t = P.signProposal(p);
    expect(P.verifyProposal(t, "PAT@getcertain.ca", now.getTime()).set).toEqual({ hs_lead_status: "ATTEMPTED_TO_CONTACT" });
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...p, ownerId: "999" })).toString("base64url");
    expect(() => P.verifyProposal(`${forged}.${sig}`, "pat@getcertain.ca", now.getTime())).toThrow(/not valid/);
    expect(() => P.verifyProposal(t, "sam@getcertain.ca", now.getTime())).toThrow(/someone else/);
    expect(() => P.verifyProposal(t, "pat@getcertain.ca", now.getTime() + 31 * 60_000)).toThrow(/expired/);
    expect(body.length).toBeGreaterThan(10);
  });
});

describe("proposals", () => {
  it("resolves a stage by name in the deal's pipeline and strips emoji", async () => {
    const { api, updates } = fake();
    const p = await P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: "quote generated", x_date: "2027-04-01", expiry_date: null });
    expect(p.set).toEqual({ dealstage: "s2", x_date: "2027-04-01" });
    expect(p.lines).toEqual([
      { label: "Stage", from: "New Inquiry", to: "Quote Generated" },
      { label: "X-date", from: "2027-03-01", to: "2027-04-01" },
    ]);
    expect(updates).toHaveLength(0); // proposing never writes
  });

  it("refuses another producer's deal, unknown stages, bad dates and no-op changes", async () => {
    const { api } = fake();
    await expect(P.proposeDealUpdate(ctx(api), { deal_id: "20", stage: "Closed Lost", x_date: null, expiry_date: null })).rejects.toThrow(/isn't one of yours/);
    await expect(P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: "Bound", x_date: null, expiry_date: null })).rejects.toThrow(/Stages: New Inquiry, Quote Generated, Closed Lost/);
    await expect(P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: null, x_date: "2027-02-30", expiry_date: null })).rejects.toThrow(/real date/);
    await expect(P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: "New Inquiry", x_date: null, expiry_date: null })).rejects.toThrow(/Nothing would change/);
  });

  it("applies a confirmed change and logs a note on the record", async () => {
    const { api, updates, created } = fake();
    const p = await P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: "Closed Lost", x_date: null, expiry_date: null });
    const out = await P.applyProposal(p, "Pat Producer", api, now);
    expect(updates).toEqual([{ type: "deals", id: "10", properties: { dealstage: "s3" } }]);
    expect(created[0].type).toBe("notes");
    expect(created[0].properties.hs_note_body).toContain("Updated through Broker Buddy by Pat Producer");
    expect(created[0].properties.hs_note_body).toContain("Stage: New Inquiry to Closed Lost");
    expect(created[0].properties.hubspot_owner_id).toBe("111");
    expect(created[0].associations[0].to.id).toBe("10");
    expect(created[0].associations[0].types[0].associationTypeId).toBe(214);
    expect(out.noteLogged).toBe(true);
  });

  it("refuses to apply when the record changed since the proposal", async () => {
    const { api, updates, records } = fake();
    const p = await P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: "Closed Lost", x_date: null, expiry_date: null });
    records.deals[0].properties.dealstage = "s2";
    await expect(P.applyProposal(p, "Pat", api, now)).rejects.toThrow(/changed since/);
    expect(updates).toHaveLength(0);
  });

  it("a confirmed note is saved with HTML escaped", async () => {
    const { api, created, updates } = fake();
    const p = await P.proposeNote(ctx(api), { record_type: "contact", record_id: "1", text: "Spoke <b>today</b>.\nWants a quote." });
    await P.applyProposal(p, "Pat", api, now);
    expect(updates).toHaveLength(0);
    expect(created[0].properties.hs_note_body).toContain("Spoke &lt;b&gt;today&lt;/b&gt;.<br>Wants a quote.");
    expect(created[0].associations[0].types[0].associationTypeId).toBe(202);
  });

  it("refuses a lead status or note on another producer's contact, and unknown IDs", async () => {
    const { api } = fake();
    await expect(P.proposeLeadStatus(ctx(api), { contact_id: "2", lead_status: "New" })).rejects.toThrow(/isn't one of yours/);
    await expect(P.proposeNote(ctx(api), { record_type: "contact", record_id: "2", text: "hi" })).rejects.toThrow(/isn't one of yours/);
    await expect(P.proposeNote(ctx(api), { record_type: "deal", record_id: "404", text: "hi" })).rejects.toThrow(/isn't one of yours/);
  });

  it("refuses to apply when the record's owner changed after the proposal", async () => {
    const { api, updates, created, records } = fake();
    const p = await P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: "Closed Lost", x_date: null, expiry_date: null });
    records.deals[0].properties.hubspot_owner_id = "999";
    await expect(P.applyProposal(p, "Pat", api, now)).rejects.toThrow(/isn't one of yours/);
    expect(updates).toHaveLength(0);
    expect(created).toHaveLength(0);
  });

  it("undoes the update when the log note fails", async () => {
    const { api, updates, failNotes, records } = fake();
    const p = await P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: "Closed Lost", x_date: "2027-05-01", expiry_date: null });
    failNotes.on = true;
    await expect(P.applyProposal(p, "Pat", api, now)).rejects.toThrow(/undid the change/);
    expect(updates).toHaveLength(2);
    expect(updates[1].properties).toEqual({ dealstage: "s1", x_date: "2027-03-01" });
    expect(records.deals[0].properties.dealstage).toBe("s1");
  });

  it("undo writes a blank field back as empty, and restores a lead status", async () => {
    const { api, updates, failNotes, records } = fake();
    const d = await P.proposeDealUpdate(ctx(api), { deal_id: "10", stage: null, x_date: null, expiry_date: "2027-06-01" });
    const c = await P.proposeLeadStatus(ctx(api), { contact_id: "1", lead_status: "Attempted to Contact" });
    failNotes.on = true;
    await expect(P.applyProposal(d, "Pat", api, now)).rejects.toThrow(/undid the change/);
    expect(updates[1].properties).toEqual({ expiry_date: "" });
    await expect(P.applyProposal(c, "Pat", api, now)).rejects.toThrow(/undid the change/);
    expect(updates[3].properties).toEqual({ hs_lead_status: "NEW" });
    expect(records.contacts[0].properties.hs_lead_status).toBe("NEW");
  });

  it("says so plainly when both the log note and the undo fail", async () => {
    const { api, failNotes } = fake();
    const p = await P.proposeLeadStatus(ctx(api), { contact_id: "1", lead_status: "Attempted to Contact" });
    failNotes.on = true;
    let calls = 0;
    const real = api.update!;
    api.update = async (...a) => {
      if (++calls > 1) throw new Error("down");
      return real(...a);
    };
    await expect(P.applyProposal(p, "Pat", api, now)).rejects.toThrow(/undoing it failed/);
  });

  it("gives every proposal its own one-time ID and refuses a garbled body", async () => {
    const { api } = fake();
    const a = await P.proposeNote(ctx(api), { record_type: "contact", record_id: "1", text: "one" });
    const b = await P.proposeNote(ctx(api), { record_type: "contact", record_id: "1", text: "one" });
    expect(a.jti).toBeTruthy();
    expect(a.jti).not.toBe(b.jti);
    expect(() => P.verifyProposal("bm90IGpzb24.x", "pat@getcertain.ca", now.getTime())).toThrow(/not valid/);
  });
});

describe("chat returns proposals, never writes", () => {
  it("turns a propose tool call into a confirm card", async () => {
    const { api, updates, created } = fake();
    queue.push(
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "propose_lead_status", input: { contact_id: "1", lead_status: "Attempted to Contact" } }], usage: { input_tokens: 1, output_tokens: 1 } },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Ready to confirm below." }], usage: { input_tokens: 1, output_tokens: 1 } },
    );
    const res = await chat({ email: "pat@getcertain.ca", ownerId: "111", ownerName: "Pat", api, now }, [], "Mark Zz as attempted", false);
    expect(res.proposals).toHaveLength(1);
    expect(res.proposals[0].lines[0]).toEqual({ label: "Lead status", from: "New", to: "Attempted to Contact" });
    expect(res.proposals[0].token).toContain(".");
    expect(updates).toHaveLength(0);
    expect(created).toHaveLength(0);
  });

  it("holds the per-message cap even when calls run in parallel", async () => {
    const { api } = fake();
    const calls = Array.from({ length: 7 }, (_, i) => ({ type: "tool_use", id: "t" + i, name: "propose_note", input: { record_type: "contact", record_id: "1", text: "note " + i } }));
    queue.push(
      { stop_reason: "tool_use", content: calls, usage: { input_tokens: 1, output_tokens: 1 } },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Ready." }], usage: { input_tokens: 1, output_tokens: 1 } },
    );
    const res = await chat({ email: "pat@getcertain.ca", ownerId: "111", ownerName: "Pat", api, now }, [], "Add notes", false);
    expect(res.proposals).toHaveLength(5);
  });

  it("is read-only when an admin views as the producer: no propose tools, and a stray call is refused", async () => {
    const { api, updates, created } = fake();
    queue.push(
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "propose_lead_status", input: { contact_id: "1", lead_status: "Attempted to Contact" } }], usage: { input_tokens: 1, output_tokens: 1 } },
      { stop_reason: "end_turn", content: [{ type: "text", text: "I can't change that in this view." }], usage: { input_tokens: 1, output_tokens: 1 } },
    );
    const viewer = { email: "aaron@getcertain.ca", readOnly: true as const };
    const res = await chat({ email: "pat@getcertain.ca", ownerId: "111", ownerName: "Pat", api, now, viewer }, [], "Mark Zz as attempted", false);
    expect(sent[0].tools.some((t: any) => t.name.startsWith("propose_"))).toBe(false);
    expect(sent[0].tools.length).toBeGreaterThan(0);
    expect(JSON.stringify(sent[0].messages[0])).toContain("Admin aaron@getcertain.ca is viewing as this producer");
    const result = sent[1].messages.at(-1).content[0];
    expect(result.is_error).toBe(true);
    expect(res.proposals).toHaveLength(0);
    expect(updates).toHaveLength(0);
    expect(created).toHaveLength(0);
  });

  it("offers propose tools in the producer's own view", async () => {
    const { api } = fake();
    queue.push({ stop_reason: "end_turn", content: [{ type: "text", text: "Hi." }], usage: { input_tokens: 1, output_tokens: 1 } });
    await chat({ email: "pat@getcertain.ca", ownerId: "111", ownerName: "Pat", api, now }, [], "Hi", false);
    expect(sent[0].tools.some((t: any) => t.name.startsWith("propose_"))).toBe(true);
  });
});
