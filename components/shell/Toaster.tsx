"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { TOAST_EVENT, takeQueuedToast, type ToastInput } from "./toast";

interface Item extends Required<Pick<ToastInput, "message" | "tone">> {
  id: number;
  duration: number;
  leaving?: boolean;
}

const MAX = 3;
const ICON = { ok: "check", info: "info", error: "warning" } as const;

/**
 * Bottom toasts. Polite live region for confirmations, assertive for errors.
 * Timers pause while the pointer is over the stack and while the tab is hidden.
 */
export function Toaster() {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, { left: number; started: number; handle?: number }>());
  const paused = useRef(false);

  const remove = useCallback((id: number) => {
    timers.current.delete(id);
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    window.setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 160);
  }, []);

  const arm = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (!t || paused.current) return;
    t.started = Date.now();
    t.handle = window.setTimeout(() => remove(id), t.left);
  }, [remove]);

  const pauseAll = useCallback(() => {
    paused.current = true;
    for (const t of timers.current.values()) {
      if (t.handle) { window.clearTimeout(t.handle); t.handle = undefined; t.left = Math.max(800, t.left - (Date.now() - t.started)); }
    }
  }, []);
  const resumeAll = useCallback(() => {
    paused.current = false;
    for (const id of timers.current.keys()) arm(id);
  }, [arm]);

  const push = useCallback((t: ToastInput) => {
    const tone = t.tone ?? "ok";
    const id = ++seq.current;
    const duration = t.duration ?? (tone === "error" ? 0 : 4000);
    setItems((xs) => [...xs.slice(-(MAX - 1)), { id, message: t.message, tone, duration }]);
    if (duration > 0) {
      timers.current.set(id, { left: duration, started: Date.now() });
      arm(id);
    }
  }, [arm]);

  useEffect(() => {
    const onToast = (e: Event) => push((e as CustomEvent<ToastInput>).detail);
    const onVis = () => (document.hidden ? pauseAll() : resumeAll());
    window.addEventListener(TOAST_EVENT, onToast);
    document.addEventListener("visibilitychange", onVis);
    const queued = takeQueuedToast();
    if (queued) push(queued);
    return () => { window.removeEventListener(TOAST_EVENT, onToast); document.removeEventListener("visibilitychange", onVis); };
  }, [push, pauseAll, resumeAll]);

  return (
    <div className="toasts" onPointerEnter={pauseAll} onPointerLeave={resumeAll}>
      <div role="status" aria-live="polite" className="toast-region">
        {items.filter((t) => t.tone !== "error").map((t) => <Toast key={t.id} t={t} onClose={remove} />)}
      </div>
      <div role="alert" aria-live="assertive" className="toast-region">
        {items.filter((t) => t.tone === "error").map((t) => <Toast key={t.id} t={t} onClose={remove} />)}
      </div>
    </div>
  );
}

function Toast({ t, onClose }: { t: Item; onClose: (id: number) => void }) {
  return (
    <div className="toast" data-tone={t.tone} data-leaving={t.leaving || undefined}>
      <span className="toast-icon" aria-hidden="true"><Icon name={ICON[t.tone]} size={18} /></span>
      <p>{t.message}</p>
      <button type="button" className="toast-x" onClick={() => onClose(t.id)} aria-label="Dismiss">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
