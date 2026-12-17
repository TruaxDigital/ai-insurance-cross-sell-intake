import Link from "next/link";
import type { DateItem } from "@/lib/book/scorecard";
import { recordUrl } from "@/lib/hubspot";

const shortDate = (iso: string) =>
  new Date(iso + (iso.length === 10 ? "T12:00:00Z" : "")).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });

const RUNGS: { bucket: 30 | 60 | 90; label: string }[] = [
  { bucket: 30, label: "Next 30 days" },
  { bucket: 60, label: "31 to 60 days" },
  { bucket: 90, label: "61 to 90 days" },
];

export function XdateLadder({ dates }: { dates: DateItem[] }) {
  return (
    <section className="card ladder" aria-labelledby="ladder-h">
      <div className="today-head">
        <h2 id="ladder-h">X-date ladder</h2>
        <Link className="btn-quiet" href="/book">My book</Link>
      </div>
      <p className="help">Open deals with an X-date or expiry in the next 90 days, by how soon.</p>
      {RUNGS.map((r) => {
        const items = dates.filter((d) => d.bucket === r.bucket);
        return (
          <div key={r.bucket} className="rung" data-bucket={r.bucket}>
            <h3><span>{r.label}</span> <span className="count num">{items.length}</span></h3>
            {items.length ? (
              <ul>
                {items.slice(0, 4).map((d) => (
                  <li key={`${d.id}:${d.kind}`}>
                    <a href={recordUrl("0-3", d.id)} target="_blank" rel="noopener noreferrer">{d.name}<span className="sr-only"> (opens HubSpot in a new tab)</span></a>
                    <span className="rung-date num">{d.kind === "X-date month" ? d.renewalMonth : `${d.kind} ${shortDate(d.date)}`}</span>
                  </li>
                ))}
                {items.length > 4 && <li className="rung-more"><Link href="/book">{items.length - 4} more in My book</Link></li>}
              </ul>
            ) : (
              <p className="rung-empty">None.</p>
            )}
          </div>
        );
      })}
    </section>
  );
}
