import { redirect } from "next/navigation";
import { BrokerBuddy } from "@/components/BrokerBuddy";
import { getStaffSession } from "@/lib/auth";
import { glifRoute } from "@/lib/submit";
import { namedOwner } from "@/lib/owners";
import { IntakeForm } from "@/components/IntakeForm";

export const dynamic = "force-dynamic";

export default async function Home() {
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
            <a href="/report">Industry report</a>
            <span>{email}</span>
            <a href="/api/auth/signout">Sign out</a>
          </div>
        </div>
      </header>
      <div className="hero">
        <div className="hero-inner">
          <h1>Log every line. Catch every <em>X-date</em>.</h1>
          <p>One pass per client. Commercial and personal lines become deals for the right team, and the whole picture lands on the contact in HubSpot.</p>
        </div>
      </div>
      <main>
        <IntakeForm
          producerEmail={email}
          ownerNames={{
            PERSONAL: namedOwner("PERSONAL"),
            GLIF: namedOwner("GLIF"),
            OTHER: namedOwner("OTHER"),
          }}
          glifIsDeal={!!glifRoute()}
        />
      </main>
    </>
  );
}
