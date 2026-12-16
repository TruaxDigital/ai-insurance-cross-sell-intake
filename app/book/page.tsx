import { redirect } from "next/navigation";
import { getStaffSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { BrokerBuddy } from "@/components/BrokerBuddy";
import { RefreshButton } from "@/components/book/RefreshButton";
import { isBookAdmin, leadWindowHours, staleDays } from "@/lib/book/config";
import { getBook } from "@/lib/book/service";
import { targetOwners } from "@/lib/book/store";
import type { Metric, MetricLine } from "@/lib/book/scorecard";
import { describeError, recordUrl } from "@/lib/hubspot";
import { BookWork, type WorkRow, type WorkTab } from "@/components/book/BookWork";
import { BuddyDock } from "@/components/buddy/BuddyDock";
import { PaceTiles } from "@/components/today/PaceTiles";
import { paceTiles } from "@/lib/today/pace";
import type { TodayList } from "@/lib/book/scorecard";
import "../today.css";
import "../buddy/buddy.css";
import "./book.css";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "My book | Ai Insurance Organization", robots: { index: false, follow: false } };

const LABEL: Record<Metric, string> = {
  newBusiness: "New business",
  newPolicies: "New policies",
  leads: "New leads",
};
const HINT: Record<Metric, string> = {
  newBusiness: "Closed-won deal amounts",
  newPolicies: "Closed-won deals",
  leads: "Contacts you own, by create date",
};

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const count = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 0 });
const fmt = (k: Metric, v: number) => (k === "newBusiness" ? money.format(v) : count.format(v));
const shortDate = (iso: string) =>
  new Date(iso + (iso.length === 10 ? "T12:00:00Z" : "")).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });

function Bar({ l }: { l: MetricLine }) {
  const pct = l.pct == null ? null : Math.round(l.pct * 100);
  const tone = pct == null ? "none" : pct >= 100 ? "on" : pct >= 70 ? "near" : "behind";
  return (
    <div className="metric" data-tone={tone}>
      <div className="metric-head">
        <span className="metric-name">{LABEL[l.metric]}</span>
        <span className="metric-pct num">{pct == null ? "No target" : `${pct}%`}</span>
      </div>
      <div className="meter" role="img" aria-label={pct == null ? `${LABEL[l.metric]}: no target` : `${LABEL[l.metric]}: ${pct}% of target`}>
        <span style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
      </div>
      <p className="metric-nums num">
        {fmt(l.metric, l.actual)} of {fmt(l.metric, l.targetWithCarry)}
        {l.targetWithCarry > l.target && <span className="carry"> (includes {fmt(l.metric, l.targetWithCarry - l.target)} carried from earlier months)</span>}
      </p>
    </div>
  );
}

function workTabs(t: TodayList): WorkTab[] {
  const dates: WorkRow[] = t.dates.slice(0, 40).map((d) => ({
    id: d.id, objectType: "deals", name: d.name, href: recordUrl("0-3", d.id),
    badge: d.daysOut === 0 ? "Today" : `${d.daysOut}d`, tone: d.bucket === 30 ? "hot" : d.bucket === 60 ? "warm" : "calm",
    detail: d.kind === "X-date month" ? `X-date ${d.renewalMonth}` : `${d.kind} ${shortDate(d.date)}`,
    amount: d.amount ?? null,
    prompt: `Help me prepare for the renewal on deal ${d.id}. Give me a short pre-call plan.`,
  }));
  const stale: WorkRow[] = t.stale.slice(0, 40).map((d) => ({
    id: d.id, objectType: "deals", name: d.name, href: recordUrl("0-3", d.id),
    badge: d.daysQuiet == null ? "Never" : `${d.daysQuiet}d`, tone: "calm",
    detail: d.daysQuiet == null ? "No activity logged" : `Last activity ${d.daysQuiet} days ago`,
    amount: d.amount ?? null,
    prompt: `Deal ${d.id} has gone quiet. Should I mark it Closed Lost or log a next step? Propose the change.`,
  }));
  const leads: WorkRow[] = t.untouched.slice(0, 40).map((l) => ({
    id: l.id, objectType: "contacts", name: l.name, href: recordUrl("0-1", l.id),
    badge: l.hoursWaiting >= 48 ? `${Math.floor(l.hoursWaiting / 24)}d` : `${l.hoursWaiting}h`, tone: "hot",
    detail: l.leadStatus ? `Lead status ${l.leadStatus}` : "No lead status",
    amount: null,
    prompt: `Help me make first contact with contact ${l.id}. Give me a short opening line and what to ask.`,
  }));
  return [
    { key: "dates", label: "X-dates and expiries", badgeHead: "Due in", detailHead: "Date", rows: dates, empty: "Nothing in the next 90 days.",
      help: "Open deals with an X-date or policy expiry in the next 90 days, or a renewal month in the next three." },
    { key: "quiet", label: "Quiet deals", badgeHead: "Quiet for", detailHead: "Activity", rows: stale, empty: "Every open deal has recent activity.",
      help: `Open deals with no logged activity in ${staleDays()} days.` },
    { key: "leads", label: "Untouched leads", badgeHead: "Waiting", detailHead: "Status", rows: leads, empty: "No leads waiting.",
      help: `Leads from the last 14 days with lead status New, Open or blank, and no call, email or meeting after ${leadWindowHours()} hours.` },
  ];
}

