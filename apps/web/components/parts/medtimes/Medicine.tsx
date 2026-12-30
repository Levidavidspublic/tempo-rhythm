"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { doseTalk } from "../../../lib/ai/dose";
import { deviceZone, presentZone } from "../../../lib/ai/now";
import { reason, type FlowArea } from "../../../lib/insforge/flow/contract";
import { callFlow } from "../../../lib/insforge/flow/operations";
import {
  announce,
  type Decision,
  type Entry,
  neutral,
  occurrence,
  problem,
  type Slot,
  safety,
} from "../../../lib/parts/medtimes/medicine";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { usePlannerText } from "../../flow/Pages";
import { Button, Field, useFlow } from "../../flow/ui";
import "./medicine.css";

function Advice({ he, unsure = false }: { he: boolean; unsure?: boolean }) {
  return (
    <div className="med-advice" lang={he ? "he" : "en"} dir={he ? "rtl" : "ltr"}>
      {unsure && (
        <strong>
          {he ? "טמפו לא בטוח אם התרופה נלקחה." : "Tempo is not sure whether it was taken."}
        </strong>
      )}
      {safety(he).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

const labels = {
  taken: "Taken",
  skipped: "Skipped",
  later: "Later · 10 minutes",
  unsure: "No confirmed entry",
  planned: "Planned",
  tomorrow: "Starts tomorrow",
  seen: "Reminder recorded",
};

function download(history: Entry[]) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(history, null, 2)], { type: "application/json" })
  );
  link.download = "tempo-history.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default function Medicine() {
  const { uid, mock, prefs } = useFlow();
  if (mock) return <p>Medicine reminders need a signed-in account.</p>;
  return (
    <RecordBook
      key={uid}
      account={uid}
      he={prefs.locale === "he"}
      zone={presentZone(prefs.timeZone) ?? deviceZone() ?? "UTC"}
    />
  );
}

