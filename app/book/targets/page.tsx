import { redirect } from "next/navigation";
import { getStaffSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { TargetsUpload } from "@/components/book/TargetsUpload";
import { isBookAdmin } from "@/lib/book/config";
import { listAllTargets } from "@/lib/book/store";
import { TARGET_CSV_HEADER } from "@/lib/book/scorecard";
import { localParts } from "@/lib/book/time";
import "../book.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Targets | Ai Insurance Organization", robots: { index: false, follow: false } };

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const n = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 0 });

export default async function TargetsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  const me = session.user!.email!.toLowerCase();
  if (!isBookAdmin(me)) redirect("/book");
  const { year: y } = await searchParams;
  const thisYear = localParts(Date.now()).y;
  const year = Number(y) || thisYear;
  const rows = await listAllTargets(year);
  const byOwner = new Map<string, { gwp: number; nb: number; pol: number; leads: number; months: number }>();
  for (const r of rows) {
    const t = byOwner.get(r.ownerEmail) ?? { gwp: 0, nb: 0, pol: 0, leads: 0, months: 0 };
    t.gwp += r.gwp; t.nb += r.newBusiness; t.pol += r.newPolicies; t.leads += r.leads; t.months += 1;
    byOwner.set(r.ownerEmail, t);
  }

  return (
    <>
      <TopBar email={me} current="book" />
      <div className="hero"><div className="hero-inner">
        <h1>{year} targets</h1>
        <p>One row per producer per month. Use the producer&apos;s HubSpot owner email. Uploading a row again replaces it.</p>
      </div></div>
      <main className="book">
        <section className="card" aria-labelledby="cur">
          <div className="row-head">
            <h2 id="cur">Loaded for {year}</h2>
            <div className="admin-bar">
              {[thisYear, thisYear + 1].map((yy) => (
                <a key={yy} href={`/book/targets?year=${yy}`} aria-current={yy === year ? "page" : undefined}>{yy}</a>
              ))}
              <a className="btn btn-secondary btn-small" href={`/api/book/targets?year=${year}`}>Download CSV</a>
            </div>
          </div>
          {byOwner.size === 0 ? <p className="empty">No targets loaded for {year} yet.</p> : (
            <table className="targets-table">
              <thead><tr><th>Producer</th><th className="num">Months</th><th className="num">GWP</th><th className="num">New business</th><th className="num">New policies</th><th className="num">Leads</th></tr></thead>
              <tbody>
                {[...byOwner].map(([email, t]) => (
                  <tr key={email}><td><a href={`/book?as=${encodeURIComponent(email)}`}>{email}</a></td><td className="num">{t.months}</td><td className="num">{money.format(t.gwp)}</td><td className="num">{money.format(t.nb)}</td><td className="num">{n.format(t.pol)}</td><td className="num">{n.format(t.leads)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <TargetsUpload header={TARGET_CSV_HEADER} />
      </main>
    </>
  );
}
