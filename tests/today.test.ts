import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Scorecard } from "@/lib/book/scorecard";
import type { Nudge } from "@/lib/buddy/nudges";

const create = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create }; } }));

const { monthElapsed, paceTiles, weakestTile } = await import("@/lib/today/pace");
const B = await import("@/lib/today/brief");

// Dec 15 2026, 10am Toronto: half of a 31-day month is 15.5 days.
const now = new Date(Date.UTC(2026, 11, 15, 15));
const sc = (lines: [string, number, number][], hasTargets = true): Scorecard => ({
  year: 2026, month: "2026-12-01", hasTargets, gwpTargetYear: 0,
  periods: [{ label: "December", lines: lines.map(([metric, actual, target]) => ({ metric: metric as any, target, targetWithCarry: target, actual, pct: target ? actual / target : null })) }],
});
const nudge = (id: string, name: string): Nudge => ({
  id: `xdate:${id}`, kind: "xdate", objectType: "deals", recordId: id, recordName: name, reason: "X-date in 20 days.",
  framework: "Blount", dueDate: "2027-01-04", daysOut: 20, premium: null, link: "https://app.hubspot.com/x", action: { type: "ask_buddy", label: "Prep", prompt: "deal 1" }, score: 1,
});

describe("pace", () => {
  it("uses Toronto days for the share of the month", () => {
    expect(monthElapsed(now)).toBeCloseTo(15 / 31);
    // 2am UTC on Dec 16 is still Dec 15 in Toronto.
    expect(monthElapsed(new Date(Date.UTC(2026, 11, 16, 2)))).toBeCloseTo(15 / 31);
  });

  it("marks behind, on pace and ahead against the straight line", () => {
    const tiles = paceTiles(sc([["newBusiness", 10000, 48000], ["newPolicies", 3, 6], ["leads", 14, 20]]), now);
    expect(tiles.map((t) => t.status)).toEqual(["behind", "on_pace", "ahead"]);
    const nb = tiles[0];
    expect(nb.expectedNow).toBeCloseTo(48000 * 15 / 31);
    expect(nb.gap).toBeCloseTo(48000 * 15 / 31 - 10000);
    expect(weakestTile(tiles)?.metric).toBe("newBusiness");
  });

  it("reports the carried part of the month target", () => {
    const card = sc([["leads", 5, 20]]);
    card.periods[0].lines[0].target = 15;
    expect(paceTiles(card, now)[0].carry).toBe(5);
  });

  it("shows no target when targets are missing", () => {
    const tiles = paceTiles(sc([["leads", 5, 0]], false), now);
    expect(tiles[0].status).toBe("no_target");
    expect(weakestTile(tiles)).toBeNull();
    expect(paceTiles(null, now)).toEqual([]);
  });
});

describe("morning brief", () => {
  beforeEach(() => {
    B.clearBriefCache();
    create.mockReset();
    delete process.env.ANTHROPIC_API_KEY;
  });

  it("writes a rules brief that names the weak metric and the first action", () => {
    const tiles = paceTiles(sc([["newBusiness", 10000, 48000]]), now);
    const text = B.rulesBrief({ firstName: "Pat", tiles, nudges: [nudge("1", "Acme - CGL"), nudge("2", "Beta")] });
    expect(text).toContain("New business is behind: $10,000 of $48,000");
    expect(text).toContain("Start with Acme - CGL.");
    expect(text).toContain("1 more action is lined up below.");
    expect(text).not.toMatch(/[—–]/);
  });

  it("rejects model text that breaks a copy rule", () => {
    expect(B.cleanBrief("Let's dive into your book.")).toBeNull();
    expect(B.cleanBrief("Great day!")).toBeNull();
    expect(B.cleanBrief("Call Acme today \u{1F4DE}")).toBeNull();
    expect(B.cleanBrief("A diverse book.")).toBe("A diverse book.");
    expect(B.cleanBrief("**You** are behind — call Acme.")).toBe("You are behind, call Acme.");
  });

  it("uses rules without an API key and caches per producer and day", async () => {
    const input = { firstName: "Pat", tiles: [], nudges: [nudge("1", "Acme")] };
    const a = await B.getBrief("pat@getcertain.ca", input, now);
    expect(a.source).toBe("rules");
    expect(create).not.toHaveBeenCalled();
  });

  it("calls Haiku once and reuses the brief until the actions change", async () => {
    process.env.ANTHROPIC_API_KEY = "test";
    create.mockResolvedValue({ content: [{ type: "text", text: "You are on pace. Start with Acme, the X-date is close." }] });
    const input = { firstName: "Pat", tiles: [], nudges: [nudge("1", "Acme")] };
    const a = await B.getBrief("pat@getcertain.ca", input, now);
    const b = await B.getBrief("PAT@getcertain.ca", input, now);
    expect(a).toEqual({ text: "You are on pace. Start with Acme, the X-date is close.", source: "ai" });
    expect(b).toEqual(a);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].model).toBe("claude-haiku-5-5");
    await B.getBrief("pat@getcertain.ca", { ...input, nudges: [nudge("2", "Beta")] }, now);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("falls back to rules when the model fails", async () => {
    process.env.ANTHROPIC_API_KEY = "test";
    create.mockRejectedValue(new Error("down"));
    const r = await B.getBrief("pat@getcertain.ca", { firstName: null, tiles: [], nudges: [] , }, now);
    expect(r.source).toBe("rules");
  });
});
