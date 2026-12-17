import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CrmRecord, HubSpotApi } from "@/lib/hubspot";

// Scripted Anthropic client: each create() returns the next queued response.
const queue: any[] = [];
const calls: any[] = [];
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { create: async (req: any) => { calls.push(structuredClone(req)); return queue.shift(); } } };
  },
}));
vi.mock("@/lib/book/service", () => ({
  getScorecard: async () => ({ scorecard: { year: 2027 }, refreshedAt: "2027-01-01T00:00:00Z" }),
  getTodayList: async () => ({ dates: [], stale: [], untouched: [] }),
}));

const { chat, trimHistory, tidy } = await import("@/lib/buddy/chat");
const { runReadTool, plainNote, READ_TOOLS } = await import("@/lib/buddy/tools");

/** Fake HubSpot that applies EQ filters on properties, so owner scoping is tested for real. */
function fakeApi(records: Record<string, CrmRecord[]>) {
  const searches: { type: string; body: any }[] = [];
  const api: HubSpotApi = {
    async search(type, body: any) {
      searches.push({ type, body });
      const rows = (records[type] ?? []).filter((r) =>
        body.filterGroups.some((g: any) =>
          g.filters.every((f: any) => {
            if (f.propertyName === "associations.contact") return r.properties._contact === f.value;
            if (f.operator === "EQ") return (f.propertyName === "hs_object_id" ? r.id : r.properties[f.propertyName]) === f.value;
            return true;
          }),
        ),
      );
      return { total: rows.length, results: rows };
    },
    async create() { throw new Error("Scout must never write"); },
    async listOwners() { return []; },
    async getPropertyOptions() { return []; },
  };
  return { api, searches };
}

const ctx = (api: HubSpotApi) => ({ email: "pat@getcertain.ca", ownerId: "111", ownerName: "Pat Producer", api, now: new Date(Date.UTC(2027, 0, 10, 15)) });

const text = (t: string) => ({ stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 10, output_tokens: 5 } });
const toolUse = (name: string, input: object, id = "tu1") => ({
  stop_reason: "tool_use",
  content: [{ type: "tool_use", id, name, input }],
  usage: { input_tokens: 10, output_tokens: 5 },
});

beforeEach(() => {
  queue.length = 0;
  calls.length = 0;
  process.env.ANTHROPIC_API_KEY = "test";
});

