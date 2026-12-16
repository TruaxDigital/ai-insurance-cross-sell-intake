import type { Metric, Scorecard } from "../book/scorecard";
import { localParts } from "../book/time";

// Month pace for the Today page. Pure, so it can be tested without HubSpot.
// "Expected today" is a straight line through the month: by the 15th of a
// 30-day month you should be at half the target.

export interface PaceTile {
  metric: Metric;
  actual: number;
  /** Month target including shortfall carried from earlier months. */
  target: number;
  /** The part of target carried from earlier months. */
  carry: number;
  /** actual / target, or null without a target. */
  pct: number | null;
  /** Share of the month gone, 0 to 1 (Toronto days). */
  expectedPct: number;
  /** How much should be in by today on a straight line. */
  expectedNow: number;
  status: "ahead" | "on_pace" | "behind" | "no_target";
  /** How far behind today's pace, 0 when on or ahead. */
  gap: number;
}

/** Share of the Toronto month that has passed, counting today as done. */
export function monthElapsed(now: Date): number {
  const { y, m, d } = localParts(now.getTime());
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return d / days;
}

/** Within 5 points of the line counts as on pace. */
const TOLERANCE = 0.05;

export function paceTiles(sc: Scorecard | null, now = new Date()): PaceTile[] {
  const month = sc?.periods[0];
  if (!month) return [];
  const share = monthElapsed(now);
  return month.lines.map((l) => {
    const target = l.targetWithCarry;
    if (!sc!.hasTargets || target <= 0 || l.pct == null) {
      return { metric: l.metric, actual: l.actual, target, carry: 0, pct: null, expectedPct: share, expectedNow: 0, status: "no_target" as const, gap: 0 };
    }
    const expectedNow = target * share;
    const pct = l.actual / target;
    const status = pct >= share + TOLERANCE ? "ahead" : pct >= share - TOLERANCE ? "on_pace" : "behind";
    return { metric: l.metric, actual: l.actual, target, carry: Math.max(0, target - l.target), pct, expectedPct: share, expectedNow, status, gap: Math.max(0, expectedNow - l.actual) };
  });
}

/** The tile furthest behind its pace line, or null when nothing is behind. */
export function weakestTile(tiles: PaceTile[]): PaceTile | null {
  const behind = tiles.filter((t) => t.status === "behind" && t.pct != null);
  if (!behind.length) return null;
  return behind.sort((a, b) => (a.pct! - a.expectedPct) - (b.pct! - b.expectedPct))[0];
}