function RecordBook({ account, he, zone }: { account: string; he: boolean; zone: string }) {
  const nameField = useRef<HTMLFormElement>(null);
  const [slots, setSlots] = useState<Slot[]>();
  const [history, setHistory] = useState<Entry[]>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const draft = usePlannerText("medtimes", "", "", { time: "", background: "" });
  const name = draft.title.value;
  const time = draft.fields.time;
  const background = draft.fields.background === "yes";
  const [adding, add] = useState(Boolean(name || time || background));
  const status = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    if (!busy && notice === "Saved." && !adding) status.current?.focus();
  }, [busy, notice, adding]);
  useEffect(() => {
    if (adding) nameField.current?.querySelector("input")?.focus();
  }, [adding]);
  const gate = useHelpGate();
  const warning = adding && name ? gate.read(name) : null;
  const question = !!name && doseTalk(name) === "dose";
  const serial = useRef(0);
  const pending = useRef<"read" | "write">(undefined);
  const read = useCallback(
    async (action?: { op: string; args: Record<string, unknown>; saved?: () => void }) => {
      if (pending.current === "write" || (pending.current && !action)) return;
      pending.current = action ? "write" : "read";
      const token = ++serial.current;
      const current = () => token === serial.current && navigator.onLine;
      const request = <T,>(op: string, args = {}) =>
        callFlow<T>(
          "medtimes" as FlowArea,
          op,
          { ...args, account },
          Object.assign(
            (url: Parameters<typeof fetch>[0], opts?: RequestInit) =>
              fetch(url, { ...opts, signal: AbortSignal.timeout(10000) }),
            { preconnect: fetch.preconnect }
          )
        );
      try {
        if (!current()) throw Error();
        if (action) {
          setBusy(true);
          setNotice("");
          if (action.op === "history") {
            const out = await request<{ history: Entry[] }>("history");
            if (current()) setHistory(out.history);
          } else {
            await request(action.op, action.args);
            if (!current()) return;
            if (action.op === "add") {
              action.saved?.();
              add(false);
            }
            setNotice("Saved.");
          }
        }
        const today = () => request<{ slots: Slot[] }>("today");
        let out = await today();
        for (const slot of out.slots) {
          if (!current()) return;
          if (document.hidden) continue;
          const rang = await announce(
            slot,
            (key) => request("claim", key),
            { show: () => setNotice(neutral) },
            current
          );
          if (rang) {
            out = await today();
          }
        }
        if (current()) {
          setSlots(out.slots);
          setError("");
        }
      } catch (e) {
        if (serial.current === token) {
          if (action?.op === "add" && reason(e) === "conflict") {
            setNotice(problem(e));
            return;
          }
          setSlots(undefined);
          setHistory(undefined);
          setNotice("");
          setError(problem(e));
        }
      } finally {
        if (serial.current === token) {
          pending.current = undefined;
          setBusy(false);
        }
      }
    },
    [account]
  );
  useEffect(() => {
    const invalidate = () => {
      serial.current++;
      pending.current = undefined;
      setBusy(false);
      setHistory(undefined);
      setSlots(undefined);
      setNotice("");
      setError(problem(null));
    };
    const sync = () => {
      void read();
    };
    document.addEventListener("visibilitychange", sync);
    sync();
    const timer = setInterval(sync, 15000);
    window.addEventListener("offline", invalidate);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      serial.current++;
      pending.current = undefined;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("offline", invalidate);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, [read]);
  const act = (op: string, args = {}) => void read({ op, args });
  const uncertain = slots?.some((s) => ["seen", "unsure", "later"].includes(s.state));
  return (
    <section className="medtimes" aria-label="Medicine reminders" lang="en">
      <h2>Medicine reminders</h2>
      {!adding && !history && (
        <p dir="auto">
          Keep this page open and online for reminders here. A sleeping browser can miss them.
        </p>
      )}
      <output ref={status} tabIndex={-1} dir="auto">
        {!error && !warning && (busy ? "Checking…" : slots ? notice : "Loading…")}
      </output>
      {error && !warning && (
        <div role="alert">
          <p>{error}</p>
          <Advice he={he} unsure />
          <Button onClick={() => void read()}>Check again</Button>
        </div>
      )}
      <fieldset disabled={busy}>
        <legend className="sr-only">Daily reminders</legend>
        {adding && (
          <form
            ref={nameField}
            onSubmit={(event) => {
              event.preventDefault();
              if (!warning && !question && name.trim() && slots)
                void read({
                  op: "add",
                  args: { name, time, zone, background, dismissed: true },
                  saved: draft.clear,
                });
            }}
          >
            <Field
              label="Medicine name"
              value={name}
              required
              maxLength={100}
              autoComplete="off"
              pattern=".*\S.*"
              title="Enter a name."
              onChange={(event) => {
                gate.reset();
                draft.title.onChange(event);
              }}
            />
            {warning ? (
              <Help
                typing
                hint={warning.hint}
                close={warning.hint ? () => gate.close(warning) : undefined}
              />
            ) : question ? (
              <>
                <p>Enter just the medicine name, without a dose.</p>
                <Advice he={he || /[א-ת]/.test(name)} />
              </>
            ) : (
              <>
                <Field label="Daily time" type="time" required {...draft.field("time")} />
                <p>
                  Stays on <bdi>{zone}</bdi> time, even when you travel. Add each time separately.
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={background}
                    onChange={(event) =>
                      draft.change({ background: event.target.checked ? "yes" : "" })
                    }
                  />{" "}
                  Send a private browser alert when this page is closed
                </label>
                {background && (
                  <p>
                    Turn on browser messages in Inbox. Only the last connected browser gets the
                    alert. Quiet hours and pauses apply.
                  </p>
                )}
                {slots && (
                  <Button className="primary" type="submit">
                    Save time
                  </Button>
                )}
              </>
            )}
            <Button
              onClick={() => {
                add(false);
                gate.reset();
              }}
            >
              Cancel
            </Button>
          </form>
        )}
        {!adding &&
          slots &&
          (history ? (
            <>
              <h3>History</h3>
              <Button onClick={() => setHistory(undefined)}>Back to today</Button>
              {history.length ? (
                <>
                  <p>The file includes names and times. Keep it private.</p>
                  <Button className="primary" onClick={() => download(history)}>
                    Export history
                  </Button>
                  {history.map((item, index) => (
                    <article key={item.stamp + index}>
                      <strong>
                        <bdi>{item.name}</bdi> · {labels[item.state]}
                      </strong>
                      <p>
                        <bdi>
                          {item.day} · {item.time} {item.zone}
                        </bdi>
                      </p>
                      {item.state === "unsure" && <Advice he={he} unsure />}
                      <p>
                        {item.inferred ? "Scheduled" : "Recorded"}{" "}
                        <bdi>{new Date(item.stamp).toLocaleString()}</bdi>
                      </p>
                    </article>
                  ))}
                </>
              ) : (
                <p>No entries yet.</p>
              )}
            </>
          ) : (
            <>
              {!slots.length && <p>No times saved yet.</p>}
              {uncertain && <Advice he={he} unsure />}
              {slots.map((slot) => {
                const final = slot.state === "taken" || slot.state === "skipped";
                const mark = (state: Decision) => act("mark", { ...occurrence(slot), state });
                return (
                  <article key={slot.id} aria-label={slot.name + " " + slot.time}>
                    <h3>
                      <bdi>{slot.time}</bdi> · <bdi>{slot.name}</bdi>
                    </h3>
                    <p>
                      <bdi>
                        {slot.day} · {slot.zone}
                      </bdi>
                    </p>
                    {slot.background && <p>Browser alert requested</p>}
                    <output dir="auto">
                      {slot.paused ? "Paused · " : ""}
                      {labels[slot.state]}
                    </output>
                    {slot.log &&
                      (final ? (
                        <Button onClick={() => mark("unsure")}>Undo entry</Button>
                      ) : (
                        <>
                          <p dir="auto">What happened?</p>
                          <Button onClick={() => mark("taken")}>Taken</Button>
                          {slot.delay && slot.state !== "later" && (
                            <Button onClick={() => mark("later")}>Later · 10 min</Button>
                          )}
                          <Button onClick={() => mark("skipped")}>Skipped</Button>
                          {slot.state === "later" && (
                            <Button onClick={() => mark("unsure")}>Undo later</Button>
                          )}
                        </>
                      ))}
                    <Button
                      className="link"
                      onClick={() =>
                        act(slot.paused ? "resume" : "pause", {
                          id: slot.id,
                          revision: slot.revision,
                        })
                      }
                    >
                      {slot.paused ? "Resume" : "Pause"}
                    </Button>
                  </article>
                );
              })}

              <Button
                className="primary"
                onClick={() => {
                  setNotice("");
                  add(true);
                }}
              >
                Add a time
              </Button>
              <Button onClick={() => act("history")}>History</Button>
              {!uncertain && (
                <details>
                  <summary>
                    <bdi>Missed or extra dose?</bdi>
                  </summary>
                  <Advice he={he} />
                </details>
              )}
            </>
          ))}
      </fieldset>
    </section>
  );
}
