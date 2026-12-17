"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "../Icon";
import { NAV, type NavKey } from "./nav";
import { withAs } from "./viewAs";
import { canInstall, canInstallServer, promptInstall, subscribeInstall } from "./install";

const DIALOG_ID = "cmdbar";

interface Command {
  id: string;
  group: "Go to" | "Account";
  label: string;
  /** Empty for actions that run in place, like installing the app. */
  href: string;
  icon: string;
  keywords: string;
  /** Second key of the "G then key" shortcut. */
  chord?: string;
}

/** G then a letter jumps to a page. Letters follow the label where they can. */
export const CHORDS: Record<NavKey, string> = { today: "t", intake: "i", book: "b", service: "s", buddy: "a", report: "r" };

const COMMANDS: Command[] = [
  ...NAV.map((n) => ({ id: n.key, group: "Go to" as const, label: n.label, href: n.href, icon: n.icon, keywords: n.keywords, chord: CHORDS[n.key] })),
  { id: "install", group: "Account", label: "Install the desktop app", href: "", icon: "download", keywords: "install app desktop taskbar dock pwa window" },
  { id: "signout", group: "Account", label: "Sign out", href: "/api/auth/signout", icon: "logout", keywords: "log out leave" },
];

/** Typing in a field must never trigger a shortcut. */
function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

function openBar() {
  const d = document.getElementById(DIALOG_ID) as HTMLDialogElement | null;
  if (d && !d.open) d.showModal();
}

function isMac() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

/** Search button that opens the command bar. Shown in the sidebar and the tablet bar. */
export function CommandBarButton({ className, compact }: { className?: string; compact?: boolean }) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(isMac()), []);
  return (
    <button type="button" className={className} onClick={openBar} aria-haspopup="dialog" aria-controls={DIALOG_ID}>
      <Icon name="search" size={compact ? 20 : 16} />
      {compact ? <span className="sr-only">Search and jump to</span> : <span>Search or jump to</span>}
      {!compact && <kbd aria-hidden="true">{mac ? "⌘K" : "Ctrl K"}</kbd>}
    </button>
  );
}

/**
 * Ctrl K (Cmd K on Mac) command bar. Native modal <dialog> for focus, Esc and
 * backdrop handling; a combobox + listbox inside for type-to-filter.
 */
/** `as`: the producer an admin is viewing, kept on Today, My book and Scout. */
export function CommandBar({ as = null }: { as?: string | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const router = useRouter();
  const installable = useSyncExternalStore(subscribeInstall, canInstall, canInstallServer);

  const results = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const all = COMMANDS.filter((c) => c.id !== "install" || installable);
    if (!terms.length) return all;
    return all.filter((c) => {
      const hay = `${c.label} ${c.keywords}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [q, installable]);

  useEffect(() => {
    // "G then T" style jumps, like Gmail and Linear. The G waits one second for its letter.
    let gAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const d = ref.current;
        if (!d) return;
        if (d.open) d.close();
        else d.showModal();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target) || ref.current?.open) return;
      if (document.querySelector("dialog[open]")) return;
      const k = e.key.toLowerCase();
      if (k === "/") {
        e.preventDefault();
        ref.current?.showModal();
        return;
      }
      if (gAt && Date.now() - gAt < 1000) {
        gAt = 0;
        const hit = NAV.find((n) => CHORDS[n.key] === k);
        if (hit) {
          e.preventDefault();
          router.push(withAs(hit.href, as));
        }
        return;
      }
      gAt = k === "g" ? Date.now() : 0;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, as]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const reset = () => { setQ(""); setActive(0); };
    // Light dismiss where closedby="any" isn't supported yet (Safari): a click on the backdrop lands on the dialog itself.
    const onClick = (e: MouseEvent) => { if (e.target === d) d.close(); };
    d.addEventListener("close", reset);
    d.addEventListener("click", onClick);
    return () => { d.removeEventListener("close", reset); d.removeEventListener("click", onClick); };
  }, []);

  useEffect(() => { setActive(0); }, [q]);

  const go = (c: Command | undefined) => {
    if (!c) return;
    ref.current?.close();
    if (c.id === "install") void promptInstall();
    // Sign out is an auth route, so it needs a full page load. Pages switch in place.
    else if (c.href.startsWith("/api/")) window.location.assign(c.href);
    else router.push(withAs(c.href, as));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(results.length - 1); }
    else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); go(results[active]); }
  };

  const optId = (i: number) => `${listId}-opt-${i}`;
  let lastGroup = "";

  return (
    <dialog id={DIALOG_ID} ref={ref} className="cmdbar" aria-label="Search and jump to" {...{ closedby: "any" }}>
      <div className="cmd-in">
        <Icon name="search" />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results.length ? optId(active) : undefined}
          aria-label="Type a page or action"
          placeholder="Type a page or action"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck={false}
        />
        <kbd aria-hidden="true">Esc</kbd>
      </div>
      <ul id={listId} role="listbox" aria-label="Results" className="cmd-list">
        {results.length === 0 && <li className="cmd-empty" role="presentation">Nothing matches &ldquo;{q}&rdquo;.</li>}
        {results.map((c, i) => {
          const head = c.group !== lastGroup ? c.group : null;
          lastGroup = c.group;
          return (
            <li key={c.id} role="presentation">
              {head && <div className="cmd-group" aria-hidden="true">{head}</div>}
              <div
                id={optId(i)}
                role="option"
                aria-selected={i === active}
                className="cmd-item"
                onMouseMove={() => setActive(i)}
                onClick={() => go(c)}
              >
                <Icon name={c.icon} />
                <span>{c.label}</span>
                {i === active ? <kbd aria-hidden="true">Enter</kbd> : c.chord ? <span className="cmd-chord" aria-hidden="true"><kbd>G</kbd><kbd>{c.chord.toUpperCase()}</kbd></span> : null}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="cmd-foot" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> move</span>
        <span><kbd>Enter</kbd> open</span>
        <span><kbd>Esc</kbd> close</span>
        <span className="cmd-foot-tip"><kbd>G</kbd> then a letter jumps from any page</span>
      </div>
    </dialog>
  );
}
