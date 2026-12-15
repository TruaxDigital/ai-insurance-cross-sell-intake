import { describe, expect, it, vi } from "vitest";
import type { Scorecard, TodayList } from "@/lib/book/scorecard";

vi.mock("@/lib/book/service", () => ({ getScorecard: async () => null, getTodayList: async () => ({ dates: [], stale: [], untouched: [] }), resolveOwner: async () => ({ id: "111", name: "Pat" }) }));
vi.mock("@/lib/report/store", () => ({ dealsWithReports: async () => new Set(["55"]) }));

const N = await import("@/lib/buddy/nudges");
const P = await import("@/lib/buddy/proposals");

const now = new Date(Date.UTC(2027, 0, 10, 15));
const today: TodayList = {
  dates: [{ id: "1", name: "Acme - CGL", kind: "X-date", date: "2027-02-01", daysOut: 22, bucket: 30, amount: 12000 }],
  stale: [
    { id: "2", name: "Quiet Co", daysQuiet: 75, amount: 5000 },
    { id: "3", name: "Recent Co", daysQuiet: 35, amount: null },
    { id: "1", name: "Acme - CGL", daysQuiet: 40, amount: 12000 },
  ],
  untouched: [{ id: "9", name: "New Lead", createdAt: "2027-01-08T00:00:00Z", hoursWaiting: 30 }],
};
const sc = (pcts: Record<string, number>): Scorecard => ({
  year: 2027, month: "2027-01-01", hasTargets: true, gwpTargetYear: 0,
  periods: [{ label: "This month", lines: Object.entries(pcts).map(([metric, pct]) => ({ metric: metric as any, target: 10, targetWithCarry: 10, actual: pct * 10, pct })) }],
});

describe("rankNudges", () => {
  it("builds every kind with a stable id, short framework label and one entry per deal", () => {
    const out = N.rankNudges({
      today,
      tasks: [{ id: "t1", subject: "Call back Bob", due: "2027-01-05T14:00:00Z", priority: "HIGH" }],
      freshDeals: [{ id: "7", name: "Fresh Co", amount: null, createdAt: "2027-01-02" }],
      scorecard: null,
    }, now);
    const ids = out.map((n) => n.id);
    expect(ids).toContain("xdate:1");
    expect(ids).not.toContain("stale_deal:1"); // same deal, keep the higher score
    expect(ids).toEqual(expect.arrayContaining(["stale_deal:2", "stale_deal:3", "untouched_lead:9", "overdue_task:t1", "report_suggestion:7"]));
    const task = out.find((n) => n.kind === "overdue_task")!;
    expect(task.daysOut).toBe(-5);
    expect(task.dueDate).toBe("2027-01-05");
    expect(out.find((n) => n.id === "stale_deal:2")!.action).toMatchObject({ type: "ask_buddy", label: "Close it out or set a next step" });
    expect(out.find((n) => n.id === "stale_deal:3")!.framework).toBe("Blount: Law of Replacement");
    expect(out.find((n) => n.id === "xdate:1")!.premium).toBe(12000);
    for (const n of out) expect(n.framework.length).toBeLessThan(40);
  });

  it("puts the producer's weakest metric first", () => {
    const leadsBehind = N.rankNudges({ today, tasks: [], freshDeals: [], scorecard: sc({ newBusiness: 1.2, newPolicies: 1.1, leads: 0.3 }) }, now);
    expect(leadsBehind[0].kind).toBe("untouched_lead");
    const dealsBehind = N.rankNudges({ today, tasks: [], freshDeals: [], scorecard: sc({ newBusiness: 0.2, newPolicies: 0.9, leads: 1.5 }) }, now);
    expect(dealsBehind[0].kind).toBe("xdate");
    expect(N.bottleneck(sc({ newBusiness: 1.2, leads: 1.1 }))).toBeNull();
  });
});

describe("getNudges", () => {
  it("survives a failing source, drops deals with a report, and respects the limit", async () => {
    const bodies: Record<string, any> = {};
    const api: any = {
      async search(type: string, body: any) {
        bodies[type] = body;
        if (type === "tasks") throw new Error("no tasks scope");
        return { total: 2, results: [{ id: "55", properties: { dealname: "Has report" } }, { id: "56", properties: { dealname: "No report" } }] };
      },
    };
    const out = await N.getNudges("pat@getcertain.ca", { limit: 5 }, api, now);
    expect(out.map((n) => n.id)).toEqual(["report_suggestion:56"]);
    const f = (type: string) => Object.fromEntries(bodies[type].filterGroups[0].filters.map((x: any) => [x.propertyName, [x.operator, x.value]]));
    expect(f("tasks")).toEqual({ hubspot_owner_id: ["EQ", "111"], hs_task_status: ["NEQ", "COMPLETED"], hs_timestamp: ["LT", String(now.getTime())] });
    expect(f("deals")).toMatchObject({ hubspot_owner_id: ["EQ", "111"], pipeline: ["EQ", "862371082"], hs_is_closed: ["EQ", "false"], createdate: ["GTE", String(now.getTime() - 45 * 86_400_000)] });
    for (const n of out) if (n.action.type === "ask_buddy") expect(n.action.prompt).not.toContain(n.recordName);
  });
});

describe("recordInView", () => {
  it("returns the record only when it is the producer's", async () => {
    const api: any = {
      async get(_t: string, id: string) {
        return { id, properties: { dealname: "Mine", hubspot_owner_id: id === "1" ? "111" : "999" } };
      },
    };
    const ctx = { email: "pat@getcertain.ca", ownerId: "111", api, now };
    expect(await P.recordInView(ctx, "deals", "1")).toEqual({ objectType: "deals", recordId: "1", name: "Mine" });
    expect(await P.recordInView(ctx, "deals", "2")).toBeNull();
  });
});

vi.mock("@/lib/auth", () => ({ getStaffSession: async () => null }));
describe("GET /api/buddy/nudges", () => {
  it("needs a signed-in user", async () => {
    const { GET } = await import("@/app/api/buddy/nudges/route");
    expect((await GET(new Request("http://x/api/buddy/nudges?limit=99"))).status).toBe(401);
  });
});
