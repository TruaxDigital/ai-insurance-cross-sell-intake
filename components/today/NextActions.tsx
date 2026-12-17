import Link from "next/link";
import type { Nudge, NudgeKind } from "@/lib/buddy/nudges";
import { Icon } from "@/components/Icon";

const KIND: Record<NudgeKind, { label: string; icon: string }> = {
  xdate: { label: "X-date", icon: "clock" },
  expiry: { label: "Expiry", icon: "clock" },
  untouched_lead: { label: "New lead", icon: "user" },
  stale_deal: { label: "Quiet deal", icon: "chart" },
  overdue_task: { label: "Overdue task", icon: "check" },
  report_suggestion: { label: "Report idea", icon: "doc" },
};

function when(n: Nudge) {
  if (n.daysOut == null) return null;
  if (n.daysOut < 0) return `${-n.daysOut}d overdue`;
  if (n.daysOut === 0) return "Today";
  return `In ${n.daysOut}d`;
}

/** Ask-Scout link. Carries the nudge prompt (record IDs only), plus ?as= in view-as. */
export const askHref = (prompt: string, as?: string | null) =>
  `/buddy?ask=${encodeURIComponent(prompt)}${as ? `&as=${encodeURIComponent(as)}` : ""}`;

export function NextActions({ nudges, as = null }: { nudges: Nudge[]; as?: string | null }) {
  return (
    <section className="card nba" aria-labelledby="nba-h">
      <div className="today-head">
        <h2 id="nba-h">Next best actions</h2>
        <span className="count num">{nudges.length}</span>
      </div>
      {!nudges.length ? (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true"><Icon name="check" size={20} /></span>
          <div>
            <p className="empty-title">{as ? "They're clear." : "You're clear."}</p>
            <p className="help">Nothing needs {as ? "them" : "you"} right now. New X-dates, quiet deals and fresh leads show up here.</p>
          </div>
        </div>
      ) : (
        <ol className="nba-list">
          {nudges.map((n) => {
            const k = KIND[n.kind];
            const due = when(n);
            const href = n.action.type === "ask_buddy" ? askHref(n.action.prompt, as) : n.action.href;
            return (
              <li key={n.id} className="nba-item" data-overdue={n.daysOut != null && n.daysOut < 0 ? "true" : undefined}>
                <span className="nba-icon" aria-hidden="true"><Icon name={k.icon} size={20} /></span>
                <div className="nba-body">
                  <p className="nba-top">
                    <span className="nba-kind">{k.label}</span>
                    {due && <span className="nba-due num">{due}</span>}
                  </p>
                  <a className="nba-name" href={n.link} target="_blank" rel="noopener noreferrer">
                    {n.recordName}<span className="sr-only"> (opens HubSpot in a new tab)</span>
                  </a>
                  <p className="nba-reason">{n.reason}</p>
                  <p className="nba-source">{n.framework}</p>
                </div>
                {/* Links that act (like building a report) act as the signed-in person, so they hide in view-as. */}
                {(n.action.type === "ask_buddy" || !as) && (/^https?:/.test(href) ? (
                  // HubSpot opens beside the portal, so the installed app keeps its place.
                  <a className="btn btn-secondary btn-small nba-go" href={href} target="_blank" rel="noopener noreferrer">
                    {n.action.label}<span className="sr-only"> (opens HubSpot in a new tab)</span>
                  </a>
                ) : (
                  <Link className="btn btn-secondary btn-small nba-go" href={href}>{n.action.label}</Link>
                ))}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
