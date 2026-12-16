"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";

// Find the client in HubSpot instead of typing them in. Read-only: picking a
// contact fills name, email and company, and the intake then matches that
// contact by email, so nobody gets duplicated. Empty box shows the producer's
// recent contacts. If HubSpot is slow or down, typing the details still works.

export interface PickedContact {
  id: string;
  name: string;
  email: string;
  company: string;
}

type Mode = "recent" | "search";

export function ClientSearch({ onPick, inputId }: { onPick: (c: PickedContact) => void; inputId?: string }) {
  const uid = useId();
  const listId = `${uid}-list`;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("recent");
  const [items, setItems] = useState<PickedContact[]>([]);
  const [recent, setRecent] = useState<PickedContact[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [down, setDown] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  // Recent contacts load once, the first time the box opens.
  useEffect(() => {
    if (!open || recent) return;
    fetch("/api/contacts")
      .then((r) => (r.ok ? r.json() : { contacts: [], unavailable: true }))
      .then((d) => {
        setRecent(d.contacts ?? []);
        if (d.unavailable) setDown(true);
      })
      .catch(() => {
        setRecent([]);
        setDown(true);
      });
  }, [open, recent]);

  // Search as you type, 250ms after the last key. Late answers are ignored.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setMode("recent");
      setLoading(false);
      return;
    }
    setMode("search");
    setLoading(true);
    const n = ++seq.current;
    const t = window.setTimeout(() => {
      fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: term }),
      })
        .then((r) => (r.ok ? r.json() : { contacts: [], unavailable: true }))
        .then((d) => {
          if (n !== seq.current) return;
          setItems(d.contacts ?? []);
          setDown(!!d.unavailable);
        })
        .catch(() => n === seq.current && (setItems([]), setDown(true)))
        .finally(() => n === seq.current && setLoading(false));
    }, 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const list = mode === "recent" ? recent ?? [] : items;
  useEffect(() => setActive(list.length ? 0 : -1), [mode, items, recent]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close when focus or a click leaves the box.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  function pick(c: PickedContact) {
    onPick(c);
    setQ("");
    setOpen(false);
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(list.length ? 0 : -1);
      } else {
        setActive((i) => Math.min(list.length - 1, i + 1));
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (list.length ? Math.max(0, i - 1) : -1));
    } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      // Enter in the search box never sends the form. It picks the highlighted
      // contact, and only once the list matches what was typed.
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      if (open && !loading && active >= 0 && list[active]) pick(list[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  const status = loading
    ? "Searching HubSpot"
    : down
      ? "HubSpot search isn't available right now. Type the details below."
      : mode === "search"
        ? items.length ? `${items.length} matching contacts` : "No match in your HubSpot contacts. Type the details below to add them."
        : recent === null ? "Loading your recent contacts" : recent.length ? "Your recent contacts" : "No recent contacts yet. Type a name or email to search.";

  return (
    <div className="csearch" ref={box} onBlur={(e) => !box.current?.contains(e.relatedTarget as Node) && setOpen(false)}>
      <label htmlFor={inputId ?? `${uid}-q`}>Find your client in HubSpot</label>
      <div className="csearch-in">
        <Icon name="search" size={20} />
        <input
          id={inputId ?? `${uid}-q`}
          className="input"
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${uid}-o${active}` : undefined}
          aria-describedby={`${uid}-st`}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search your contacts by name, email or company"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
        />
      </div>
      <p id={`${uid}-st`} className="sr-only" aria-live="polite">{open ? status : ""}</p>
      {open && (
        <div className="csearch-pop">
          <p className="csearch-head" aria-hidden="true">{status}</p>
          <ul id={listId} role="listbox" aria-label={mode === "recent" ? "Your recent contacts" : "Matching contacts"}>
            {list.map((c, i) => (
              <li
                key={c.id}
                id={`${uid}-o${i}`}
                role="option"
                aria-selected={i === active}
                className="csearch-opt"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
                onPointerMove={() => setActive(i)}
              >
                <span className="csearch-name">{c.name}</span>
                <span className="csearch-meta">{[c.email, c.company].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
