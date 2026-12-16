"use client";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { BrokerBuddy } from "../BrokerBuddy";

type Card = {
  token: string;
  title: string;
  recordName: string;
  link: string;
  lines: { label: string; from: string; to: string }[];
  note?: string;
  status?: "pending" | "saving" | "done" | "failed" | "cancelled";
  message?: string;
};
type Turn = { role: "user" | "assistant"; text: string; error?: boolean; cards?: Card[] };
type Allowance = { used: number; limit: number; deepUsed: number; deepLimit: number };

const STORE = "buddy-chat-v1";
const CARD_STATE: Record<NonNullable<Card["status"]>, string> = { pending: "not confirmed yet", saving: "saving", done: "confirmed and saved", failed: "failed, not saved", cancelled: "cancelled by the producer" };
const STARTERS = [
  "How am I doing against my plan this month?",
  "What should I work on today?",
  "Which X-dates are coming up in the next 60 days?",
  "Which of my deals have gone quiet?",
];
const VIEW_AS_STARTERS = [
  "How are they doing against their plan this month?",
  "What should they work on today?",
  "Which X-dates are coming up in the next 60 days?",
  "Which of their deals have gone quiet?",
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

function ChangeCard({ card, onConfirm, onCancel }: { card: Card; onConfirm: () => void; onCancel: () => void }) {
  const status = card.status ?? "pending";
  return (
    <div className="change" data-status={status} role="group" aria-label={`${card.title}: ${card.recordName}`}>
      <p className="change-title">
        {card.title}: <a href={card.link} target="_blank" rel="noreferrer">{card.recordName}</a>
      </p>
      {card.lines.length > 0 && (
        <ul className="change-lines">
          {card.lines.map((l) => (
            <li key={l.label}>
              <span className="change-label">{l.label}</span> <span className="change-from">{l.from}</span> to <strong>{l.to}</strong>
            </li>
          ))}
        </ul>
      )}
      {card.note && <p className="change-note">{card.note}</p>}
      {status === "pending" || status === "saving" ? (
        <div className="change-actions">
          <button type="button" className="btn btn-primary btn-small" onClick={onConfirm} aria-disabled={status === "saving"}>
            {status === "saving" ? "Saving to HubSpot" : card.note && !card.lines.length ? "Save note" : "Confirm update"}
          </button>
          <button type="button" className="btn-quiet" onClick={onCancel} disabled={status === "saving"}>Cancel</button>
        </div>
      ) : (
        <p className={`change-result ${status}`} role="status">
          {status === "done" ? card.message ?? "Saved in HubSpot." : status === "cancelled" ? "Cancelled. Nothing changed." : card.message}
        </p>
      )}
    </div>
  );
}

/** The record open on screen. Buddy treats "this deal" or "this client" as this record. */
export interface BuddyRecordContext {
  objectType: "deals" | "contacts";
  recordId: string;
  label?: string;
}

export function BuddyChat({
  firstName,
  context = null,
  initialMessage = "",
  viewAs = null,
}: {
  firstName: string | null;
  /** Admin view: the producer being viewed. Buddy is read-only and proposes no changes. */
  viewAs?: { email: string; name: string | null } | null;
  context?: BuddyRecordContext | null;
  /** Prefills the input (for example from a suggestion). Never sent until the producer presses Send. */
  initialMessage?: string;
}) {
  // Each producer viewed gets its own tab history, so chats don't mix.
  const store = viewAs ? `${STORE}:as:${viewAs.email}` : STORE;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState(initialMessage);
  const [deep, setDeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Keep the chat for this browser tab only. Nothing is stored on the server.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(store);
      // A card left mid-save by a reload goes back to pending. The server spends
      // each token once, so pressing Confirm again can't write twice.
      if (saved) setTurns((JSON.parse(saved) as Turn[]).map((t) => (t.cards ? { ...t, cards: t.cards.map((c) => (c.status === "saving" ? { ...c, status: "pending" as const } : c)) } : t)));
    } catch {}
    fetch("/api/buddy").then((r) => (r.ok ? r.json() : null)).then((a) => a && setAllowance(a)).catch(() => undefined);
  }, [store]);
  useEffect(() => {
    try {
      sessionStorage.setItem(store, JSON.stringify(turns.slice(-40)));
    } catch {}
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, store]);

  async function send(message: string) {
    const msg = message.trim();
    if (!msg || sending.current) return;
    sending.current = true;
    // Tell Buddy what happened to its change cards, so it doesn't think a cancelled change is still waiting.
    const history = turns.filter((t) => !t.error).map(({ role, text, cards }) => ({ role, text: cards?.length ? `${text}\n\n[Change cards: ${cards.map((c) => `${c.title} for ${c.recordName}: ${CARD_STATE[c.status ?? "pending"]}`).join("; ")}]`.slice(-8000) : text }));
    setTurns((t) => [...t, { role: "user", text: msg }]);
    setText("");
    setBusy(true);
    try {
      const res = await fetch("/api/buddy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, history, deep, context, as: viewAs?.email ?? null }),
      });
      const body = await res.json().catch(() => ({}));
      if (body.allowance) setAllowance(body.allowance);
      if (!res.ok) throw new Error(body.error || "Buddy couldn't answer. Try again.");
      const cards: Card[] = (body.proposals ?? []).map((c: Card) => ({ ...c, status: "pending" }));
      setTurns((t) => [...t, { role: "assistant", text: body.reply, cards: cards.length ? cards : undefined }]);
    } catch (e) {
      setTurns((t) => [...t, { role: "assistant", text: e instanceof Error ? e.message : "Buddy couldn't answer.", error: true }]);
    } finally {
      sending.current = false;
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  const confirming = useRef(new Set<string>());
  function setCard(token: string, patch: Partial<Card>) {
    setTurns((ts) => ts.map((t) => (t.cards?.some((c) => c.token === token) ? { ...t, cards: t.cards.map((c) => (c.token === token ? { ...c, ...patch } : c)) } : t)));
  }
  async function confirm(card: Card) {
    if (confirming.current.has(card.token)) return;
    confirming.current.add(card.token);
    setCard(card.token, { status: "saving" });
    try {
      const res = await fetch("/api/buddy/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: card.token }) });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setCard(card.token, { status: "done", message: "Already saved in HubSpot." });
        return;
      }
      if (!res.ok || !body.ok) throw new Error(body.error || "HubSpot didn't take the change.");
      setCard(card.token, {
        status: "done",
        message: "Saved in HubSpot, with a note on the record.",
      });
    } catch (e) {
      setCard(card.token, { status: "failed", message: e instanceof Error ? e.message : "HubSpot didn't take the change." });
    } finally {
      confirming.current.delete(card.token);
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
            <p className="chat-hello">
              {viewAs
                ? `You're viewing as ${viewAs.name ?? viewAs.email}. Ask about their plan, deals or clients. In this view I only look things up and change nothing.`
                : `Hi${firstName ? ` ${firstName}` : ""}. Ask me about your plan, your deals or a client. I work only with your own HubSpot records, and I change nothing until you confirm.`}
            </p>
            <div className="starters">
              {(viewAs ? VIEW_AS_STARTERS : STARTERS).map((s) => (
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
              {t.cards?.map((c) => (
                <ChangeCard key={c.token} card={c} onConfirm={() => confirm(c)} onCancel={() => setCard(c.token, { status: "cancelled" })} />
              ))}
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
          {left != null ? `${left} messages left today. ` : ""}Buddy can make mistakes. Changes save to HubSpot only when you press Confirm. Chats aren&apos;t saved.
        </p>
      </form>
    </section>
  );
}
