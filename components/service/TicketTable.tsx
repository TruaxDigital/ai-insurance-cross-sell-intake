import { Icon } from "@/components/Icon";

// The producer's tickets, open first. Read-only; each subject opens the ticket in HubSpot.

export interface TicketView {
  id: string;
  subject: string;
  stage: string;
  open: boolean;
  request: string;
  type: string;
  createdAt: string;
  updatedAt: string;
  href: string;
  ownerName: string;
}

const day = 24 * 60 * 60 * 1000;

function age(iso: string, now: number): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const d = Math.floor((now - t) / day);
  return d <= 0 ? "Today" : d === 1 ? "1 day" : `${d} days`;
}

const shortDate = (iso: string) =>
  Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" }) : "";

function Table({ rows, now, caption }: { rows: TicketView[]; now: number; caption: string }) {
  return (
    <div className="table-wrap">
      <table className="svc-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Status</th>
            <th scope="col">Ticket</th>
            <th scope="col">Request</th>
            <th scope="col">With</th>
            <th scope="col">Opened</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id}>
              <td><span className={`stage ${t.open ? (t.stage.startsWith("Waiting on client") ? "client" : "open") : "closed"}`}>{t.stage}</span></td>
              <td className="rec">
                <a href={t.href} target="_blank" rel="noopener noreferrer">{t.subject}<span className="sr-only"> (opens HubSpot in a new tab)</span></a>
              </td>
              <td className="detail">{t.type && t.type !== t.request ? `${t.request}: ${t.type}` : t.request}</td>
              <td className="detail">{t.ownerName || "Unassigned"}</td>
              <td className="detail num" title={shortDate(t.createdAt)}>{t.open ? age(t.createdAt, now) : shortDate(t.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TicketTable({ rows, total, now = Date.now() }: { rows: TicketView[]; total: number; now?: number }) {
  if (!rows.length) return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true"><Icon name="clipboard" size={20} /></span>
      <div>
        <p className="empty-title">No tickets yet.</p>
        <p className="help">Tickets you send here, or through the Producer Form, show up in this list.</p>
      </div>
    </div>
  );
  const open = rows.filter((r) => r.open);
  const closed = rows.filter((r) => !r.open);
  return (
    <div className="svc-lists">
      <h3>Open <span className="count num">{open.length}</span></h3>
      {open.length ? <Table rows={open} now={now} caption="Open tickets" /> : <p className="empty">Nothing open. The service team has closed everything you sent.</p>}
      {closed.length > 0 && (
        <details className="svc-closed">
          <summary>Closed <span className="count num">{closed.length}</span></summary>
          <Table rows={closed} now={now} caption="Closed tickets" />
        </details>
      )}
      {total > rows.length && <p className="help">Showing the latest {rows.length} of {total}. Older tickets are in HubSpot.</p>}
    </div>
  );
}
