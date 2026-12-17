import { redirect } from "next/navigation";
import { getStaffSession } from "@/lib/auth";
import { TopBar } from "@/components/TopBar";
import { describeError, hubspot } from "@/lib/hubspot";
import { loadOwners } from "@/lib/owners";
import { resolveViewer } from "@/lib/book/viewer";
import { shellView } from "@/lib/shell/view";
import { loadServiceForm } from "@/lib/service/hubspot-form";
import { executiveFor, listTickets, prefill, ticketUrl, type Prefill, type TicketList } from "@/lib/service/records";
import type { ServiceForm as Schema } from "@/lib/service/form";
import { ServiceForm } from "@/components/service/ServiceForm";
import { TicketTable } from "@/components/service/TicketTable";
import "./service.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Service desk | Ai Insurance Organization", robots: { index: false, follow: false } };

type Search = { as?: string; contact?: string; deal?: string };

export default async function ServicePage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await getStaffSession();
  if (!session) redirect("/signin");
  const me = session.user!.email!.toLowerCase();
  const sp = await searchParams;
  // Admins can look at a producer's tickets (?as=), read-only. Sending is always as yourself.
  const viewer = resolveViewer(me, sp.as);
  const { viewingOther } = viewer;

  let form: Schema | null = null;
  let formError: string | null = null;
  try {
    form = await loadServiceForm();
  } catch (e) {
    formError = e instanceof Error ? e.message : String(e);
  }

  let ownersError: string | null = null;
  const owners = await loadOwners(hubspot).catch((e) => {
    ownersError = describeError(e);
    return null;
  });
  const subjectOwner = owners?.byEmail(viewer.subject);
  const meOwner = owners?.byEmail(me);
  const myExec = form ? executiveFor(form, meOwner?.firstName, meOwner?.lastName) : "";
  const subjectExec = viewingOther ? (form ? executiveFor(form, subjectOwner?.firstName, subjectOwner?.lastName) : "") : myExec;

  let filled: Prefill = { values: {}, source: null };
  if (form && !viewingOther && (sp.contact || sp.deal)) {
    filled = await prefill(hubspot, form, meOwner?.id ?? null, { contact: sp.contact, deal: sp.deal });
  }

  let tickets: TicketList = { rows: [], total: 0 };
  if (subjectExec) tickets = await listTickets(hubspot, subjectExec);
  const ownerName = (id: string) => {
    const o = owners?.all().find((x) => x.id === id);
    return o ? `${o.firstName ?? ""} ${o.lastName ?? ""}`.trim() : "";
  };
  const rows = tickets.rows.map((t) => ({ ...t, href: ticketUrl(t.id), ownerName: ownerName(t.ownerId) }));
  const view = await shellView(viewer);
  const subjectName = subjectOwner ? `${subjectOwner.firstName ?? ""} ${subjectOwner.lastName ?? ""}`.trim() : viewer.subject;

  return (
    <>
      <TopBar email={me} current="service" view={view} />
      <div className="hero">
        <div className="hero-inner">
          <h1>{viewingOther ? `${subjectName}'s service tickets` : <>Hand it to the <em>service team</em>.</>}</h1>
          <p>
            {viewingOther
              ? "Read-only. Tickets filed under this producer's account executive code."
              : "Pick the client, say what they need, send. It lands in the service desk with the right person, and you can track it below."}
          </p>
        </div>
      </div>
      <main className="svc">
        {!viewingOther && (
          <section className="card" aria-labelledby="new-h">
            <h2 id="new-h">New service ticket</h2>
            {formError || !form ? (
              <p className="banner bad" role="alert">
                Couldn&apos;t load the service form from HubSpot. {formError} Use the{" "}
                <a href="https://share.hsforms.com/29_eipXF0SaqBQiKBTYdZngqir58" target="_blank" rel="noopener noreferrer">Producer Service Request form</a> for now.
              </p>
            ) : (
              <ServiceForm form={form} initial={filled.values} source={filled.source} note={filled.note ?? null} myExecutive={myExec} />
            )}
          </section>
        )}

        <section className="card" aria-labelledby="mine-h">
          <h2 id="mine-h">{viewingOther ? "Tickets" : "My tickets"}</h2>
          {ownersError ? (
            <p className="banner bad" role="alert">Couldn&apos;t read the HubSpot owner list, so your tickets can&apos;t be matched. {ownersError}</p>
          ) : !subjectExec ? (
            <p className="empty">
              {form
                ? `No "Submitting Account Executive" option matches ${viewingOther ? subjectName : "your HubSpot name"}, so there's no ticket list to show. Ask the service team to add ${viewingOther ? "them" : "you"} to the Producer Form.`
                : "The ticket list needs the service form, which didn't load."}
            </p>
          ) : tickets.error ? (
            <p className="banner bad" role="alert">{tickets.error}</p>
          ) : (
            <TicketTable rows={rows} total={tickets.total} />
          )}
        </section>
      </main>
    </>
  );
}
