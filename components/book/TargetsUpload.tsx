"use client";
import { useState } from "react";

export function TargetsUpload({ header }: { header: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; lines: string[] } | null>(null);

  async function onFile(f: File | undefined) {
    if (f) setText(await f.text());
  }
  async function save() {
    if (busy || !text.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/book/targets", { method: "POST", headers: { "Content-Type": "text/csv" }, body: text });
      const body = await res.json();
      if (body.ok) {
        setResult({ ok: true, lines: [`Saved ${body.saved} rows for ${body.producers} producers.`] });
        setTimeout(() => window.location.reload(), 800);
      } else setResult({ ok: false, lines: body.errors ?? [body.error ?? "Upload failed"] });
    } catch {
      setResult({ ok: false, lines: ["Upload failed. Check your connection and try again."] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="up">
      <h2 id="up">Upload targets</h2>
      <p className="help">First row: <code>{header}</code>. Month looks like 2027-01. Nothing saves unless every row is valid.</p>
      <div className="field" style={{ margin: "12px 0" }}>
        <label htmlFor="csvfile">CSV file</label>
        <input id="csvfile" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      <div className="field">
        <label htmlFor="csvtext">Or paste the rows</label>
        <textarea id="csvtext" className="input csv-box" value={text} onChange={(e) => setText(e.target.value)} placeholder={`${header}\nproducer@getcertain.ca,2027-01,152000,25000,2,8`} />
      </div>
      <div style={{ marginTop: 12 }}>
        <button type="button" className="btn btn-primary btn-small" onClick={save} aria-disabled={busy || !text.trim()}>
          {busy ? "Saving" : "Save targets"}
        </button>
      </div>
      {result && (
        <div className={`banner ${result.ok ? "ok" : "bad"}`} role={result.ok ? "status" : "alert"} style={{ marginTop: 12, display: "block" }}>
          {result.lines.slice(0, 20).map((l) => <div key={l}>{l}</div>)}
          {result.lines.length > 20 && <div>And {result.lines.length - 20} more.</div>}
        </div>
      )}
    </section>
  );
}
