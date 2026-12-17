import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { BrokerBuddy } from "@/components/BrokerBuddy";
import { BriefCard, BriefSkeleton } from "@/components/today/BriefCard";
import { PaceTiles } from "@/components/today/PaceTiles";
import { NextActions } from "@/components/today/NextActions";
import { XdateLadder } from "@/components/today/XdateLadder";
import { getStaffSession } from "@/lib/auth";
import { getBook } from "@/lib/book/service";
import { resolveViewer } from "@/lib/book/viewer";
import { shellView } from "@/lib/shell/view";
import { getNudges, type Nudge } from "@/lib/buddy/nudges";
import { localParts } from "@/lib/book/time";
import { describeError } from "@/lib/hubspot";
import { paceTiles } from "@/lib/today/pace";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Today | Ai Insurance Organization", robots: { index: false, follow: false } };

function greeting(now: Date) {
  const h = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "numeric", hourCycle: "h23" }).format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ as?: string | string[] }> }) {
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  // Admins can view a producer's Today with ?as=. Everyone else sees their own.
  const viewer = resolveViewer(session.user!.email!, (await searchParams).as);
  const email = viewer.subject;
  const now = new Date();

  let error: string | null = null;
  let book: Awaited<ReturnType<typeof getBook>> | null = null;
  let nudges: Nudge[] = [];
  const [b, n, view] = await Promise.all([
    Promise.allSettled([getBook(email), getNudges(email, { limit: 8 })]),
    shellView(viewer),
  ]).then(([[b, n], v]) => [b, n, v] as const);
  if (b.status === "fulfilled") book = b.value;
  else error = describeError(b.reason);
  if (n.status === "fulfilled") nudges = n.value;

  const first = book?.ownerName?.split(" ")[0] ?? null;
  const tiles = paceTiles(book?.scorecard ?? null, now);
  const month = book?.scorecard?.periods[0]?.label ?? "";
  const dateLine = now.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Toronto" });
  const { d } = localParts(now.getTime());
  const briefAs = viewer.viewingOther ? { email, firstName: first } : null;

  return (
    <>
      <TopBar email={viewer.me} current="today" view={view} />
      <div className="hero">
        <div className="hero-inner">
          <h1>{viewer.viewingOther ? `${first ?? email}'s day.` : <>{greeting(now)}{first ? `, ${first}` : ""}.</>}</h1>
          <p>{dateLine}. Day {d} of the month.</p>
        </div>
      </div>
      <main className="today-page">
        {error && <p className="banner bad" role="alert">Couldn&apos;t load your book from HubSpot. {error}</p>}

        {book && !book.inHubSpot && (
          <div className="buddy-note card">
            <BrokerBuddy size={48} />
            {viewer.viewingOther ? (
              <p>{email} isn&apos;t a HubSpot owner, so there&apos;s no book to show.</p>
            ) : (
              <p>{email} isn&apos;t a HubSpot owner, so there&apos;s no book to brief you on. You can still log a <Link href="/intake">new intake</Link>.</p>
            )}
          </div>
        )}

        {book?.inHubSpot && (
          <>
            <Suspense fallback={<BriefSkeleton viewAs={briefAs} />}>
              <BriefCard email={email} input={{ firstName: first, tiles, nudges }} viewAs={briefAs} />
            </Suspense>
            {tiles.length > 0 && <PaceTiles tiles={tiles} month={month} />}
            <div className="today-cols">
              <NextActions nudges={nudges} as={viewer.viewingOther ? email : null} />
              <XdateLadder dates={book.today?.dates ?? []} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
