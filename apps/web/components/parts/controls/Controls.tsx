"use client";
import { Drafts } from "@/components/flow/Pages";
import { useContext, useEffect, useRef, useState } from "react";
import { ReturnToNotice } from "@/components/flow/FirstWords";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { Segmented } from "@/components/settings/controls";
import { Button, Field } from "@/components/flow/ui";
import { reason, type FlowArea } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import {
  ai,
  choices,
  levels,
  normalize,
  readSelection,
  resolve,
  routes,
  rowFor,
  settings,
  table,
  visible,
  type Level,
  type Row,
  type Saved,
  type Values,
} from "@/lib/parts/controls/table";
import styles from "./controls.module.css";

type Reply = {
  text: string;
  warning: boolean;
  payer: string;
  route: string;
  voice: string;
  speed: string;
  action: string;
  read: string;
  remember: string;
};
const money = (r: Row) => /-(DAY|MONTH)$/.test(r.id);
function choice(row: Row, v: string) {
  if (money(row)) return Number.isFinite(Number(v)) ? "$" + v : "Plan proposal";
  return v.replaceAll("|", ", ");
}
function options(items: string[]) {
  return items.map((value) => ({ value, label: value }));
}
function problem(e: unknown) {
  switch (reason(e)) {
    case "session":
    case "approval":
    case "forbidden":
      return "Sign in with an approved account to use these settings.";
    case "stale":
      return "A change was saved elsewhere. Load the latest settings before trying again.";
    case "rate-limit":
      return "This example would go over a limit you set. Nothing was sent and no money was spent.";
    case "validation":
      return "Check the range and use up to two decimal places.";
    default:
      return "I couldn’t reach your settings. Try again.";
  }
}
function call<T>(op: string, args: Record<string, unknown> = {}) {
  return callFlow<T>("controls" as FlowArea, op, args);
}
function HelpLink() {
  const [shown, setShown] = useState(false);
  return shown ? (
    <Help close={() => setShown(false)} />
  ) : (
    <Button className={styles.help} onClick={() => setShown(true)}>
      Help is available
    </Button>
  );
}
/** What a choice really changes today. Every answer goes through these checks, but not every feature knows every choice. */
export function follows(id: string) {
  const [, code, key] = id.split("-");
  if (["PROVIDER", "ACCOUNT", "MODEL"].includes(key))
    return "This changes only the example. Settings, Who answers? decides who gives your real answers.";
  if (code === "JOBS") return "Your agents’ jobs don’t follow this yet. It changes only the example.";
  if (["VOICE", "SPEED", "WARN"].includes(key)) return "Real answers don’t follow this yet. It changes only the example.";
  if (["LENGTH", "TONE", "LANG", "THINK", "KEEP"].includes(key)) return code === "ALL" || code === "COACH"
    ? "Your real answers in Coach follow this." : "Real answers here don’t follow this yet. It changes only the example.";
  return "Your real answers follow this.";
}

