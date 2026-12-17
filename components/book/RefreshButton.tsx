"use client";
import { useState } from "react";
import { toastAfterReload } from "../shell/toast";

export function RefreshButton({ as }: { as?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [msg, setMsg] = useState("");
  async function go() {
    if (state === "busy") return;
    setState("busy");
    setMsg("");
    try {
      const res = await fetch("/api/book/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ as }) });
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error(body.error || "Refresh failed");
      if (body.skipped) {
        setState("idle");
        setMsg("Refreshed in the last 5 minutes. You're seeing that version.");
        return;
      }
      toastAfterReload("Scorecard refreshed from HubSpot.");
      window.location.reload();
    } catch (e) {
      setState("error");
      setMsg(e instanceof Error ? e.message : "Refresh failed");
      return;
    }
  }
  return (
    <div className="refresh">
      <button type="button" className="btn btn-secondary btn-small" onClick={go} aria-disabled={state === "busy"}>
        {state === "busy" ? "Refreshing from HubSpot" : "Refresh from HubSpot"}
      </button>
      <p className="help" role="status">{msg}</p>
    </div>
  );
}
