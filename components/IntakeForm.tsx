"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { LOB_DEFS, MONTHS_SHORT, SATISFACTION_OPTIONS, type LobDef, type LobKey, type MonthShort } from "@/lib/lobs";
import { submissionSchema, flattenIssues, type SubmitResponse } from "@/lib/schema";
import { Icon } from "./Icon";
import { BrokerBuddy } from "./BrokerBuddy";
import { WordsPanel } from "./WordsPanel";
import { ClientSearch, type PickedContact } from "./ClientSearch";

type DateMode = "exact" | "month";

interface RowState {
  on: boolean;
  otherLabel: string;
  carrier: string;
  premium: string;
  dateMode: DateMode;
  exactDate: string;
  renewalMonth: MonthShort | "";
  satisfaction: (typeof SATISFACTION_OPTIONS)[number] | "";
  quoteRequested: boolean;
  ownerChoice: "self" | "assign";
  assignedProducerEmail: string;
  assignedTeam: string;
  notes: string;
}

interface TeamOption {
  name: string;
  label: string;
  source: "hubspot" | "roster";
  members: { email: string; name: string }[];
}

interface Draft {
  clientName: string;
  clientEmail: string;
  clientCompany: string;
  /** Set when the client was picked from HubSpot. Display only: submit matches by email. */
  matched?: { id: string; name: string; email: string } | null;
  rows: Record<LobKey, RowState>;
}

const blankRow = (): RowState => ({
  on: false, otherLabel: "", carrier: "", premium: "", dateMode: "month", exactDate: "", renewalMonth: "",
  satisfaction: "", quoteRequested: false, ownerChoice: "self", assignedProducerEmail: "", assignedTeam: "", notes: "",
});

const blankDraft = (): Draft => ({
  clientName: "", clientEmail: "", clientCompany: "",
  rows: Object.fromEntries(LOB_DEFS.map((d) => [d.key, blankRow()])) as Record<LobKey, RowState>,
});

const DRAFT_KEY = "aio-cross-sell-draft-v1";

type Step = 1 | 2 | 3;
const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: "Client" },
  { n: 2, label: "Lines" },
  { n: 3, label: "Review and send" },
];
const CLIENT_KEYS = ["clientName", "clientEmail", "clientCompany", "producerEmail"];
const stepOf = (key: string): Step => (CLIENT_KEYS.includes(key) ? 1 : 2);

export interface IntakeFormProps {
  producerEmail: string;
  ownerNames: Record<"PERSONAL" | "GLIF" | "OTHER", string>;
  /** True once the Group and Life pipeline is configured on the server. */
  glifIsDeal: boolean;
}

