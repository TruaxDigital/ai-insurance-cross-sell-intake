"use client";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { BrokerBuddy } from "../BrokerBuddy";

type Turn = { role: "user" | "assistant"; text: string; error?: boolean };
type Allowance = { used: number; limit: number; deepUsed: number; deepLimit: number };

const STORE = "buddy-chat-v1";
const STARTERS = [
  "How am I doing against my plan this month?",
  "What should I work on today?",
  "Which X-dates are coming up in the next 60 days?",
  "Which of my deals have gone quiet?",
];

/** Tiny, safe Markdown: HubSpot links, bold, bullets, paragraphs. No HTML is ever injected. */
const HUBSPOT = "https://app.hubspot.com/";
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    // Links to anything but HubSpot show as plain text, so a note can't plant a phishing link.
    if (m[1] && m[2].startsWith(HUBSPOT)) out.push(<a key={`${key}-${i++}`} href={m[2]} target="_blank" rel="noreferrer">{m[1]}</a>);
    else if (m[1]) out.push(`${m[1]} (${m[2]})`);
    else out.push(<strong key={`${key}-${i++}`}>{m[3]}</strong>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Markdown({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, bi) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*([-*]|\d+\.)\s+/.test(l))) {
          const ordered = /^\s*\d+\./.test(lines[0]);
          const items = lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*([-*]|\d+\.)\s+/, ""), `${bi}-${li}`)}</li>);
          return ordered ? <ol key={bi}>{items}</ol> : <ul key={bi}>{items}</ul>;
        }
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l.replace(/^#+\s*/, ""), `${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}

export function BuddyChat({ firstName }: { firstName: string | null }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [deep, setDeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Keep the chat for this browser tab only. Nothing is stored on the server.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORE);
      if (saved) setTurns(JSON.parse(saved));
    } catch {}
    fetch("/api/buddy").then((r) => (r.ok ? r.json() : null)).then((a) => a && setAllowance(a)).catch(() => undefined);
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-40)));
    } catch {}
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  async function send(message: string) {
    const msg = message.trim();
    if (!msg || sending.current) return;
    sending.current = true;
    const history = turns.filter((t) => !t.error).map(({ role, text }) => ({ role, text }));
    setTurns((t) => [...t, { role: "user", text: msg }]);
    setText("");
    setBusy(true);
    try {
      const res = await fetch("/api/buddy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, history, deep }),
      });
      const body = await res.json().catch(() => ({}));
      if (body.allowance) setAllowance(body.allowance);
      if (!res.ok) throw new Error(body.error || "Buddy couldn't answer. Try again.");
      setTurns((t) => [...t, { role: "assistant", text: body.reply }]);
    } catch (e) {
      setTurns((t) => [...t, { role: "assistant", text: e instanceof Error ? e.message : "Buddy couldn't answer.", error: true }]);
    } finally {
      sending.current = false;
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function clear() {
    setTurns([]);
    inputRef.current?.focus();
  }

  const left = allowance ? Math.max(0, allowance.limit - allowance.used) : null;
  const deepLeft = allowance ? Math.max(0, allowance.deepLimit - allowance.deepUsed) : null;

  return (
    <section className="card chat" aria-label="Chat with Broker Buddy">
      <div className="chat-log" ref={logRef} aria-live="polite" aria-busy={busy}>
        {turns.length === 0 && (
          <div className="chat-empty">
            <BrokerBuddy size={96} animated />
            <p className="chat-hello">Hi{firstName ? ` ${firstName}` : ""}. Ask me about your plan, your deals or a client. I only read your own HubSpot records.</p>
            <div className="starters">
              {STARTERS.map((s) => (
                <button key={s} type="button" className="starter" onClick={() => send(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`turn ${t.role}${t.error ? " error" : ""}`}>
            {t.role === "assistant" && <BrokerBuddy size={32} className="turn-avatar" />}
            <div className="bubble">
              <span className="sr-only">{t.role === "user" ? "You said" : "Buddy said"}</span>
              {t.role === "assistant" && !t.error ? <Markdown text={t.text} /> : <p>{t.text}</p>}
            </div>
          </div>
        ))}
        {busy && (
          <div className="turn assistant">
            <BrokerBuddy size={32} animated className="turn-avatar" />
            <div className="bubble thinking"><p>Checking HubSpot</p></div>
          </div>
        )}
      </div>

      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <label htmlFor="buddy-input" className="sr-only">Message Buddy</label>
        <textarea
          id="buddy-input"
          ref={inputRef}
          className="input"
          rows={2}
          maxLength={2000}
          value={text}
          placeholder="Ask Buddy. Enter sends, Shift+Enter adds a line."
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        <div className="chat-actions">
          <label className="switch">
            <input type="checkbox" role="switch" checked={deep} onChange={(e) => setDeep(e.target.checked)} />
            <span>Deep analysis{deepLeft != null ? ` (${deepLeft} left today)` : ""}</span>
          </label>
          <div className="chat-buttons">
            {turns.length > 0 && <button type="button" className="btn-quiet" onClick={clear}>New chat</button>}
            <button type="submit" className="btn btn-primary btn-small" aria-disabled={busy || !text.trim()}>
              {busy ? "Sending" : "Send"}
            </button>
          </div>
        </div>
        <p className="help">
          {left != null ? `${left} messages left today. ` : ""}Buddy reads HubSpot and can make mistakes. Check the record before you act. Chats aren&apos;t saved.
        </p>
      </form>
    </section>
  );
}
