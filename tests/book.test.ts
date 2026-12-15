import { describe, expect, it } from "vitest";
import { buildScorecard, buildTodayList, bucketFor, parseTargetsCsv, type MonthTarget } from "@/lib/book/scorecard";

const T = (month: string, nb: number, pol = 0, leads = 0): MonthTarget => ({ month, gwp: 100, newBusiness: nb, newPolicies: pol, leads });

describe("scorecard", () => {
  const today = new Date(Date.UTC(2027, 2, 15)); // Mar 15, 2027

  it("compares the month to target and carries earlier shortfall", () => {
    const sc = buildScorecard(
      [T("2027-01-01", 100), T("2027-02-01", 100), T("2027-03-01", 100), T("2027-04-01", 100)],
      [
        { month: "2027-01-01", newBusiness: 60, newPolicies: 0, leads: 0 },
        { month: "2027-02-01", newBusiness: 100, newPolicies: 0, leads: 0 },
        { month: "2027-03-01", newBusiness: 50, newPolicies: 0, leads: 0 },
      ],
      today,
    );
    const month = sc.periods[0].lines.find((l) => l.metric === "newBusiness")!;
    expect(month.target).toBe(100);
    expect(month.targetWithCarry).toBe(140); // 40 short from January
    expect(month.actual).toBe(50);
    expect(month.pct).toBeCloseTo(50 / 140);
    const ytd = sc.periods[2].lines.find((l) => l.metric === "newBusiness")!;
    expect(ytd.target).toBe(300);
    expect(ytd.actual).toBe(210);
    expect(sc.gwpTargetYear).toBe(400);
    expect(sc.hasTargets).toBe(true);
  });

  it("does not shrink later targets when a month runs ahead", () => {
    const sc = buildScorecard(
      [T("2027-01-01", 100), T("2027-02-01", 100), T("2027-03-01", 100)],
      [{ month: "2027-01-01", newBusiness: 300, newPolicies: 0, leads: 0 }],
      today,
    );
    const month = sc.periods[0].lines[0];
    expect(month.targetWithCarry).toBe(100);
  });

  it("quarter carry starts from the quarter's first month", () => {
    const sc = buildScorecard(
      [T("2027-01-01", 100), T("2027-04-01", 100), T("2027-05-01", 100)],
      [],
      new Date(Date.UTC(2027, 4, 10)),
    );
    const q = sc.periods[1].lines[0];
    expect(sc.periods[1].label).toBe("Q2 to date");
    expect(q.target).toBe(200);
    expect(q.targetWithCarry).toBe(300); // Q1 shortfall of 100 rolls in
  });

  it("shows no percentage when there is no target", () => {
    const sc = buildScorecard([], [{ month: "2027-03-01", newBusiness: 10, newPolicies: 1, leads: 3 }], today);
    expect(sc.hasTargets).toBe(false);
    expect(sc.periods[0].lines.every((l) => l.pct === null)).toBe(true);
    expect(sc.periods[0].lines.find((l) => l.metric === "leads")!.actual).toBe(3);
  });

  it("ignores other years", () => {
    const sc = buildScorecard([T("2026-12-01", 999)], [{ month: "2026-12-01", newBusiness: 5, newPolicies: 0, leads: 0 }], today);
    expect(sc.periods[2].lines[0].target).toBe(0);
    expect(sc.periods[2].lines[0].actual).toBe(0);
  });
});

