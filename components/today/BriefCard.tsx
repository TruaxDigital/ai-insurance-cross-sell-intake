import { BrokerBuddy } from "@/components/BrokerBuddy";
import { getBrief, type BriefInput } from "@/lib/today/brief";
import { askHref } from "./NextActions";

const PLAN_PROMPT = "Plan my day. Take my next best actions in order and give me one line to open each call.";

function Shell({ children, busy }: { children: React.ReactNode; busy?: boolean }) {
  return (
    <section className="brief" aria-labelledby="brief-h" aria-busy={busy || undefined}>
      <div className="brief-top">
        <BrokerBuddy size={40} />
        <h2 id="brief-h">Your brief</h2>
      </div>
      {children}
      <div className="brief-actions">
        <a className="btn btn-accent btn-small" href={askHref(PLAN_PROMPT)}>Plan my day with Buddy</a>
        <a className="btn btn-ghost-dark btn-small" href="/intake">New intake</a>
      </div>
    </section>
  );
}

export async function BriefCard({ email, input }: { email: string; input: BriefInput }) {
  const brief = await getBrief(email, input);
  return (
    <Shell>
      <p className="brief-text">{brief.text}</p>
      <p className="brief-src">{brief.source === "ai" ? "Written by Broker Buddy from your HubSpot book." : "From your HubSpot book."}</p>
    </Shell>
  );
}

export function BriefSkeleton() {
  return (
    <Shell busy>
      <div className="brief-skel" aria-hidden="true"><span /><span /><span /></div>
      <p className="sr-only">Writing your brief.</p>
    </Shell>
  );
}
