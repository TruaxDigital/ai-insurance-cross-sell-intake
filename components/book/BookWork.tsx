"use client";

import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { askBuddy } from "../buddy/BuddyDock";
import { Icon } from "../Icon";

// My book work queue: three tabs over one table each. Names render here, but
// the /buddy fallback link carries only record IDs, never names (they would
// land in URLs, history and logs).

export interface WorkRow {
  id: string;
  objectType: "deals" | "contacts";
  name: string;
  href: string;
  /** Short badge, e.g. "14d", "Never". */
  badge: string;
  tone: "hot" | "warm" | "calm";
  /** Secondary column text. */
  detail: string;
  amount: number | null;
  prompt: string;
}

export interface WorkTab {
  key: string;
  label: string;
  help: string;
  empty: string;
  badgeHead: string;
  detailHead: string;
  rows: WorkRow[];
}

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

function ask(row: WorkRow, as: string | null) {
  const sent = askBuddy({ context: { objectType: row.objectType, recordId: row.id, label: row.name }, prompt: row.prompt });
  if (!sent) window.location.assign(`/buddy?ask=${encodeURIComponent(row.prompt)}${as ? `&as=${encodeURIComponent(as)}` : ""}`);
}

export function BookWork({ tabs, allowBuddy, allowTicket = false, as = null }: { tabs: WorkTab[]; allowBuddy: boolean; allowTicket?: boolean; as?: string | null }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKey(e: KeyboardEvent) {
    const last = tabs.length - 1;
    const next = e.key === "ArrowRight" ? (active === last ? 0 : active + 1) : e.key === "ArrowLeft" ? (active === 0 ? last : active - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (next == null) return;
    e.preventDefault();
    setActive(next);
    refs.current[next]?.focus();
  }

  return (
    <div className="work">
      <div className="tabs" role="tablist" aria-label="Work queue" onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={i === active}
            aria-controls={`panel-${t.key}`}
            tabIndex={i === active ? 0 : -1}
            className="tab"
            onClick={() => setActive(i)}
          >
            {t.label} <span className="count num">{t.rows.length}</span>
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.key} role="tabpanel" id={`panel-${t.key}`} aria-labelledby={`tab-${t.key}`} hidden={i !== active} tabIndex={0} className="tabpanel">
          <p className="help">{t.help}</p>
          {t.rows.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon" aria-hidden="true"><Icon name="check" size={20} /></span>
              <p className="empty-title">{t.empty}</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="work-table">
                <thead>
                  <tr>
                    <th scope="col">{t.badgeHead}</th>
                    <th scope="col">Record</th>
                    <th scope="col">{t.detailHead}</th>
                    <th scope="col" className="num">Premium</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r) => (
                    <tr key={r.id + r.detail}>
                      <td><span className={`pill ${r.tone}`}>{r.badge}</span></td>
                      <td className="rec">
                        <a href={r.href} target="_blank" rel="noopener noreferrer">{r.name}<span className="sr-only"> (opens HubSpot in a new tab)</span></a>
                      </td>
                      <td className="detail">{r.detail}</td>
                      <td className="num">{r.amount == null ? "" : money.format(r.amount)}</td>
                      <td className="acts">
                        {allowTicket && (
                          <Link className="row-btn" href={`/service?${r.objectType === "deals" ? "deal" : "contact"}=${encodeURIComponent(r.id)}`} aria-label={`Open a service ticket for ${r.name}`}>Ticket</Link>
                        )}
                        {allowBuddy && (
                          <button type="button" className="row-btn" onClick={() => ask(r, as)} aria-label={`Ask Scout about ${r.name}`}>Ask Scout</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
