"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ClientSearch, type PickedContact } from "../ClientSearch";
import { Icon } from "../Icon";
import { requiredFiles, validate, visibleNames, type FormField, type ServiceForm as Schema, type Values } from "@/lib/service/form";

// The Producer Service Request form, rendered from HubSpot's live definition.
// Same questions and show/hide rules as the shared form link; answers we can
// read from HubSpot come filled in. Sending submits that same HubSpot form.

const CLIENT = new Set(["firstname", "lastname", "email", "phone", "company_name"]);
const TEAM = new Set(["account_executive", "account_representative"]);
const EXEC_KEY = "service.executive";
// Request answers in the order a producer thinks about them: what, which policy, then the story.
const ORDER = ["request_type", "ticket_type_policy_change", "ticket_type_document_required", "ticket_type_billing_issue", "ticket_type_other",
  "effective_date_of_change_endorsements", "cancellation_date", "policy_type", "line_of_business_personal", "line_of_business_commercial",
  "line_of_business_surety", "policy_number", "insurance_company", "additional_ticket_details"];
const rank = (n: string) => ORDER.indexOf(n) + 1 || ORDER.length + 1;

/** HubSpot's labels read "Please select a Request Type". Show "Request type". */
export function shortLabel(label: string): string {
  const t = label.replace(/^please\s+(select|enter|provide)\s+(an?|your)?\s*/i, "").replace(/[:*]\s*$/, "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : label;
}

type Source = { kind: "contact" | "deal"; id: string; name: string } | null;

function Field({ f, value, error, onChange }: { f: FormField; value: string; error?: string; onChange: (v: string) => void }) {
  const id = `svc-${f.name}`;
  const errId = `${id}-err`;
  const common = {
    id,
    name: f.name,
    className: "input",
    value,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errId : undefined,
    "aria-required": f.required || undefined,
  } as const;
  const label = (
    <label htmlFor={id}>
      {shortLabel(f.label || f.name)}
      {!f.required && <span className="opt"> (optional)</span>}
    </label>
  );
  let control;
  if (f.type === "dropdownSelect" || f.type === "radio" || (f.options.length > 0 && f.type !== "multipleCheckboxes")) {
    control = (
      <select {...common} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose one</option>
        {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  } else if (f.type === "textarea") {
    control = <textarea {...common} rows={4} onChange={(e) => onChange(e.target.value)} />;
  } else if (f.type === "date") {
    control = <input {...common} type="date" onChange={(e) => onChange(e.target.value)} />;
  } else {
    const type = f.type === "email" ? "email" : f.type === "phoneNumber" ? "tel" : "text";
    control = <input {...common} type={type} autoComplete="off" inputMode={type === "text" ? undefined : type} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div className={`field${f.type === "textarea" ? " wide" : ""}`} data-invalid={error ? "true" : undefined}>
      {label}
      {control}
      {error && <p className="err" id={errId}><Icon name="warning" size={16} />{error}</p>}
    </div>
  );
}

export function ServiceForm({ form, initial, source: initialSource, note: initialNote, myExecutive }: {
  form: Schema;
  initial: Values;
  source: Source;
  note: string | null;
  myExecutive: string;
}) {
  const [values, setValues] = useState<Values>(() => ({ ...initial, ...(myExecutive ? { account_executive: myExecutive } : {}) }));
  const [source, setSource] = useState<Source>(initialSource);
  const [note, setNote] = useState<string | null>(initialNote);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  // No name match in HubSpot: reuse the account executive the producer picked last time.
  useEffect(() => {
    if (myExecutive) return;
    const saved = window.localStorage.getItem(EXEC_KEY);
    const ok = form.fields.find((f) => f.name === "account_executive")?.options.some((o) => o.value === saved);
    if (saved && ok) setValues((v) => (v.account_executive ? v : { ...v, account_executive: saved }));
  }, [form, myExecutive]);

  const shown = useMemo(() => visibleNames(form, values), [form, values]);
  const files = useMemo(() => requiredFiles(form, values), [form, values]);
  const visible = form.fields.filter((f) => shown.has(f.name) && f.type !== "file" && f.type !== "hidden");
  const groups = [
    { key: "client", title: "Client", fields: visible.filter((f) => CLIENT.has(f.name) || f.objectTypeId === "0-1") },
    { key: "request", title: "Request", fields: visible.filter((f) => !CLIENT.has(f.name) && f.objectTypeId !== "0-1" && !TEAM.has(f.name)).sort((a, b) => rank(a.name) - rank(b.name)) },
    { key: "team", title: "Who's asking", fields: visible.filter((f) => TEAM.has(f.name)) },
  ];

  const set = (name: string, v: string) => {
    setValues((prev) => ({ ...prev, [name]: v }));
    if (errors[name]) setErrors((e) => { const n = { ...e }; delete n[name]; return n; });
    if (name === "account_executive" && !myExecutive && v) window.localStorage.setItem(EXEC_KEY, v);
  };

  async function pick(c: PickedContact) {
    setNote(null);
    try {
      const r = await fetch(`/api/service?contact=${encodeURIComponent(c.id)}`);
      const d = r.ok ? await r.json() : null;
      const [first, ...rest] = c.name.split(" ");
      const fallback: Values = { firstname: first ?? "", lastname: rest.join(" "), email: c.email, ...(c.company ? { company_name: c.company } : {}) };
      if (d?.note) {
        // The server filled nothing; say so and leave the answers as they were.
        setNote(d.note);
        setSource(null);
        return;
      }
      setValues((v) => ({ ...v, ...fallback, ...(d?.values ?? {}) }));
      setSource(d?.source ?? { kind: "contact", id: c.id, name: c.name });
    } catch {
      setNote("HubSpot didn't answer, so only the name and email were filled in.");
    }
  }

  function focusFirstError(errs: Record<string, string>) {
    const first = form.fields.find((f) => errs[f.name]);
    if (first) requestAnimationFrame(() => document.getElementById(`svc-${first.name}`)?.focus());
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFailure(null);
    const errs = validate(form, values);
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstError(errs);
    setBusy(true);
    try {
      const r = await fetch("/api/service", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ values }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) {
        setSent(true);
        requestAnimationFrame(() => doneRef.current?.focus());
      } else {
        if (d.fieldErrors) {
          setErrors(d.fieldErrors);
          focusFirstError(d.fieldErrors);
        }
        setFailure(d.error || `The service desk didn't accept it (${r.status}).`);
      }
    } catch {
      setFailure("Couldn't reach the app. Check your connection and send again. Your answers are still here.");
    } finally {
      setBusy(false);
    }
  }

  function startNew() {
    setValues(myExecutive ? { account_executive: myExecutive } : { account_executive: values.account_executive ?? "" });
    setSource(null);
    setNote(null);
    setErrors({});
    setSent(false);
    window.history.replaceState(null, "", "/service");
    requestAnimationFrame(() => document.getElementById("svc-client-search")?.focus());
  }

  if (sent) {
    return (
      <div className="svc-done" role="status">
        <h3 ref={doneRef} tabIndex={-1}><Icon name="check" /> Sent to the service desk</h3>
        <p>HubSpot routes it to the right person now. It shows under My tickets once HubSpot files it, usually within a minute. Refresh to see it.</p>
        {files.length > 0 && (
          <p className="banner warn"><Icon name="info" size={18} /> Attach the {files.map((f) => f.label.replace(/^Upload\s+/i, "")).join(" and ")} on the ticket in HubSpot. The service team needs it to finish the request.</p>
        )}
        <div className="step-nav">
          <a className="btn btn-secondary" href="/service">See my tickets</a>
          <button type="button" className="btn btn-primary" onClick={startNew}>Send another</button>
        </div>
      </div>
    );
  }

  return (
    <form ref={formRef} className="svc-form" onSubmit={submit} noValidate>
      <ClientSearch onPick={pick} inputId="svc-client-search" />
      {source && (
        <p className="matched" role="status">
          <Icon name="check" size={16} /> Filled from {source.kind === "deal" ? "deal" : "contact"} {source.name}. Check the answers before you send.
        </p>
      )}
      {note && <p className="banner warn" role="status"><Icon name="info" size={18} /> {note}</p>}

      {groups.map((g) => g.fields.length > 0 && (
        <fieldset key={g.key} className="svc-group">
          <legend>{g.title}</legend>
          <div className="grid-2">
            {g.fields.map((f) => <Field key={f.name} f={f} value={values[f.name] ?? ""} error={errors[f.name]} onChange={(v) => set(f.name, v)} />)}
          </div>
        </fieldset>
      ))}

      {files.length > 0 && (
        <p className="banner warn"><Icon name="info" size={18} /> This request needs the {files.map((f) => f.label.replace(/^Upload\s+/i, "")).join(" and ")}. Send the ticket here, then attach the file on the ticket in HubSpot.</p>
      )}
      {failure && <p className="banner bad" role="alert"><Icon name="warning" size={18} /> {failure}</p>}

      <div className="step-nav">
        <span className="help">Documents can be attached on the ticket in HubSpot after you send.</span>
        <button type="submit" className="btn btn-primary" aria-disabled={busy}>
          {busy ? "Sending" : "Send to service"} <Icon name="arrowRight" />
        </button>
      </div>
    </form>
  );
}
