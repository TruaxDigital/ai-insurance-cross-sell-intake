// Desktop app install state. Chrome and Edge fire beforeinstallprompt when the
// portal can be installed; we hold it so our own "Install app" button can use it.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function captureInstallPrompt(e: Event) {
  e.preventDefault();
  deferred = e as InstallPromptEvent;
  emit();
}

export function clearInstallPrompt() {
  deferred = null;
  emit();
}

export const subscribeInstall = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
export const canInstall = () => deferred !== null;
export const canInstallServer = () => false;

/** True when the portal is running as an installed app window. */
export function isStandalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const e = deferred;
  if (!e) return "unavailable";
  await e.prompt();
  const { outcome } = await e.userChoice;
  // A prompt event works once. Chrome sends a new one if the person can still install.
  clearInstallPrompt();
  return outcome;
}
