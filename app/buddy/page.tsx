import { redirect } from "next/navigation";
import { getStaffSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { BuddyChat } from "@/components/buddy/BuddyChat";
import { resolveOwner } from "@/lib/book/service";
import "./buddy.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Broker Buddy | Ai Insurance Organization", robots: { index: false, follow: false } };

export default async function BuddyPage() {
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  const me = session.user!.email!.toLowerCase();
  const owner = await resolveOwner(me).catch(() => null);

  return (
    <>
      <TopBar email={me} current="buddy" />
      <main className="buddy-page">
        {owner ? (
          <BuddyChat firstName={owner.name?.split(" ")[0] ?? null} />
        ) : (
          <p className="banner warn" role="status">Buddy works from your HubSpot records, and {me} isn&apos;t a HubSpot owner.</p>
        )}
      </main>
    </>
  );
}
