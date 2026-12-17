// Toasts: call toast("Saved") from any client component. One <Toaster /> in the
// root layout shows them. No client names in toast text: keep it about the action.

export type ToastTone = "ok" | "info" | "error";
export interface ToastInput {
  message: string;
  tone?: ToastTone;
  /** Milliseconds on screen. Errors stay until closed. */
  duration?: number;
}

export const TOAST_EVENT = "portal:toast";
const NEXT_KEY = "portal:toast-next";

export function toast(message: string, opts: Omit<ToastInput, "message"> = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ToastInput>(TOAST_EVENT, { detail: { message, ...opts } }));
}

/** Shows the toast on the next page load, for actions that end in a reload. */
export function toastAfterReload(message: string, opts: Omit<ToastInput, "message"> = {}) {
  try {
    sessionStorage.setItem(NEXT_KEY, JSON.stringify({ message, ...opts }));
  } catch {
    // Private mode or storage off: skip the toast, the action still worked.
  }
}

export function takeQueuedToast(): ToastInput | null {
  try {
    const raw = sessionStorage.getItem(NEXT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(NEXT_KEY);
    const t = JSON.parse(raw) as ToastInput;
    return typeof t?.message === "string" ? t : null;
  } catch {
    return null;
  }
}
