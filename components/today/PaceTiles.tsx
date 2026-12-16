import type { Metric } from "@/lib/book/scorecard";
import type { PaceTile } from "@/lib/today/pace";

const LABEL: Record<Metric, string> = { newBusiness: "New business", newPolicies: "New policies", leads: "New leads" };
const STATUS: Record<PaceTile["status"], string> = { ahead: "Ahead of today's line", on_pace: "On today's line", behind: "Behind today's line", no_target: "No target" };
const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const whole = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 0 });
const fmt = (m: Metric, v: number) => (m === "newBusiness" ? money.format(v) : whole.format(Math.round(v)));

export function PaceTiles({ tiles, month }: { tiles: PaceTile[]; month: string }) {
  return (
    <section className="pace" aria-labelledby="pace-h">
      <h2 id="pace-h" className="sr-only">{month} pace</h2>
      {tiles.map((t) => {
        const pct = t.pct == null ? null : Math.round(t.pct * 100);
        const line = Math.round(t.expectedPct * 100);
        return (
          <article key={t.metric} className="tile" data-status={t.status}>
            <p className="tile-label">{LABEL[t.metric]} <span className="tile-month">{month}</span></p>
            <p className="tile-num num">{fmt(t.metric, t.actual)}</p>
            {pct == null ? (
              <p className="tile-sub">No target loaded for this month.</p>
            ) : (
              <>
                <div
                  className="pace-meter"
                  role="img"
                  aria-label={`${pct}% of ${fmt(t.metric, t.target)}. Today's pace line is ${line}%.`}
                >
                  <span className="pace-fill" style={{ width: `${Math.min(100, pct)}%` }} />
                  <span className="pace-mark" style={{ left: `${Math.min(100, line)}%` }} />
                </div>
                <p className="tile-sub num">
                  <span className="tile-status">{STATUS[t.status]}</span>
                  {" "}{pct}% of {fmt(t.metric, t.target)}
                  {t.status === "behind" && <>. {fmt(t.metric, t.gap)} to catch today&apos;s line.</>}
                </p>
                {t.carry > 0 && <p className="tile-carry num">Includes {fmt(t.metric, t.carry)} carried from earlier months.</p>}
              </>
            )}
          </article>
        );
      })}
    </section>
  );
}
