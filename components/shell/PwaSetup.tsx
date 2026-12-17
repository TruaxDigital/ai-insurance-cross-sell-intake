"use client";

import { useEffect } from "react";
import { captureInstallPrompt, clearInstallPrompt } from "./install";
import { toast } from "./toast";

/**
 * Installable app plumbing: registers the service worker (production only),
 * keeps the install prompt for the "Install app" button, and tells the
 * producer when the connection drops or comes back.
 */
export function PwaSetup() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // No service worker means no offline screen. Everything else still works.
      });
    }
    const onInstalled = () => {
      clearInstallPrompt();
      toast("Producer Portal is installed. Open it from your taskbar, dock or Start menu.");
    };
    const onOffline = () => toast("You're offline. Nothing sends to HubSpot until you reconnect.", { tone: "error" });
    const onOnline = () => toast("Back online.", { tone: "info" });
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);
  return null;
}