export default async function BookPage({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  const me = session.user!.email!.toLowerCase();
  const admin = isBookAdmin(me);
  const { as } = await searchParams;
  const who = admin && as ? as.toLowerCase() : me;

  let error: string | null = null;
  let book: Awaited<ReturnType<typeof getBook>> | null = null;
  try {
    book = await getBook(who);
  } catch (e) {
    error = describeError(e);
  }
  const owners = admin ? await targetOwners().catch(() => []) : [];
  const viewingOther = who !== me;
  const first = book?.ownerName?.split(" ")[0];
  // Buddy only sees the signed-in producer's records, so no dock on someone else's book.
  const showDock = !!book?.inHubSpot && !viewingOther;

  return (
    <>
      <TopBar email={me} current="book" />
      <div className="hero">
        <div className="hero-inner book-hero">
          <div>
            <h1>{viewingOther ? `${book?.ownerName ?? who}'s book` : <>Your plan, <em>today</em>.</>}</h1>
            <p>Numbers logged in HubSpot against your {book?.scorecard?.year ?? ""} targets. Wins that never reach HubSpot don&apos;t count here, so log them.</p>
          </div>
          {!viewingOther && <a className="btn btn-on-dark btn-small" href="/buddy">Ask Broker Buddy</a>}
        </div>
      </div>
      <div className="book-wrap" data-dock={showDock || undefined}>
      <main className="book">
        {admin && (
          <form className="card admin-bar" method="get">
            <label htmlFor="as" className="legend">View a producer</label>
            <select id="as" name="as" className="input" defaultValue={viewingOther ? who : ""}>
              <option value="">My own book</option>
              {owners.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <button className="btn btn-secondary btn-small" type="submit">Show</button>
            <a className="btn-quiet" href="/book/targets">Manage targets</a>
          </form>
        )}

        {error && <p className="banner bad" role="alert">Couldn&apos;t load the book. {error}</p>}

        {book && !book.inHubSpot && (
          <div className="buddy-note card">
            <BrokerBuddy size={48} />
            <p>{who} isn&apos;t a HubSpot owner, so there&apos;s no book to show. My book covers HubSpot owners only.</p>
          </div>
        )}

        {book?.inHubSpot && book.scorecard?.hasTargets && <PaceTiles tiles={paceTiles(book.scorecard)} month={book.scorecard.periods[0]?.label ?? ""} />}

        {book?.inHubSpot && book.scorecard && (
          <section className="card" aria-labelledby="sc">
            <div className="row-head">
              <h2 id="sc">Plan scorecard</h2>
              <RefreshButton as={viewingOther ? who : undefined} />
            </div>
            {!book.scorecard.hasTargets ? (
              <div className="buddy-note">
                <BrokerBuddy size={40} />
                <p>No {book.scorecard.year} targets loaded yet{first ? ` for ${first}` : ""}. Roberta loads them. Actuals still show below.</p>
              </div>
            ) : (
              <p className="help">
                {book.scorecard.year} GWP target: <b className="num">{money.format(book.scorecard.gwpTargetYear)}</b>. This page shows the GWP target only. It doesn&apos;t measure GWP.
              </p>
            )}
            <div className="periods">
              {(book.scorecard.hasTargets ? book.scorecard.periods.slice(1) : book.scorecard.periods).map((p) => (
                <div key={p.label} className="period">
                  <h3>{p.label}</h3>
                  {p.lines.map((l) => <Bar key={l.metric} l={l} />)}
                </div>
              ))}
            </div>
            <p className="help">
              {(["newBusiness", "newPolicies", "leads"] as Metric[]).map((k) => `${LABEL[k]}: ${HINT[k]}.`).join(" ")} Shortfall from earlier months rolls into the current month and quarter.
              {book.refreshedAt && <> Scorecard updated {new Date(book.refreshedAt).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })}.</>}
            </p>
          </section>
        )}

        {book?.inHubSpot && book.today && (
          <section className="card" aria-labelledby="td">
            <h2 id="td">Work queue</h2>
            <BookWork tabs={workTabs(book.today)} allowBuddy={!viewingOther} />
          </section>
        )}
      </main>
      {showDock && <BuddyDock firstName={first ?? null} />}
      </div>
    </>
  );
}