export default function Controls({ setting }: { setting?: string }) {
  const [saved, setSaved] = useState<Saved>();
  const [undo, setUndo] = useState<Values>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [feature, choose] = useState("All AI");

  const drafts = useContext(Drafts);
  const stored = (id: string) => drafts?.pages.get("controls:" + id)?.body;
  function remember(id: string, body?: string) {
    if (!drafts) return;
    const key = "controls:" + id;
    if (body === undefined) drafts.pages.delete(key);
    else drafts.pages.set(key, { title: "", body, inline: "", base: { title: "", body: "" } });
    drafts.flush();
  }
  const [query, search] = useState(() => stored("search") ?? "");
  const [changed, filter] = useState(false);
  const [edit, open] = useState<Row>();
  const [draft, type] = useState("");
  const [reset, confirmReset] = useState(false);
  const [example, show] = useState<Reply>();
  const gate = useHelpGate();
  const warning = gate.read(edit && money(edit) ? draft : query);
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef<string>("");
  const values = saved?.values ?? {};
  const level = (values["MODE-LEVEL"] ?? "simple") as Level;
  const list = visible(level, query, changed, values);
  const names = [...new Set(list.map((r) => r.feature))];
  const current = names.includes(feature) ? feature : "All AI";
  const rows = list.filter((row) => changed || query.trim() || row.feature === current);
  const code = ai.find((key) => rowFor("AI-" + key + "-ON").feature === current);
  const active = code && settings(values, code).ON === "on";
  const count = Object.keys(values).length;
  function clear() {
    show(undefined);
    setError("");
    setMessage("");
    confirmReset(false);
  }
  function close() {
    open(undefined);
    confirmReset(false);
    requestAnimationFrame(() =>
      (document.getElementById(last.current) ?? heading.current)?.focus()
    );
  }
  useEffect(() => {
    let active = true;
    call<Saved>("read")
      .then((data) => {
        if (!active) return;
        setSaved(data);
        // A refusal led here. Open the setting that it named.
        const row = table.find((item) => item.id === setting && item.availability === "edit");
        if (!row) return;
        last.current = "controls-" + row.id;
        choose(row.feature);
        open(row);
        type(data.values[row.id] ?? String(row.standard));
        requestAnimationFrame(() => {
          heading.current?.scrollIntoView({ block: "start" });
          heading.current?.focus();
        });
      })
      .catch((e) => {
        if (active) setError(problem(e));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [setting]);
  async function load() {
    setBusy(true);
    clear();
    try {
      setSaved(await call<Saved>("read"));
      setUndo(undefined);
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }
  async function save(next: Values, restore = false) {
    if (!saved || busy) return;
    setBusy(true);
    setError("");
    show(undefined);
    try {
      const data = await call<Saved>("save", { version: saved.version, values: normalize(next) });
      setUndo(restore ? undefined : saved.values);
      setSaved(data);
      if (edit && money(edit) && next[edit.id] === draft) remember(edit.id);
      setMessage(restore ? "Change undone." : "Saved.");
      close();
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }
  async function tryIt() {
    clear();
    setBusy(true);
    try {
      show(await call<Reply>("example", { feature: code }));
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }
  const editing = edit?.availability === "edit";
  const picks = edit ? choices(edit) : [];
  const standard = edit ? String(edit.standard) : "";
  const described = edit?.id.endsWith("-ALONE") && !picks.includes(standard);
  const selectedAction = edit?.id === "AI-SCREEN-ALONE" ? "only answers" : "suggests, I say yes";
  const selected = edit?.id.endsWith("-READ") ? readSelection(edit, draft) : [];
  return (
    <section lang="en" className={styles.panel} aria-label="Feature controls">
      <h2 tabIndex={-1} ref={heading}>
        Feature controls
      </h2>
      <output>{busy ? (saved ? "Working…" : "Loading settings…") : message}</output>
      {!warning && error && (
        <div role="alert">
          {error} <Button onClick={load}>Load settings</Button>
        </div>
      )}
      {saved && (
        <fieldset disabled={busy}>
          {edit && editing ? (
            <>
              <p>{edit.feature}</p>
              <p id="controls-description">{edit.explain}</p>
              {edit.id.startsWith("AI-") && <p>{follows(edit.id)}</p>}
              {edit.id === "AI-ALL-ON" && (
                <p>
                  The first AI notice still needs your agreement. <ReturnToNotice />
                </p>
              )}
              {edit.id.endsWith("-ACCOUNT") && (
                <p>
                  The $20 and $50 plans include Tempo AI. Monthly amounts are undecided. Using a
                  ChatGPT plan requires no Tempo upgrade.
                </p>
              )}
              {edit.id.startsWith("AI-JOBS-") && (
                <p>
                  Agents need the $50 plan and your own connection. They never spend Tempo’s
                  allowance.
                </p>
              )}
              {money(edit) ? (
                <>
                  <p>Limit · {edit.choices}. An answer counts with the most it can cost, and at least one cent.</p>
                  <Field
                    label={edit.name}
                    inputMode="decimal"
                    dir="ltr"
                    value={draft === standard ? "" : draft}
                    aria-describedby="controls-description"
                    onChange={(e) => {
                      gate.reset();
                      remember(edit.id, e.target.value);
                      type(e.target.value);
                    }}
                  />
                  {!warning && <HelpLink />}
                </>
              ) : edit.id.endsWith("-READ") ? (
                <fieldset>
                  <legend>{edit.name}</legend>
                  {(edit.id === "AI-ALL-READ" || edit.id === "AI-COACH-READ") && (
                    <p>Without memory, Coach cannot see earlier messages in this chat.</p>
                  )}
                  {edit.id === "AI-PLAN-READ" && (
                    <p>
                      Your plan can use habits and mood only if All AI allows habits and goals too.
                    </p>
                  )}
                  {picks.map((item, i) => (
                    <Button
                      key={item}
                      aria-pressed={selected.includes(item)}
                      onClick={() => {
                        const next =
                          i === 0
                            ? [item]
                            : picks
                                .slice(1)
                                .filter((x) =>
                                  x === item ? !selected.includes(x) : selected.includes(x)
                                );
                        type(next.join("|") || picks[0]);
                      }}
                    >
                      {selected.includes(item) ? "✓ " : ""}
                      {item}
                    </Button>
                  ))}
                  <p>{draft === standard ? standard : choice(edit, draft)}</p>
                </fieldset>
              ) : (
                <>
                  <strong>{edit.name}</strong>
                  <Segmented
                    label={edit.name}
                    options={options(
                      described || picks.includes(standard) ? picks : [standard, ...picks]
                    )}
                    value={described && draft === standard ? selectedAction : draft}
                    onChange={(next) =>
                      type(described && next === selectedAction ? standard : next)
                    }
                  />
                </>
              )}
              {warning ? (
                <Help
                  typing
                  hint={warning.hint}
                  close={() => gate.close(warning)}
                  clear={() => {
                    if (edit) remember(edit.id, "");
                    type("");
                  }}
                />
              ) : (
                <>
                  <p>Standard · {standard}</p>
                  {edit.parent && <p>All AI · {resolve(values, rowFor(edit.parent))}</p>}
                  {draft !== (values[edit.id] ?? standard) && (
                    <Button
                      className="primary"
                      onClick={() => save({ ...values, [edit.id]: draft })}
                    >
                      Save change
                    </Button>
                  )}
                  {edit.id in values && (
                    <Button onClick={() => save({ ...values, [edit.id]: standard })}>
                      Back to standard
                    </Button>
                  )}
                  <Button onClick={close}>Back</Button>
                </>
              )}
            </>
          ) : reset ? (
            <>
              <p>Return all {count} changed settings to standard? Your work stays saved.</p>
              <Button className="primary" onClick={() => save({})}>
                Reset all
              </Button>
              <Button onClick={close}>Cancel</Button>
            </>
          ) : (
            <>
              <Field
                type="search"
                label="Find a setting"
                placeholder="Try quiet or answers"
                value={query}
                onChange={(e) => {
                  clear();
                  gate.reset();
                  remember("search", e.target.value || undefined);
                  search(e.target.value);
                }}
              />
              {!warning && <HelpLink />}
              {warning ? (
                <Help
                  typing
                  hint={warning.hint}
                  close={() => gate.close(warning)}
                  clear={() => {
                    remember("search");
                    search("");
                  }}
                />
              ) : (
                <>
                  <div className={styles.actions}>
                    <Button
                      aria-pressed={changed}
                      onClick={() => {
                        clear();
                        filter(!changed);
                      }}
                    >
                      {changed ? "All settings" : "What changed"} ({count})
                    </Button>
                    {undo && <Button onClick={() => save(undo, true)}>Undo</Button>}
                    {count > 0 && (
                      <Button
                        onClick={(e) => {
                          clear();
                          last.current = e.currentTarget.id;
                          confirmReset(true);
                          heading.current?.focus();
                        }}
                      >
                        Reset everything
                      </Button>
                    )}
                  </div>
                  {!query.trim() && !changed && (
                    <>
                      <div className={styles.filters}>
                        <details>
                          <summary>
                            <bdi>Feature · {current}</bdi>
                          </summary>
                          <Segmented
                            label="Feature"
                            options={options(names)}
                            value={current}
                            onChange={(next) => {
                              clear();
                              choose(next);
                            }}
                          />
                        </details>
                        <details>
                          <summary>
                            <bdi>
                              {rowFor("MODE-LEVEL").name} · {levels[level]}
                            </bdi>
                          </summary>
                          <Segmented
                            label={rowFor("MODE-LEVEL").name}
                            options={Object.entries(levels).map(([value, label]) => ({
                              value,
                              label,
                            }))}
                            value={level}
                            onChange={(next) => {
                              if (next !== level) {
                                clear();
                                void save({ ...values, "MODE-LEVEL": next });
                              }
                            }}
                          />
                        </details>
                      </div>
                      {code && (
                        <p>
                          <bdi>These choices are for your real answers. The free example costs nothing, but counts as one cent toward a limit you set.</bdi>
                        </p>
                      )}
                    </>
                  )}
                  {!rows.length && (
                    <p>
                      {query
                        ? "No match in this mode. Try a shorter word."
                        : "Everything is at standard."}
                    </p>
                  )}
                  {rows.map((row) => {
                    const label = (changed || query.trim() ? row.feature + " · " : "") + row.name;
                    return (
                      <div key={row.id} className={styles.row}>
                        {row.kind === "fixed" ? (
                          <>
                            <strong>{label} · Always on</strong>
                            <p>{row.explain}</p>
                            <p>{row.reason}</p>
                          </>
                        ) : row.availability === "open" ? (
                          <>
                            <a href={routes[row.id]}>{label}</a>
                            <p>{row.explain}</p>
                          </>
                        ) : (
                          <Button
                            id={"controls-" + row.id}
                            onClick={(e) => {
                              clear();
                              last.current = e.currentTarget.id;
                              open(row);
                              type(
                                (money(row) ? stored(row.id) : undefined) ??
                                  values[row.id] ??
                                  String(row.standard)
                              );
                              heading.current?.focus();
                            }}
                          >
                            <span>{label}</span>
                            <bdi>{choice(row, resolve(values, row))} ›</bdi>
                          </Button>
                        )}
                      </div>
                    );
                  })}
                  {!changed && !query.trim() && active && (
                    <Button className="primary" onClick={tryIt}>
                      Try a free example
                    </Button>
                  )}
                  {example && (
                    <div aria-live="polite">
                      <p dir="auto">{example.text}</p>
                      {example.warning && <p>You’re near a spending limit.</p>}
                      <p>Example · {example.payer}</p>
                      <p>{example.route}</p>
                      <p>
                        Voice · {example.voice} · {example.speed}×
                      </p>
                      <p>Actions · {example.action}</p>
                      <p>Read · {example.read.replaceAll("|", ", ")}</p>
                      <p>Remember · {example.remember}</p>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
