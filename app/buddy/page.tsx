import { redirect } from "next/navigation";
import { getStaffSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { BuddyChat } from "@/components/buddy/BuddyChat";
import { resolveOwner } from "@/lib/book/service";
import { resolveViewer } from "@/lib/book/viewer";
import { shellView } from "@/lib/shell/view";
import { MAX_MESSAGE_CHARS } from "@/lib/buddy/chat";
import "./buddy.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Broker Buddy | Ai Insurance Organization", robots: { index: false, follow: false } };

export default async function BuddyPage({ searchParams }: { searchParams: Promise<{ ask?: string | string[]; as?: string | string[] }> }) {
  const { ask, as } = await searchParams;
  // A suggestion can open Buddy with a question ready. It is only prefilled, never sent.
  const initialMessage = (Array.isArray(ask) ? ask[0] : ask ?? "").trim().slice(0, MAX_MESSAGE_CHARS);
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  // Admins can view as a producer with ?as=. Anyone else always gets their own view.
  const viewer = resolveViewer(session.user!.email!, as);
  const [owner, view] = await Promise.all([resolveOwner(viewer.subject).catch(() => null), shellView(viewer)]);
  const viewAs = viewer.viewingOther ? { email: viewer.subject, name: owner?.name ?? null } : null;

  return (
    <>
      <TopBar email={viewer.me} current="buddy" view={view} />
      <main className="buddy-page">
        {owner ? (
          <BuddyChat key={viewer.subject} firstName={owner.name?.split(" ")[0] ?? null} initialMessage={initialMessage} viewAs={viewAs} />
        ) : (
          <p className="banner warn" role="status">
            Buddy works from HubSpot records, and {viewer.subject} isn&apos;t a HubSpot owner.
          </p>
        )}
      </main>
    </>
  );
}
