"use client";

import { useCallback, useEffect, useState } from "react";
import type { checks } from "@/lib/server/coach-status";

export default function CoachStatusPage() {
  const [rows, setRows] = useState<ReturnType<typeof checks>>([]);
  const [message, show] = useState("Checking access…");
  const [busy, setBusy] = useState(true);
  const load = useCallback(async (test: boolean) => {
    setBusy(true);
    show(test ? "Asking one short question…" : "Checking access…");
    try {
      const response = await fetch("/api/coach-status", {
        method: test ? "POST" : "GET", headers: { "x-tempo-session": "1" }, cache: "no-store",
      });
      const data = await response.json();
      if (data.checks) setRows(data.checks);
      else if (response.status === 403) setRows([]);
      show(response.status === 403 ? "Sign in as an admin to see these checks." :
        data.error ?? (test ? `Coach answered in ${data.elapsedMs} ms.` : ""));
    } catch {
      setRows([]);
      show("Could not reach the checks. Reload to try again.");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => { void load(false); }, [load]);
  return (
    <main className="plain-sheet" style={{ maxWidth: "42rem", margin: "auto", padding: "1.25rem", overflowWrap: "anywhere" }}>
      <h1>Is everything working?</h1>
      <output>{message}</output>
      {!!rows.length && <>
        <p>Red means a check failed or we have no proof yet.</p>
        <button type="button" disabled={busy} onClick={() => void load(true)}>Try the coach</button>
        <p>One short question. Up to one cent per check. Ten checks a day across all admins.</p>
        {rows.map(row => (
          <section key={row.name} style={{ borderTop: "1px solid currentColor", paddingBlock: "1rem" }}>
            <h2>{row.name}</h2>
            <p>{row.ok ? "🟢 Passed" : "🔴 Unverified"} · {row.detail}</p>
            <p>Last success · {row.lastGood ? new Date(row.lastGood).toLocaleString() : "No record"}</p>
            {row.missing.map(key => <p key={key}>Missing <code>{key}</code></p>)}
          </section>
        ))}
      </>}
    </main>
  );
}