describe("Scout tools stay inside the producer's own book", () => {
  const data = {
    contacts: [
      { id: "1", properties: { firstname: "Mine", hubspot_owner_id: "111", email: "a@x.ca" } },
      { id: "2", properties: { firstname: "Theirs", hubspot_owner_id: "999", email: "b@x.ca" } },
    ],
    deals: [
      { id: "10", properties: { dealname: "My deal", hubspot_owner_id: "111", hs_is_closed: "false", _contact: "1" } },
      { id: "20", properties: { dealname: "Their deal", hubspot_owner_id: "999", hs_is_closed: "false", _contact: "1" } },
    ],
    notes: [{ id: "n1", properties: { hs_note_body: "<p>Called. <b>Wants</b> a quote&nbsp;soon.</p>", hs_timestamp: "2027-01-05T00:00:00Z", _contact: "1" } }],
  } as unknown as Record<string, CrmRecord[]>;

  it("every search carries the producer's owner filter", async () => {
    const { api, searches } = fakeApi(data);
    await runReadTool("search_my_deals", { text: null, open_only: true }, ctx(api));
    await runReadTool("get_my_xdates", { days_ahead: 60 }, ctx(api));
    await runReadTool("find_my_contacts", { text: "Mine" }, ctx(api));
    for (const s of searches) {
      for (const g of s.body.filterGroups) expect(g.filters).toContainEqual({ propertyName: "hubspot_owner_id", operator: "EQ", value: "111" });
    }
  });

  it("refuses another producer's contact", async () => {
    const { api, searches } = fakeApi(data);
    const out: any = await runReadTool("get_contact_history", { contact_id: "2" }, ctx(api));
    expect(out.error).toMatch(/isn't one of yours/);
    expect(searches.map((s) => s.type)).toEqual(["contacts"]); // notes and deals never read
  });

  it("returns own contact with only own deals and clean notes", async () => {
    const { api } = fakeApi(data);
    const out: any = await runReadTool("get_contact_history", { contact_id: "1" }, ctx(api));
    expect(out.contact.name).toBe("Mine");
    expect(out.deals.map((d: any) => d.id)).toEqual(["10"]);
    expect(out.recent_notes[0].text).toBe("Called. Wants a quote soon.");
    expect(out.contact.link).toContain("/record/0-1/1");
  });

  it("tool schemas are strict and read-only by name", () => {
    for (const t of READ_TOOLS) {
      expect(t.strict).toBe(true);
      expect(t.name).toMatch(/^(get|search|find)_/);
    }
  });
});

describe("Scout chat loop", () => {
  it("uses Haiku by default, runs a lookup, then answers", async () => {
    const { api } = fakeApi({ deals: [] });
    queue.push(toolUse("get_my_scorecard", {}), text("You are at 50% — keep going..."));
    const res = await chat(ctx(api), [], "How am I doing?", false);
    expect(res.reply).toBe("You are at 50%, keep going.");
    expect(res.toolsUsed).toEqual(["get_my_scorecard"]);
    expect(calls[0].model).toBe("claude-haiku-5-5");
    expect(calls[0].fallbacks).toBeUndefined();
    expect(calls[1].messages.at(-1).content[0].type).toBe("tool_result");
    expect(calls[0].messages.at(-1).content[0].text).toContain("pat@getcertain.ca");
    expect(res.usage).toEqual({ input: 20, output: 10 });
  });

  it("uses Sonnet with fallback for deep analysis", async () => {
    const { api } = fakeApi({});
    queue.push(text("Deep answer"));
    await chat(ctx(api), [], "Analyse my year", true);
    expect(calls[0].model).toBe("claude-sonnet-5-5");
    expect(calls[0].fallbacks).toBe("default");
  });

  it("handles a refusal without throwing", async () => {
    const { api } = fakeApi({});
    queue.push({ stop_reason: "refusal", content: [], usage: { input_tokens: 1, output_tokens: 0 } });
    const res = await chat(ctx(api), [], "something", false);
    expect(res.reply).toMatch(/can't help/);
  });

  it("stops calling tools after the round limit", async () => {
    const { api } = fakeApi({});
    for (let i = 0; i < 6; i++) queue.push(toolUse("get_my_today_list", {}, `t${i}`));
    queue.push(text("Here is what I found."));
    const res = await chat(ctx(api), [], "loop", false);
    expect(res.reply).toBe("Here is what I found.");
    expect(calls.at(-1).tool_choice).toEqual({ type: "none" });
  });

  it("returns a tool failure to the model instead of crashing", async () => {
    const api = { ...fakeApi({}).api, search: async () => { throw new Error("boom"); } } as HubSpotApi;
    queue.push(toolUse("search_my_deals", { text: "x", open_only: false }), text("HubSpot didn't answer."));
    const res = await chat(ctx(api), [], "deals?", false);
    expect(calls[1].messages.at(-1).content[0].is_error).toBe(true);
    expect(res.reply).toBe("HubSpot didn't answer.");
  });
});

describe("helpers", () => {
  it("trims history to recent turns starting with the user", () => {
    const h = Array.from({ length: 30 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", text: `m${i}` }));
    const t = trimHistory([{ role: "assistant", text: "orphan" }, ...h]);
    expect(t.length).toBeLessThanOrEqual(20);
    expect(t[0].role).toBe("user");
    expect(trimHistory([{ role: "user", text: "a" }, { role: "user", text: "b" }])).toEqual([{ role: "user", text: "a\n\nb" }]);
  });

  it("tidy strips banned punctuation", () => {
    expect(tidy("One – two…")).toBe("One, two.");
  });

  it("plainNote cuts long notes", () => {
    expect(plainNote("x".repeat(700)).endsWith("[cut]")).toBe(true);
  });
});
