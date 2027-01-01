"use client";

import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import "../../flow/areas/dashboards.css";
import {
  type Action,
  type Snapshot,
  type Transport,
  csv,
  filterRows,
  moment,
  sheets,
  tempo,
} from "../../../lib/parts/owner/data";
import styles from "./owner.module.css";

function download(name: string, body: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", body], { type: "text/csv;charset=utf-8" }));
  link.download = "tempo-" + name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function Owner({ send = tempo }: { send?: Transport }) {
  const [data, setData] = useState<Snapshot>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<Extract<Action, { op: "undo" }>>();
  const [message, setMessage] = useState("");
  const [tab, select] = useState(0);
  const [term, filter] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const gate = useHelpGate();
  const warning = gate.read(term);
  const notice = useRef<HTMLParagraphElement>(null);
  const sequence = useRef(0);
  const run = useCallback(async (action: Action) => {
    const id = ++sequence.current;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const next = await send(action);
      if (id !== sequence.current) return;
      setData(next);
      if (action.op === "approve" && next.stamp) {
        setUndo({ op: "undo", email: action.email, stamp: next.stamp });
        setMessage("Access approved for " + action.email + ".");
      } else if (action.op === "undo") {
        setUndo(undefined);
        setMessage("Back on the waiting list.");
      }
    } catch (e) {
      if (id !== sequence.current) return;
      const code = e instanceof Error ? e.message : "";
      setData(undefined);
      setUndo(undefined);
      setError(
        ["403", "404"].includes(code)
          ? "Only the owner can open this room. We couldn’t verify access. The sign-in service may be unavailable."
          : code === "409"
            ? "This request changed. Reload to check it."
            : "We couldn’t confirm the latest data. Reload to check it."
      );
    } finally {
      if (id === sequence.current) {
        setBusy(false);
        if (action.op !== "read") requestAnimationFrame(() => notice.current?.focus());
      }
    }
  }, [send]);
  useEffect(() => {
    try {
      filter(sessionStorage.getItem("tempo:owner:filter") ?? "");
    } catch {
      // The filter still works in memory when tab storage is unavailable.
    }
    const refresh = () => void run({ op: "read" });
    refresh();
    window.addEventListener("pageshow", refresh);
    return () => {
      sequence.current++;
      window.removeEventListener("pageshow", refresh);
    };
  }, [run]);
  const all = data ? sheets(data) : [];
  const sheet = all[tab];
  const rows = sheet ? filterRows(sheet.rows, term) : [];
  return (
    <main className={styles.room + " tf"} lang="en">
      <header>
        <div>
          <p>Tempo / Owner</p>
          <h1>Owner room</h1>
        </div>
        <button type="button" disabled={busy || (!!data && !!warning)} onClick={() => run({ op: "read" })}>
          <RefreshCw aria-hidden size={20} />
          Reload
        </button>
      </header>
      <p ref={notice} tabIndex={-1} aria-live="polite">
        {busy
          ? "Checking…"
          : error || message || (data ? "Checked " + moment(data.at, data.at) : "")}
      </p>
      {data && sheet && (
        <div className="dashboards">
          {!warning && (
            <>
              <div className={styles.summary}>
                {[
                  [data.people.length, "Waiting"],
                  [data.today, "Active today"],
                  [data.week, "This week"],
                  [data.linkFailures, "Link failures today"],
                ].map(([value, label]) => (
                  <div key={label}>
                    <strong>{value}</strong>
                    {label}
                  </div>
                ))}
              </div>
              <nav aria-label="Owner views">
                {all.map((s, i) => (
                  <button
                    type="button"
                    key={s.name}
                    aria-pressed={tab === i}
                    onClick={() => {
                      select(i);
                      setMessage("");
                    }}
                  >
                    {s.name}
                  </button>
                ))}
              </nav>
            </>
          )}
          <div className="dash-board">
            <div className="dash-layout">
              <div>
                <h2>{sheet.name}</h2>
                <p>{sheet.note}</p>
              </div>
              <div className="dash-tools">
                <label>
                  Filter{" "}
                  <WritingInput
                    ref={input}
                    name="filter"
                    dir="auto"
                    type="search"
                    value={term}
                    onChange={(e) => {
                      gate.reset();
                      const value = e.target.value;
                      filter(value);
                      try {
                        sessionStorage.setItem("tempo:owner:filter", value);
                      } catch {
                        // Keep the draft in React even if the browser blocks storage.
                      }
                    }}
                  />
                </label>
                {!warning && (
                  <button
                    type="button"
                    disabled={busy || !rows.length}
                    onClick={() => download(sheet.name, csv(sheet.head, rows))}
                  >
                    <Download size={20} aria-hidden />
                    Export CSV
                  </button>
                )}
              </div>
              {warning ? (
                <Help
                  typing
                  hint={warning.hint}
                  close={() => {
                    gate.close(warning);
                    input.current?.focus();
                  }}
                />
              ) : (
                <>
                  {undo && tab === 0 && (
                    <button
                      className={styles.undo}
                      type="button"
                      disabled={busy}
                      onClick={() => run(undo)}
                    >
                      Undo approval for {undo.email}
                    </button>
                  )}
                  {rows.length ? (
                    <table aria-label={sheet.name}>
                      <thead>
                        <tr>
                          {sheet.head.map((h) => (
                            <th key={h} scope="col">
                              {h}
                            </th>
                          ))}
                          {tab === 0 && <th scope="col">Access</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r, i) => (
                          <tr key={r.text + r.detail}>
                            <th scope="row">
                              <bdi>{r.text}</bdi>
                            </th>
                            <td>
                              <bdi>{r.detail}</bdi>
                            </td>
                            {r.when && (
                              <td>
                                <bdi>{r.when}</bdi>
                              </td>
                            )}
                            {tab === 0 && (
                              <td>
                                <button
                                  type="button"
                                  className={i === 0 ? styles.primary : undefined}
                                  disabled={busy}
                                  aria-label={"Let in " + r.text}
                                  onClick={() => run({ op: "approve", email: r.text })}
                                >
                                  Let in
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p aria-live="polite">
                      {term ? "No matches. Clear the filter to see all." : sheet.empty}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
