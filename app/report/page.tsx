import { redirect } from "next/navigation";
import { BrokerBuddy } from "@/components/BrokerBuddy";
import { getStaffSession } from "@/lib/auth";
import { ReportBuilder } from "@/components/report/ReportBuilder";
import "./report.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Industry report | Ai Insurance Organization", robots: { index: false, follow: false } };

export default async function ReportPage() {
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  const email = session.user!.email!.toLowerCase();

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          {/* Real 2026 white lockup from the brand folder. Never redraw the logo. */}
          <img src="/logo-white.svg" alt="Ai Insurance Organization" width={123} height={40} />
          <div className="who">
            <BrokerBuddy size={32} className="buddy-head" />
            <a href="/">Intake form</a>
            <span>{email}</span>
            <a href="/api/auth/signout">Sign out</a>
          </div>
        </div>
      </header>
      <div className="hero">
        <div className="hero-inner">
          <h1>Open the call with a <em>2026</em> industry report.</h1>
          <p>Pick the prospect&apos;s industry and province. You get a branded PDF with this year&apos;s issues, the coverages owners forget, real claim examples and your contact details. Review it, then attach it to the HubSpot record.</p>
        </div>
      </div>
      <main className="rp-main">
        <ReportBuilder sessionEmail={email} />
      </main>
    </>
  );
}
