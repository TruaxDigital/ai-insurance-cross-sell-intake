"use client";
import { useEffect, useRef, useState } from "react";
import { BuddyChat, type BuddyRecordContext } from "./BuddyChat";
import { Icon } from "../Icon";

// Broker Buddy docked beside a page (wide screens only). Other components open
// it with askBuddy(): the record goes in as context and the question is
// prefilled, never sent. Below the dock breakpoint, askBuddy() returns false
// and the caller links to /buddy instead.

export const DOCK_QUERY = "(min-width: 1280px)";
const EVENT = "buddy:ask";
const OPEN_KEY = "buddy-dock-open";

type AskDetail = { context: BuddyRecordContext; prompt: string };

/** Sends a question to the dock. Returns false when there is no dock on screen. */
export function askBuddy(detail: AskDetail): boolean {
  if (typeof window === "undefined" || !document.getElementById("buddy-dock") || !window.matchMedia(DOCK_QUERY).matches) return false;
  window.dispatchEvent(new CustomEvent<AskDetail>(EVENT, { detail }));
  return true;
}

/** Puts text in the chat's box the way typing would, so the chat keeps its state and any reply in flight. */
function prefill(box: HTMLTextAreaElement, text: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  set?.call(box, text);
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.focus();
  box.setSelectionRange(text.length, text.length);
}

export function BuddyDock({ firstName, viewAs = null }: { firstName: string | null; viewAs?: { email: string; name: string | null } | null }) {
  const [wide, setWide] = useState(false);
  const [open, setOpen] = useState(true);
  const [context, setContext] = useState<BuddyRecordContext | null>(null);
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const pending = useRef<string | null>(null);
  const focusAfter = useRef<"box" | "opener" | null>(null);

  useEffect(() => {
    const mq = window.matchMedia(DOCK_QUERY);
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    try {
      if (localStorage.getItem(OPEN_KEY) === "0") setOpen(false);
    } catch {}
    const onAsk = (e: Event) => {
      const d = (e as CustomEvent<AskDetail>).detail;
      setContext(d.context);
      pending.current = d.prompt;
      focusAfter.current = "box";
      setOpen(true);
      // If the chat is already open, fill it now. Otherwise the effect below does it after it mounts.
      const box = panel.current?.querySelector<HTMLTextAreaElement>(".chat-form textarea");
      if (box) {
        prefill(box, d.prompt);
        pending.current = null;
        focusAfter.current = null;
      }
    };
    window.addEventListener(EVENT, onAsk);
    return () => {
      mq.removeEventListener("change", sync);
      window.removeEventListener(EVENT, onAsk);
    };
  }, []);

  // Move focus after the panel opens or closes, so keyboard users don't land on the page body.
  useEffect(() => {
    if (focusAfter.current === "opener") opener.current?.focus();
    if (focusAfter.current === "box") {
      const box = panel.current?.querySelector<HTMLTextAreaElement>(".chat-form textarea");
      if (box) {
        if (pending.current) prefill(box, pending.current);
        else box.focus();
      }
      pending.current = null;
    }
    focusAfter.current = null;
  }, [open]);

  function toggle(next: boolean) {
    focusAfter.current = next ? "box" : "opener";
    setOpen(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? "1" : "0");
    } catch {}
  }

  return (
    <aside id="buddy-dock" ref={panel} className="dock" data-open={open || undefined} aria-label="Broker Buddy">
      {!wide ? null : open ? (
        <>
          <div className="dock-head">
            <p className="dock-title">{viewAs ? "Broker Buddy, read only" : "Broker Buddy"}</p>
            {context?.label && <p className="dock-ctx">About: {context.label}</p>}
            <button type="button" className="dock-btn" onClick={() => toggle(false)} aria-label="Hide Broker Buddy" aria-expanded="true" aria-controls="buddy-dock">
              <Icon name="close" size={20} />
            </button>
          </div>
          <BuddyChat key={viewAs?.email ?? "me"} firstName={firstName} context={context} viewAs={viewAs} />
        </>
      ) : (
        <button ref={opener} type="button" className="dock-open" onClick={() => toggle(true)} aria-expanded="false" aria-controls="buddy-dock">
          <Icon name="chat" size={20} />
          <span>Ask Buddy</span>
        </button>
      )}
    </aside>
  );
}