describe("today list", () => {
  const today = new Date(Date.UTC(2027, 0, 10, 15));

  it("buckets dates at 30, 60 and 90 days and drops the rest", () => {
    expect(bucketFor(0)).toBe(30);
    expect(bucketFor(31)).toBe(60);
    expect(bucketFor(90)).toBe(90);
    expect(bucketFor(91)).toBeNull();
    expect(bucketFor(-1)).toBeNull();
    const list = buildTodayList(
      [
        { id: "1", name: "A", xDate: "2027-02-20", expiryDate: "2027-01-12" },
        { id: "2", name: "B", xDate: "2027-06-01" },
      ],
      [],
      [],
      today,
      { staleDays: 30, leadWindowHours: 24 },
    );
    expect(list.dates.map((d) => [d.id, d.kind, d.daysOut, d.bucket])).toEqual([
      ["1", "Expiry", 2, 30],
      ["1", "X-date", 41, 60],
    ]);
  });

  it("lists never-touched deals first, then the longest quiet", () => {
    const list = buildTodayList(
      [],
      [
        { id: "a", name: "A", lastActivity: "2026-12-01T00:00:00Z" },
        { id: "b", name: "B", lastActivity: null },
        { id: "c", name: "C", lastActivity: "2026-11-01T00:00:00Z" },
        { id: "d", name: "D", lastActivity: "2027-01-09T00:00:00Z" },
      ],
      [],
      today,
      { staleDays: 30, leadWindowHours: 24 },
    );
    expect(list.stale.map((d) => d.id)).toEqual(["b", "c", "a"]);
  });

  it("flags leads past the response window only", () => {
    const list = buildTodayList(
      [],
      [],
      [
        { id: "x", name: "X", createdAt: "2027-01-10T10:00:00Z" },
        { id: "y", name: "Y", createdAt: "2027-01-08T10:00:00Z" },
      ],
      today,
      { staleDays: 30, leadWindowHours: 24 },
    );
    expect(list.untouched.map((l) => l.id)).toEqual(["y"]);
  });
});

describe("targets CSV", () => {
  it("parses rows, money formatting and quoted values", () => {
    const { rows, errors } = parseTargetsCsv(
      'owner_email,month,gwp,new_business,new_policies,leads\nPat@getcertain.ca,2027-01,"$10,000",5000,3,10\npat@getcertain.ca,2027-02,10000,,3,10\n',
    );
    expect(errors).toEqual([]);
    expect(rows[0]).toEqual({ ownerEmail: "pat@getcertain.ca", month: "2027-01-01", gwp: 10000, newBusiness: 5000, newPolicies: 3, leads: 10 });
    expect(rows[1].newBusiness).toBe(0);
  });

  it("reports every bad row and duplicates", () => {
    const { errors } = parseTargetsCsv(
      "owner_email,month,gwp,new_business,new_policies,leads\nnope,2027-01,1,1,1,1\na@b.ca,2027-13,1,1,1,1\na@b.ca,2027-01,-5,1,1,1\na@b.ca,2027-02,1,1,1,1\na@b.ca,2027-02,1,1,1,1",
    );
    expect(errors).toHaveLength(4);
    expect(errors[3]).toMatch(/appears twice/);
  });

  it("refuses a file without the header", () => {
    expect(parseTargetsCsv("a,b\n1,2").errors[0]).toMatch(/Missing column/);
  });
});

describe("month-only X-dates and Toronto time", () => {
  it("puts a renewal month on the list at the 1st of its next occurrence", () => {
    const today = new Date(Date.UTC(2027, 0, 10, 15));
    const list = buildTodayList(
      [
        { id: "m1", name: "Feb", renewalMonth: "February" },
        { id: "m0", name: "Jan", renewalMonth: "January" },
        { id: "m9", name: "Sep", renewalMonth: "September" },
        { id: "mx", name: "Has date", renewalMonth: "February", xDate: "2027-06-30" },
      ],
      [], [], today, { staleDays: 30, leadWindowHours: 24 },
    );
    expect(list.dates.map((d) => [d.id, d.kind, d.daysOut])).toEqual([
      ["m0", "X-date month", 0],
      ["m1", "X-date month", 22],
    ]);
  });

  it("counts a late-evening Toronto close in that month", async () => {
    const { monthKey } = await import("@/lib/book/scorecard");
    // Jan 31, 2027 at 9 PM Toronto is Feb 1 02:00 UTC.
    expect(monthKey(new Date(Date.UTC(2027, 1, 1, 2)))).toBe("2027-01-01");
    const { localMidnight } = await import("@/lib/book/time");
    expect(new Date(localMidnight(2027, 6, 1)).toISOString()).toBe("2027-07-01T04:00:00.000Z");
    expect(new Date(localMidnight(2027, 0, 1)).toISOString()).toBe("2027-01-01T05:00:00.000Z");
  });
});
