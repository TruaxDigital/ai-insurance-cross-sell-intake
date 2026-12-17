"use client";

import { useEffect, useRef, useState } from "react";
import { INDUSTRY_SECTORS, PROVINCES, type ProvinceCode } from "@/lib/report/options";
import type { StoredReport } from "@/lib/report/types";
import { BrokerBuddy } from "@/components/BrokerBuddy";

type Producer = { name: string; email: string; phone: string; title: string };
type Attached = { contactUrl: string | null; dealUrl: string | null };

const WAIT_LINES = [
  "Searching government, regulator and industry sources",
  "Checking 2026 rule changes and cost pressures",
  "Looking for published claim examples",
  "Writing the report in plain language",
];

/** Read a JSON reply. A platform error page or a timeout comes back as text, so say that plainly. */
async function readJson(res: Response, fallback: string): Promise<Record<string, any>> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    if (res.status === 504 || /timed? ?out|FUNCTION_INVOCATION_TIMEOUT/i.test(text))
      throw new Error("The server ran out of time on this report. Try again. Saved reports load instantly.");
    throw new Error(`${fallback} (server error ${res.status}). Try again in a minute.`);
  }
}

export function ReportBuilder({ sessionEmail }: { sessionEmail: string }) {
  const [sector, setSector] = useState<string>("");
  const [specialty, setSpecialty] = useState("");
  const [province, setProvince] = useState<ProvinceCode | "">("ON");
  const [busy, setBusy] = useState<"" | "generate" | "pdf" | "attach">("");
  const [waitIdx, setWaitIdx] = useState(0);
  const [error, setError] = useState("");

  const [report, setReport] = useState<StoredReport | null>(null);
  const [cached, setCached] = useState(false);
  const [producer, setProducer] = useState<Producer>({ name: "", email: sessionEmail, phone: "", title: "" });
  const [preparedFor, setPreparedFor] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");
  const [stale, setStale] = useState(false);

  const [contactEmail, setContactEmail] = useState("");
  const [dealId, setDealId] = useState("");
  const [approved, setApproved] = useState(false);
  const [attached, setAttached] = useState<Attached | null>(null);
  const pdfRef = useRef("");

  useEffect(() => {
    if (busy !== "generate") return;
    setWaitIdx(0);
    const t = setInterval(() => setWaitIdx((i) => (i >= WAIT_LINES.length - 2 ? i : i + 1)), 40000);
    return () => clearInterval(t);
  }, [busy]);
  useEffect(() => () => { if (pdfRef.current) URL.revokeObjectURL(pdfRef.current); }, []);

  async function generate(forceRefresh = false) {
    if (!sector || !province) return setError("Pick an industry and a province.");
    setError(""); setBusy("generate"); setAttached(null); setApproved(false);
    try {
      const call = async (extra: Record<string, unknown>) => {
        const res = await fetch("/api/report/generate", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sector, specialty, province, forceRefresh, ...extra }),
        });
        const data = await readJson(res, "Report generation failed");
        if (!res.ok) throw new Error(data.error || "Report generation failed.");
        return data;
      };
      let data = await call({});
      if (data.step === "research") {
        setWaitIdx(WAIT_LINES.length - 1);
        data = await call({ draftId: data.draftId });
      }
      setReport(data.report); setCached(data.cached);
      const p: Producer = { name: data.producer.name, email: sessionEmail, phone: data.producer.phone, title: data.producer.title };
      setProducer(p);
      await renderPdf(data.report.id, p, preparedFor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Report generation failed.");
    } finally {
      setBusy("");
    }
  }

  async function renderPdf(id = report?.id, p = producer, prepared = preparedFor) {
    if (!id) return;
    setBusy((b) => b || "pdf"); setError("");
    try {
      const res = await fetch(`/api/report/${id}/pdf`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ producer: p, preparedFor: prepared }),
      });
      if (!res.ok) throw new Error((await readJson(res, "Could not build the PDF").catch((e) => ({ error: e.message }))).error || "Could not build the PDF.");
      const url = URL.createObjectURL(await res.blob());
      if (pdfRef.current) URL.revokeObjectURL(pdfRef.current);
      pdfRef.current = url; setPdfUrl(url); setStale(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not build the PDF.");
    } finally {
      setBusy((b) => (b === "pdf" ? "" : b));
    }
  }

  async function attach() {
    if (!report) return;
    if (!approved) return setError("Tick the box to confirm you reviewed the report.");
    if (!contactEmail && !dealId) return setError("Add the contact email, the deal ID, or both.");
    setBusy("attach"); setError("");
    try {
      const res = await fetch(`/api/report/${report.id}/attach`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ producer, preparedFor, contactEmail: contactEmail || undefined, dealId: dealId || undefined, approved: true }),
      });
      const data = await readJson(res, "Could not attach the report");
      if (!res.ok) throw new Error(data.error || "Could not attach the report.");
      setAttached({ contactUrl: data.contactUrl, dealUrl: data.dealUrl });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not attach the report.");
    } finally {
      setBusy("");
    }
  }

  const edit = (k: keyof Producer) => (e: React.ChangeEvent<HTMLInputElement>) => { setProducer({ ...producer, [k]: e.target.value }); setStale(true); };
  const fileName = report ? `2026-industry-report-${(report.specialty || report.sector).toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${report.province.toLowerCase()}.pdf` : "report.pdf";

  return (
    <div className="rp-stack">
      <section className="rp-card" aria-labelledby="rp-step1">
        <h2 id="rp-step1">1. Pick the industry</h2>
        <p className="rp-sub">Reports are saved by industry and province for 30 days, so the second producer to ask gets one instantly.</p>
        <div className="rp-fields">
          <div className="field">
            <label htmlFor="rp-sector">Industry</label>
            <select id="rp-sector" className="input rp-select" value={sector} onChange={(e) => setSector(e.target.value)}>
              <option value="">Choose an industry</option>
              {INDUSTRY_SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="rp-spec">Specialty <span className="opt">(optional)</span></label>
            <input id="rp-spec" className="input" maxLength={80} placeholder="e.g. roofing contractors" value={specialty} onChange={(e) => setSpecialty(e.target.value)} />
            <p className="help">Narrower is better. It also makes a separate saved report.</p>
          </div>
          <div className="field">
            <label htmlFor="rp-prov">Province</label>
            <select id="rp-prov" className="input rp-select" value={province} onChange={(e) => setProvince(e.target.value as ProvinceCode)}>
              {Object.entries(PROVINCES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
            <p className="help">Quebec is not offered.</p>
          </div>
        </div>
        <div className="rp-actions">
          <button type="button" className="btn btn-primary" aria-disabled={!!busy} onClick={() => !busy && generate(false)}>
            {busy === "generate" ? <span className="spinner" aria-hidden /> : null}
            {busy === "generate" ? "Building report" : "Build the report"}
          </button>
          {report && !busy ? <button type="button" className="btn-quiet" onClick={() => generate(true)}>Research again (fresh)</button> : null}
        </div>
        {busy === "generate" ? (
          <div className="rp-wait" role="status" aria-live="polite">
            <BrokerBuddy size={44} animated />
            <span>{WAIT_LINES[waitIdx]}. A new report takes 2 to 5 minutes. Keep this tab open.</span>
          </div>
        ) : null}
        {error ? <p className="banner bad" role="alert" style={{ marginTop: 14 }}>{error}</p> : null}
      </section>

      {report ? (
        <div className="rp-grid">
          <section className="rp-card" aria-labelledby="rp-step2">
            <h2 id="rp-step2">2. Review the PDF</h2>
            <p className="rp-meta">
              <span className="rp-pill">{cached ? "Saved report" : "Fresh research"}</span>
              <span>Researched {new Date(report.createdAt).toLocaleDateString("en-CA", { dateStyle: "medium" })}</span>
              <span>{report.content.sources.length} sources</span>
            </p>
            {report.copyWarnings.length ? (
              <p className="banner warn">Read closely before sharing. The style check flagged: {report.copyWarnings.slice(0, 3).join("; ")}.</p>
            ) : null}
            {pdfUrl ? <iframe className="rp-frame" src={pdfUrl} title="Industry report preview" /> : <div className="rp-wait"><span className="spinner" aria-hidden /> Building the PDF</div>}
          </section>

          <div className="rp-stack">
            <section className="rp-card" aria-labelledby="rp-you">
              <h2 id="rp-you">Your details on the PDF</h2>
              <p className="rp-sub">Pulled from your HubSpot user. Fix anything that is wrong.</p>
              <div className="rp-fields" style={{ gridTemplateColumns: "1fr" }}>
                <div className="field"><label htmlFor="rp-name">Name</label><input id="rp-name" className="input" value={producer.name} onChange={edit("name")} /></div>
                <div className="field"><label htmlFor="rp-title">Title <span className="opt">(optional)</span></label><input id="rp-title" className="input" value={producer.title} onChange={edit("title")} /></div>
                <div className="field"><label htmlFor="rp-phone">Phone</label><input id="rp-phone" className="input" inputMode="tel" value={producer.phone} onChange={edit("phone")} placeholder="(416) 555-0100" /></div>
                <div className="field"><label htmlFor="rp-email">Email</label><input id="rp-email" className="input" value={sessionEmail} readOnly /></div>
                <div className="field"><label htmlFor="rp-for">Prepared for <span className="opt">(optional)</span></label><input id="rp-for" className="input" maxLength={80} placeholder="Prospect company name" value={preparedFor} onChange={(e) => { setPreparedFor(e.target.value); setStale(true); }} /></div>
              </div>
              <div className="rp-actions">
                <button type="button" className="btn btn-secondary" aria-disabled={!!busy || !stale} onClick={() => !busy && stale && renderPdf()}>Update preview</button>
                {pdfUrl ? <a className="btn-quiet" href={pdfUrl} download={fileName}>Download PDF</a> : null}
              </div>
            </section>

            <section className="rp-card" aria-labelledby="rp-step3">
              <h2 id="rp-step3">3. Attach to HubSpot</h2>
              <p className="rp-sub">Adds a note with the PDF to the contact, the deal, or both.</p>
              <div className="rp-fields" style={{ gridTemplateColumns: "1fr" }}>
                <div className="field"><label htmlFor="rp-contact">Contact email</label><input id="rp-contact" className="input" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value.trim())} /></div>
                <div className="field"><label htmlFor="rp-deal">Deal ID <span className="opt">(optional)</span></label><input id="rp-deal" className="input" inputMode="numeric" value={dealId} onChange={(e) => setDealId(e.target.value.replace(/\D/g, ""))} /></div>
              </div>
              <label className="rp-check">
                <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
                <span>I read this report and I am OK sharing it with this prospect. It is general information, not coverage advice.</span>
              </label>
              <div className="rp-actions">
                <button type="button" className="btn btn-primary" aria-disabled={!!busy || !approved || stale} onClick={() => !busy && !stale && attach()}>
                  {busy === "attach" ? <span className="spinner" aria-hidden /> : null}
                  Attach to HubSpot
                </button>
              </div>
              {stale ? <p className="help" style={{ marginTop: 8 }}>Update the preview first so you attach what you reviewed.</p> : null}
              {attached ? (
                <div className="banner ok" role="status" style={{ marginTop: 14, display: "block" }}>
                  Attached. Open the record:
                  <ul className="rp-results">
                    {attached.contactUrl ? <li><a href={attached.contactUrl} target="_blank" rel="noreferrer">Contact in HubSpot</a></li> : null}
                    {attached.dealUrl ? <li><a href={attached.dealUrl} target="_blank" rel="noreferrer">Deal in HubSpot</a></li> : null}
                  </ul>
                </div>
              ) : null}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
