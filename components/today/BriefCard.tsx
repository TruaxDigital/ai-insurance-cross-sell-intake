import Link from "next/link";
import { BrokerBuddy } from "@/components/BrokerBuddy";
import { getBrief, type BriefInput } from "@/lib/today/brief";
import { askHref } from "./NextActions";

const PLAN_PROMPT = "Plan my day. Take my next best actions in order and give me one line to open each call.";
const VIEW_PROMPT = "Walk me through this producer's next best actions in order, with one line on each.";

/** Set when an admin views a producer's Today. */
export interface BriefViewAs {
  email: string;
  firstName: string | null;
}

function Shell({ children, busy, viewAs }: { children: React.ReactNode; busy?: boolean; viewAs?: BriefViewAs | null }) {
  return (
    <section className="brief" aria-labelledby="brief-h" aria-busy={busy || undefined}>
      <div className="brief-top">
        <BrokerBuddy size={40} />
        <h2 id="brief-h">{viewAs ? `${viewAs.firstName ?? "Their"}${viewAs.firstName ? "'s" : ""} brief` : "Your brief"}</h2>
      </div>
      {children}
      <div className="brief-actions">
        {viewAs ? (
          <Link className="btn btn-accent btn-small" href={askHref(VIEW_PROMPT, viewAs.email)}>Ask Scout about this day</Link>
        ) : (
          <>
            <Link className="btn btn-accent btn-small" href={askHref(PLAN_PROMPT)}>Plan my day with Scout</Link>
            <Link className="btn btn-ghost-dark btn-small" href="/intake">New intake</Link>
          </>
        )}
      </div>
    </section>
  );
}

export async function BriefCard({ email, input, viewAs = null }: { email: string; input: BriefInput; viewAs?: BriefViewAs | null }) {
  const brief = await getBrief(email, input);
  return (
    <Shell viewAs={viewAs}>
      <p className="brief-text">{brief.text}</p>
      <p className="brief-src">{brief.source === "ai" ? `Written by Scout from ${viewAs ? "their" : "your"} HubSpot book.` : `From ${viewAs ? "their" : "your"} HubSpot book.`}</p>
    </Shell>
  );
}

export function BriefSkeleton({ viewAs = null }: { viewAs?: BriefViewAs | null }) {
  return (
    <Shell busy viewAs={viewAs}>
      <div className="brief-skel" aria-hidden="true"><span /><span /><span /></div>
      <p className="sr-only">{viewAs ? "Writing their brief." : "Writing your brief."}</p>
    </Shell>
  );
}
