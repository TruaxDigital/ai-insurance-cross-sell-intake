"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "../Icon";
import { canInstall, canInstallServer, promptInstall, subscribeInstall } from "./install";

/** Shows only when the browser says the portal can be installed (Chrome, Edge). */
export function InstallButton({ className }: { className?: string }) {
  const ready = useSyncExternalStore(subscribeInstall, canInstall, canInstallServer);
  if (!ready) return null;
  return (
    <button type="button" className={className} onClick={() => void promptInstall()}>
      <Icon name="download" size={18} />
      <span>Install app</span>
    </button>
  );
}