export function IntakeForm({ producerEmail, ownerNames, glifIsDeal }: IntakeFormProps) {
  const isDeal = useCallback((d: LobDef) => d.dealEligible || (d.key === "GLIF" && glifIsDeal), [glifIsDeal]);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SubmitResponse | null>(null);
  const [netError, setNetError] = useState<string | null>(null);
  const [carriers, setCarriers] = useState<string[]>([]);
  const [teams, setTeams] = useState<TeamOption[] | null>(null);
  const [copyMsg, setCopyMsg] = useState<{ text: string; failed?: boolean } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const [jsonText, setJsonText] = useState("");
  const [step, setStep] = useState<Step>(1);
  const formRef = useRef<HTMLFormElement>(null);

  // Restore and autosave the draft so a reload or a dropped call loses nothing.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Draft;
        const base = blankDraft();
        setDraft({ ...base, ...saved, rows: { ...base.rows, ...saved.rows } });
      }
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft, loaded]);

  useEffect(() => {
    fetch("/api/carriers").then((r) => (r.ok ? r.json() : { carriers: [] })).then((d) => setCarriers(d.carriers ?? [])).catch(() => {});
    fetch("/api/teams").then((r) => (r.ok ? r.json() : { teams: [] })).then((d) => setTeams(d.teams ?? [])).catch(() => setTeams([]));
  }, []);

  const carrierSet = useMemo(() => new Set(carriers.map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ""))), [carriers]);

  const buildPayload = useCallback(() => {
    const lines = LOB_DEFS.filter((d) => draft.rows[d.key].on).map((d) => {
      const r = draft.rows[d.key];
      const premium = r.premium.trim() === "" ? "" : Number(r.premium.replace(/[$,\s]/g, ""));
      return {
        lobKey: d.key,
        lobLabel: d.isOther ? r.otherLabel.trim() || d.label : d.label,
        carrier: r.carrier.trim(),
        premium: premium === "" || Number.isNaN(premium) ? ("" as const) : premium,
        exactDate: r.dateMode === "exact" ? r.exactDate : "",
        renewalMonth: r.dateMode === "month" ? r.renewalMonth : ("" as const),
        satisfaction: r.satisfaction,
        quoteRequested: r.quoteRequested,
        ownerChoice: d.fixedOwner ? ("self" as const) : r.ownerChoice,
        assignedProducerEmail: !d.fixedOwner && r.ownerChoice === "assign" ? r.assignedProducerEmail.trim() : "",
        assignedTeam: !d.fixedOwner && r.ownerChoice === "assign" ? (d.team ?? r.assignedTeam) : "",
        notes: r.notes.trim(),
      };
    });
    return {
      producerEmail,
      clientName: draft.clientName.trim(),
      clientEmail: draft.clientEmail.trim(),
      clientCompany: draft.clientCompany.trim(),
      lines,
      submittedAt: new Date().toISOString(),
    };
  }, [draft, producerEmail]);

  // Map "lines.N.field" errors back to LOB keys for display.
  const validate = useCallback(() => {
    const payload = buildPayload();
    const parsed = submissionSchema.safeParse(payload);
    if (parsed.success) return { payload, errs: {} as Record<string, string> };
    const flat = flattenIssues(parsed.error);
    const errs: Record<string, string> = {};
    for (const [k, v] of Object.entries(flat)) {
      const m = k.match(/^lines\.(\d+)\.(.+)$/);
      if (m) errs[`${payload.lines[Number(m[1])].lobKey}.${m[2]}`] = v;
      else errs[k] = v;
    }
    return { payload, errs };
  }, [buildPayload]);

  useEffect(() => {
    if (attempted) setErrors(validate().errs);
  }, [draft, attempted, validate]);

  const setRow = (key: LobKey, patch: Partial<RowState>) =>
    setDraft((d) => ({ ...d, rows: { ...d.rows, [key]: { ...d.rows[key], ...patch } } }));

  const onLines = LOB_DEFS.filter((d) => draft.rows[d.key].on);
  const tally = {
    lines: onLines.length,
    xdates: onLines.filter((d) => {
      const r = draft.rows[d.key];
      return r.dateMode === "exact" ? !!r.exactDate : !!r.renewalMonth;
    }).length,
    deals: onLines.filter((d) => isDeal(d)).length,
    tasks: onLines.filter((d) => !isDeal(d)).length,
  };

  async function copyJson() {
    const text = JSON.stringify(buildPayload(), null, 2);
    setJsonText(text);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = legacyCopy(text);
    }
    setCopyMsg(ok ? { text: "Copied to clipboard." } : { text: "Clipboard is blocked here. Copy it from the window instead.", failed: true });
    if (!ok) dialogRef.current?.showModal();
    window.setTimeout(() => setCopyMsg(null), 4000);
  }

  function openJson() {
    setJsonText(JSON.stringify(buildPayload(), null, 2));
    dialogRef.current?.showModal();
  }

  function downloadJson() {
    const blob = new Blob([jsonText], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(blob),
      download: `cross-sell-${(draft.clientName || "client").replace(/\W+/g, "-").toLowerCase()}-${Date.now()}.json`,
    });
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setAttempted(true);
    const { payload, errs } = validate();
    setErrors(errs);
    if (Object.keys(errs).length) {
      setStep(stepOf(Object.keys(errs)[0]));
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]');
        first?.focus();
        first?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
      return;
    }
    // Sending always passes through the review step first.
    if (step !== 3) {
      goTo(3);
      return;
    }
    setBusy(true);
    setNetError(null);
    setResult(null);
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => null)) as SubmitResponse | null;
      if (!body) throw new Error(`Server returned ${res.status}`);
      setResult(body);
      if (body.fieldErrors) {
        setErrors(body.fieldErrors);
        const k = Object.keys(body.fieldErrors)[0];
        if (k) setStep(stepOf(k));
      }
      if (!body.contact) {
        setJsonText(JSON.stringify(payload, null, 2));
      }
    } catch (err) {
      setNetError(`Could not reach the server (${err instanceof Error ? err.message : "network error"}). Your entries are saved on this device. Copy as JSON so nothing is lost.`);
      setJsonText(JSON.stringify(payload, null, 2));
    } finally {
      setBusy(false);
      requestAnimationFrame(() => resultRef.current?.focus());
    }
  }

  function goTo(n: Step) {
    setStep(n);
    setAttempted(false);
    setErrors({});
    requestAnimationFrame(() => {
      const h = document.getElementById(`step-${n}-h`);
      h?.focus();
      h?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

  /** Next checks only this step's fields, so errors further on don't block the producer. */
  function next() {
    const { errs } = validate();
    const here = Object.fromEntries(Object.entries(errs).filter(([k]) => stepOf(k) === step));
    if (Object.keys(here).length) {
      setAttempted(true);
      setErrors(errs);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus());
      return;
    }
    goTo(Math.min(3, step + 1) as Step);
  }

  // Ctrl or Cmd + Enter: next step, or send from the review step.
  // Plain Enter in a field on steps 1 and 2: next step, never send.
  function onFormKey(e: React.KeyboardEvent) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    const t = e.target as HTMLElement;
    if (t.closest("dialog")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod) {
      e.preventDefault();
      if (step < 3) next();
      else formRef.current?.requestSubmit();
      return;
    }
    if (step < 3 && t instanceof HTMLInputElement) {
      e.preventDefault();
      next();
    }
  }

  function pickClient(c: PickedContact) {
    setDraft((d) => ({ ...d, clientName: c.name === c.email ? "" : c.name, clientEmail: c.email, clientCompany: c.company, matched: { id: c.id, name: c.name, email: c.email } }));
  }

  function startNew() {
    setStep(1);
    setDraft(blankDraft());
    setResult(null);
    setNetError(null);
    setAttempted(false);
    setErrors({});
    window.scrollTo({ top: 0, behavior: "smooth" });
    requestAnimationFrame(() => document.getElementById("clientName")?.focus());
  }

  function clearForm() {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    setConfirmClear(false);
    startNew();
  }

  const done = !!result?.contact;

  return (
    <form className="layout" onSubmit={submit} noValidate ref={formRef} onKeyDown={onFormKey}>
      <div style={{ display: "grid", gap: 24, minWidth: 0 }}>
        <nav aria-label="Intake steps">
          <ol className="stepper">
            {STEPS.map((s) => (
              <li key={s.n} data-state={s.n === step ? "current" : s.n < step ? "done" : "todo"}>
                <button type="button" onClick={() => (s.n < step ? goTo(s.n) : s.n === step + 1 ? next() : undefined)}
                  aria-current={s.n === step ? "step" : undefined} disabled={s.n > step + 1}>
                  <span className="stepper-n" aria-hidden="true">{s.n < step ? <Icon name="check" size={16} /> : s.n}</span>
                  <span>{s.label}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        {step === 1 && (
        <section className="card" aria-labelledby="step-1-h">
          <div className="section-head">
            <span className="step" aria-hidden="true">1</span>
            <h2 id="step-1-h" tabIndex={-1}>Who are you talking to?</h2>
          </div>
          <p className="section-sub">Find them in HubSpot, or type the details for someone new. We match on email so nobody gets duplicated.</p>
          <ClientSearch onPick={pickClient} inputId="client-search" />
          {draft.matched && draft.matched.email === draft.clientEmail && (
            <p className="matched" role="status">
              <Icon name="check" size={16} /> Matched to {draft.matched.name} in HubSpot. New lines attach to that contact.
              <button type="button" className="btn-quiet" onClick={() => {
                setDraft((d) => ({ ...d, matched: null, clientName: "", clientEmail: "", clientCompany: "" }));
                requestAnimationFrame(() => document.getElementById("client-search")?.focus());
              }}>Clear</button>
            </p>
          )}
          <p className="or-type">Or type the details</p>
          <div className="grid-2">
            <TextField id="clientName" label="Client name" value={draft.clientName} autoComplete="off"
              onChange={(v) => setDraft((d) => ({ ...d, clientName: v }))} error={errors.clientName} />
            <TextField id="clientEmail" label="Client email" type="email" inputMode="email" value={draft.clientEmail} autoComplete="off"
              onChange={(v) => setDraft((d) => ({ ...d, clientEmail: v }))} error={errors.clientEmail} />
            <TextField id="clientCompany" label="Company" optional value={draft.clientCompany} autoComplete="off"
              help="Leave blank for personal-only clients."
              onChange={(v) => setDraft((d) => ({ ...d, clientCompany: v }))} />
            <TextField id="producerEmail" label="Your email" value={producerEmail} readOnly
              help="From your sign-in. Deals and reporting credit you." onChange={() => {}} />
          </div>
          <div className="step-nav">
            <button type="button" className="btn btn-primary" onClick={next}>Next: lines <Icon name="arrowRight" /></button>
            <span className="help">Ctrl Enter</span>
          </div>
        </section>
        )}

        {step === 2 && (
        <section className="card" aria-labelledby="step-2-h">
          <div className="section-head">
            <span className="step" aria-hidden="true">2</span>
            <h2 id="step-2-h" tabIndex={-1}>What does {draft.clientName.trim().split(" ")[0] || "the client"} have?</h2>
          </div>
          <p className="section-sub">Tick every line they carry. A renewal month is enough. You can log a line even if they are happy where they are.</p>
          {errors.lines && <p className="err" role="alert" data-invalid="true" tabIndex={-1}><Icon name="warning" size={16} />{errors.lines}</p>}
          <div className="lobs">
            {LOB_DEFS.map((def) => (
              <LobRow key={def.key} def={def} row={draft.rows[def.key]} errors={errors}
                onChange={(p) => setRow(def.key, p)} carrierKnown={(c) => carrierSet.has(c.toLowerCase().replace(/[^a-z0-9]/g, ""))}
                hasCarrierList={carriers.length > 0}
                isDeal={isDeal(def)} ownerNames={ownerNames} teams={teams} />
            ))}
          </div>
          <datalist id="carrier-list">{carriers.map((c) => <option key={c} value={c} />)}</datalist>
          <div className="step-nav">
            <button type="button" className="btn btn-secondary" onClick={() => goTo(1)}>Back</button>
            <button type="button" className="btn btn-primary" onClick={next}>Next: review <Icon name="arrowRight" /></button>
            <span className="help">Ctrl Enter</span>
          </div>
        </section>
        )}

        {step === 3 && (
        <section className="card" aria-labelledby="step-3-h">
          <div className="section-head">
            <span className="step" aria-hidden="true">3</span>
            <h2 id="step-3-h" tabIndex={-1}>Review and send</h2>
          </div>
          <p className="section-sub">Check the client and the lines, then send. Ctrl Enter sends.</p>
          <dl className="review-client">
            <div><dt>Client</dt><dd>{draft.clientName || "Not set"}</dd></div>
            <div><dt>Email</dt><dd>{draft.clientEmail || "Not set"}</dd></div>
            <div><dt>Company</dt><dd>{draft.clientCompany || "None"}</dd></div>
            <div><dt>HubSpot</dt><dd>{draft.matched && draft.matched.email === draft.clientEmail ? "Existing contact" : "Matched by email when sent"}</dd></div>
          </dl>
          <button type="button" className="btn-quiet" onClick={() => goTo(1)}>Edit client</button>
          <ul className="review-lines">
            {onLines.map((d) => {
              const r = draft.rows[d.key];
              const when = r.dateMode === "exact" ? r.exactDate : r.renewalMonth;
              return (
                <li key={d.key}>
                  <span className="review-lob">{d.isOther ? r.otherLabel.trim() || d.label : d.label}</span>
                  <span className="review-meta">{[r.carrier, when ? `X-date ${when}` : "No X-date", isDeal(d) ? "Deal" : "Task"].filter(Boolean).join(" · ")}</span>
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn-quiet" onClick={() => goTo(2)}>Edit lines</button>
        </section>
        )}
      </div>

      <aside className="rail" aria-label="Call helper and submission">
        <WordsPanel />

        <section className="card" aria-labelledby="sum-h">
          <h2 id="sum-h">This submission</h2>
          <div className="tally" aria-live="polite">
            <div className="tile"><b>{tally.lines}</b><span>Lines logged</span></div>
            <div className={`tile${tally.xdates ? " hot" : ""}`}><b>{tally.xdates}</b><span>X-dates</span></div>
            <div className="tile"><b>{tally.deals}</b><span>Deals</span></div>
            <div className="tile"><b>{tally.tasks}</b><span>Tasks</span></div>
          </div>

          {tally.lines === 0 && !result && !busy && (
            <div className="buddy-note">
              <BrokerBuddy size={44} />
              <p>Nothing logged yet. Tick every line the client carries, even the ones they&apos;re happy with.</p>
            </div>
          )}
          {busy && (
            <div className="buddy-note" role="status">
              <BrokerBuddy size={44} animated />
              <p>Sending to HubSpot. Hang tight.</p>
            </div>
          )}

          <div ref={resultRef} tabIndex={-1} aria-live="polite" style={{ outline: "none" }}>
            {netError && <p className="banner bad" role="alert"><Icon name="warning" size={18} />{netError}</p>}
            {result && <Results result={result} />}
          </div>

          <div className="actions-sticky">
            <div className="btn-row">
              {done ? (
                <button type="button" className="btn btn-primary" onClick={startNew}>
                  <Icon name="refresh" /> Start the next client
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" aria-disabled={busy} aria-describedby="submit-hint">
                  {busy ? <><span className="spinner" aria-hidden="true" /> Sending to HubSpot</> : step === 3 ? <>Send to HubSpot <Icon name="arrowRight" /></> : <>Review and send <Icon name="arrowRight" /></>}
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={copyJson}>
                <Icon name="clipboard" /> Copy as JSON
              </button>
            </div>
            <p className="copy-status" role="status" data-failed={copyMsg?.failed ? "" : undefined}>{copyMsg?.text}</p>
            {!done && (
              <p className="submit-hint" id="submit-hint">
                Commercial lines become deals for you or the producer you pick from that team. Home and Personal Auto go to the personal lines pipeline. A note with the whole list lands on the client&apos;s contact record.
              </p>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap" }}>
              <button type="button" className="btn-quiet" onClick={openJson}>View JSON</button>
              <button type="button" className="btn-quiet" onClick={clearForm}>{confirmClear ? "Click again to clear" : "Clear form"}</button>
            </div>
          </div>
        </section>
      </aside>

      <dialog ref={dialogRef} className="json" aria-labelledby="json-h">
        <div className="dlg-head">
          <h2 id="json-h">Submission JSON</h2>
          <p>Select all and copy, or download the file. Send it to ops if HubSpot was down.</p>
        </div>
        <div className="dlg-body">
          <label htmlFor="json-text" className="sr-only">Submission JSON</label>
          <textarea id="json-text" readOnly value={jsonText} onFocus={(e) => e.currentTarget.select()} />
        </div>
        <div className="dlg-foot">
          <button type="button" className="btn btn-secondary" onClick={downloadJson}><Icon name="download" /> Download .json</button>
          <button type="button" className="btn btn-primary" onClick={() => dialogRef.current?.close()}>Done</button>
        </div>
      </dialog>
    </form>
  );
}

function legacyCopy(text: string): boolean {
  const prev = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    prev?.focus({ preventScroll: true });
  }
}

function TextField(props: {
  id: string; label: string; value: string; onChange: (v: string) => void; error?: string; help?: string;
  optional?: boolean; type?: string; inputMode?: "email" | "decimal" | "text"; readOnly?: boolean; autoComplete?: string; list?: string;
}) {
  const helpId = `${props.id}-help`;
  const errId = `${props.id}-err`;
  const describedBy = [props.help ? helpId : "", props.error ? errId : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}{props.optional && <span className="opt"> (optional)</span>}</label>
      <input id={props.id} className="input" type={props.type ?? "text"} inputMode={props.inputMode} value={props.value}
        readOnly={props.readOnly} autoComplete={props.autoComplete} list={props.list}
        aria-invalid={props.error ? true : undefined} aria-describedby={describedBy}
        onChange={(e) => props.onChange(e.target.value)} />
      {props.help && <p className="help" id={helpId}>{props.help}</p>}
      {props.error && <p className="err" id={errId}><Icon name="warning" size={16} />{props.error}</p>}
    </div>
  );
}

function LobRow({ def, row, onChange, errors, carrierKnown, hasCarrierList, isDeal, ownerNames, teams }: {
  def: LobDef; row: RowState; onChange: (p: Partial<RowState>) => void; errors: Record<string, string>;
  carrierKnown: (c: string) => boolean; hasCarrierList: boolean; isDeal: boolean;
  ownerNames: Record<"PERSONAL" | "GLIF" | "OTHER", string>; teams: TeamOption[] | null;
}) {
  const uid = useId();
  const k = def.key;
  const bodyId = `${uid}-body`;
  const known = row.carrier.trim() ? carrierKnown(row.carrier) : null;
  return (
    <div className="lob" data-on={row.on}>
      <button type="button" className="lob-head" aria-expanded={row.on} aria-controls={bodyId}
        onClick={() => onChange({ on: !row.on })}>
        <span className="tick" aria-hidden="true">{row.on && <Icon name="check" size={16} />}</span>
        <span>
          <span className="lob-title">{def.label}</span>
          <span className="sr-only">{row.on ? ", logged" : ", not logged"}</span>
          <span className="ask"><Icon name="chat" size={16} /><span><span className="sr-only">Ask: </span><q>{def.ask}</q></span></span>
        </span>
        <span className={`route ${isDeal ? "deal" : "task"}`} title={def.flag}>
          {isDeal ? "Creates deal" : "Creates task"}
        </span>
      </button>

      {row.on && (
        <div className="lob-body" id={bodyId}>
          {def.isOther && (
            <TextField id={`${k}-label`} label="What line is it?" value={row.otherLabel}
              help="For example: Surety bond, Umbrella, Cyber." onChange={(v) => onChange({ otherLabel: v })} />
          )}
          <div className="grid-2">
            <div className="field">
              <TextField id={`${k}-carrier`} label="Current carrier" optional value={row.carrier} list="carrier-list"
                onChange={(v) => onChange({ carrier: v })} />
              {isDeal && known === true && <p className="carrier-note ok"><Icon name="check" size={16} />Matches the HubSpot carrier list</p>}
              {isDeal && known === false && hasCarrierList && <p className="carrier-note free"><Icon name="info" size={16} />Not on the list. Saves as free text.</p>}
            </div>
            <div className="field">
              <label htmlFor={`${k}-premium`}>Annual premium <span className="opt">(optional)</span></label>
              <div className="input-prefix">
                <span aria-hidden="true">$</span>
                <input id={`${k}-premium`} className="input num" inputMode="decimal" value={row.premium}
                  onChange={(e) => onChange({ premium: e.target.value.replace(/[^\d.,]/g, "") })} />
              </div>
            </div>
          </div>

          <fieldset className="seg" style={{ display: "grid", gap: 8 }}>
            <legend className="legend">X-date (renewal)</legend>
            <div className="seg" role="radiogroup" aria-label="X-date format">
              {(["month", "exact"] as const).map((m) => (
                <label className="chip" key={m}>
                  <input type="radio" name={`${k}-mode`} checked={row.dateMode === m} onChange={() => onChange({ dateMode: m })} />
                  <span>{m === "month" ? "Month only" : "Exact date"}</span>
                </label>
              ))}
            </div>
            {row.dateMode === "exact" ? (
              <div className="field" style={{ maxWidth: 260 }}>
                <label htmlFor={`${k}-date`} className="sr-only">Policy expiry date</label>
                <input id={`${k}-date`} type="date" className="input num" value={row.exactDate}
                  aria-invalid={errors[`${k}.exactDate`] ? true : undefined}
                  onChange={(e) => onChange({ exactDate: e.target.value })} />
                {errors[`${k}.exactDate`] && <p className="err"><Icon name="warning" size={16} />{errors[`${k}.exactDate`]}</p>}
              </div>
            ) : (
              <div className="months" role="radiogroup" aria-label="Renewal month">
                {MONTHS_SHORT.map((m) => (
                  <label className="chip" key={m}>
                    <input type="radio" name={`${k}-month`} checked={row.renewalMonth === m}
                      onChange={() => onChange({ renewalMonth: m })}
                      onClick={() => row.renewalMonth === m && onChange({ renewalMonth: "" })} />
                    <span>{m}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <fieldset className="seg">
            <legend className="legend">How do they feel about it?</legend>
            {SATISFACTION_OPTIONS.map((s) => (
              <label className="chip" key={s}>
                <input type="radio" name={`${k}-sat`} checked={row.satisfaction === s}
                  onChange={() => onChange({ satisfaction: s })}
                  onClick={() => row.satisfaction === s && onChange({ satisfaction: "" })} />
                <span>{s === "Happy - Logging Only" ? "Happy, logging only" : s}</span>
              </label>
            ))}
          </fieldset>

          <label className="switch">
            <input type="checkbox" role="switch" checked={row.quoteRequested} onChange={(e) => onChange({ quoteRequested: e.target.checked })} />
            <span>They asked for a quote</span>
          </label>

          <FollowUp def={def} row={row} onChange={onChange} errors={errors} ownerNames={ownerNames} teams={teams} />

          <div className="field">
            <label htmlFor={`${k}-notes`}>Notes <span className="opt">(optional)</span></label>
            <textarea id={`${k}-notes`} className="input" value={row.notes} onChange={(e) => onChange({ notes: e.target.value })}
              placeholder="Limits, units, pain points, anything the next person should know" />
          </div>
        </div>
      )}
    </div>
  );
}

function Results({ result }: { result: SubmitResponse }) {
  const created = result.lines.filter((l) => l.status === "created").length;
  const dups = result.lines.filter((l) => l.status === "duplicate").length;
  const failed = result.lines.filter((l) => l.status === "error").length;
  return (
    <div>
      {result.contact ? (
        <p className={`banner ${failed ? "warn" : "ok"}`} role="status">
          {failed ? <Icon name="warning" size={18} /> : <BrokerBuddy size={36} className="buddy-inline" />}
          <span>
            {failed ? `${created} saved, ${failed} failed.` : `Saved to HubSpot.`} {dups ? `${dups} already existed.` : ""}{" "}
            <a href={result.contact.url} target="_blank" rel="noreferrer">Open contact</a>
          </span>
        </p>
      ) : (
        <p className="banner bad" role="alert"><Icon name="warning" size={18} />{result.error ?? "Nothing was saved."}</p>
      )}
      {result.warnings.length > 0 && (
        <ul className="results">{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
      )}
      {result.lines.length > 0 && (
        <ul className="results">
          {result.lines.map((l) => (
            <li key={l.index}>
              <div className="row">
                <strong>{l.lobLabel}</strong>
                <span className={`badge ${l.status}`}>
                  {l.status === "created" ? (l.kind === "deal" ? "Deal created" : "Task created") : l.status === "duplicate" ? "Already exists" : "Failed"}
                </span>
              </div>
              {l.recordUrl && <a href={l.recordUrl} target="_blank" rel="noreferrer">{l.kind === "deal" ? "Open deal" : "Open in HubSpot"}</a>}
              {(l.warnings.length > 0 || l.error) && (
                <ul>
                  {l.error && <li>{l.error}</li>}
                  {l.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FollowUp({ def, row, onChange, errors, ownerNames, teams }: {
  def: LobDef; row: RowState; onChange: (p: Partial<RowState>) => void; errors: Record<string, string>;
  ownerNames: Record<"PERSONAL" | "GLIF" | "OTHER", string>; teams: TeamOption[] | null;
}) {
  const k = def.key;
  const err = errors[`${k}.assignedProducerEmail`];

  // Specialist lines: one owner, no choice.
  if (def.fixedOwner) {
    return (
      <div className="field">
        <span className="legend">Who follows up?</span>
        <p className="help" style={{ margin: 0 }}>
          <Icon name="user" size={16} /> Goes to <strong>{ownerNames[def.fixedOwner]}</strong>
          {def.fixedOwner === "PERSONAL" ? ", who handles personal lines." : ", who handles group and life."}
        </p>
      </div>
    );
  }

  const teamName = def.team ?? row.assignedTeam;
  const team = teams?.find((t) => t.name === teamName);
  const teamsFailed = teams !== null && teams.length === 0;
  const selfLabel = def.team ? "Me" : `Default: ${ownerNames.OTHER}`;
  const assignLabel = def.team && team ? `Hand off to the ${team.label} team` : "Hand off to a team";

  return (
    <fieldset className="seg" style={{ display: "grid", gap: 8 }}>
      <legend className="legend">Who follows up?</legend>
      <div className="seg">
        <label className="chip">
          <input type="radio" name={`${k}-owner`} checked={row.ownerChoice === "self"} onChange={() => onChange({ ownerChoice: "self" })} />
          <span>{selfLabel}</span>
        </label>
        <label className="chip">
          <input type="radio" name={`${k}-owner`} checked={row.ownerChoice === "assign"} onChange={() => onChange({ ownerChoice: "assign" })} />
          <span>{assignLabel}</span>
        </label>
      </div>
      {row.ownerChoice === "assign" && (
        teamsFailed ? (
          <div style={{ maxWidth: 360 }}>
            <TextField id={`${k}-assign`} label="Producer's email" type="email" inputMode="email"
              help="The team list didn't load. Type the producer's email instead."
              value={row.assignedProducerEmail} error={err}
              onChange={(v) => onChange({ assignedProducerEmail: v })} />
          </div>
        ) : (
          <div className="grid-2">
            {!def.team && (
              <div className="field">
                <label htmlFor={`${k}-team`}>Team</label>
                <select id={`${k}-team`} className="input" value={row.assignedTeam}
                  onChange={(e) => onChange({ assignedTeam: e.target.value, assignedProducerEmail: "" })}>
                  <option value="">Choose a team</option>
                  {(teams ?? []).map((t) => <option key={t.name} value={t.name}>{t.label}</option>)}
                </select>
              </div>
            )}
            <div className="field">
              <label htmlFor={`${k}-assign`}>Producer</label>
              <select id={`${k}-assign`} className="input" value={row.assignedProducerEmail}
                disabled={!team} aria-invalid={err ? true : undefined}
                aria-describedby={err ? `${k}-assign-err` : undefined}
                onChange={(e) => onChange({ assignedProducerEmail: e.target.value })}>
                <option value="">{teams === null ? "Loading team" : team ? "Choose a producer" : "Choose a team first"}</option>
                {(team?.members ?? []).map((m) => <option key={m.email} value={m.email}>{m.name}</option>)}
              </select>
              {err && <p className="err" id={`${k}-assign-err`}><Icon name="warning" size={16} />{err}</p>}
            </div>
          </div>
        )
      )}
    </fieldset>
  );
}
