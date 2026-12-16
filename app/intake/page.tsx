import { redirect } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { getStaffSession } from "@/lib/auth";
import { glifRoute } from "@/lib/submit";
import { namedOwner } from "@/lib/owners";
import { IntakeForm } from "@/components/IntakeForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "New intake | Ai Insurance Organization", robots: { index: false, follow: false } };

export default async function IntakePage() {
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  const email = session.user!.email!.toLowerCase();

  return (
    <>
      <TopBar email={email} current="intake" />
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
