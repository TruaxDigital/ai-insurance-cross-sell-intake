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
import { getNudges, type Nudge } from "@/lib/buddy/nudges";
import { localParts } from "@/lib/book/time";
import { describeError } from "@/lib/hubspot";
import { paceTiles } from "@/lib/today/pace";
import "./today.css";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Today | Ai Insurance Organization", robots: { index: false, follow: false } };

function greeting(now: Date) {
  const h = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "numeric", hourCycle: "h23" }).format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function TodayPage() {
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  const email = session.user!.email!.toLowerCase();
  const now = new Date();

  let error: string | null = null;
  let book: Awaited<ReturnType<typeof getBook>> | null = null;
  let nudges: Nudge[] = [];
  const [b, n] = await Promise.allSettled([getBook(email), getNudges(email, { limit: 8 })]);
  if (b.status === "fulfilled") book = b.value;
  else error = describeError(b.reason);
  if (n.status === "fulfilled") nudges = n.value;

  const first = book?.ownerName?.split(" ")[0] ?? null;
  const tiles = paceTiles(book?.scorecard ?? null, now);
  const month = book?.scorecard?.periods[0]?.label ?? "";
  const dateLine = now.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Toronto" });
  const { d } = localParts(now.getTime());

  return (
    <>
      <TopBar email={email} current="today" />
      <div className="hero">
        <div className="hero-inner">
          <h1>{greeting(now)}{first ? `, ${first}` : ""}.</h1>
          <p>{dateLine}. Day {d} of the month.</p>
        </div>
      </div>
      <main className="today-page">
        {error && <p className="banner bad" role="alert">Couldn&apos;t load your book from HubSpot. {error}</p>}

        {book && !book.inHubSpot && (
          <div className="buddy-note card">
            <BrokerBuddy size={48} />
            <p>{email} isn&apos;t a HubSpot owner, so there&apos;s no book to brief you on. You can still log a <a href="/intake">new intake</a>.</p>
          </div>
        )}

        {book?.inHubSpot && (
          <>
            <Suspense fallback={<BriefSkeleton />}>
              <BriefCard email={email} input={{ firstName: first, tiles, nudges }} />
            </Suspense>
            {tiles.length > 0 && <PaceTiles tiles={tiles} month={month} />}
            <div className="today-cols">
              <NextActions nudges={nudges} />
              <XdateLadder dates={book.today?.dates ?? []} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
