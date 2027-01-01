"use client";

import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { useCallback, useEffect, useRef, useState } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { Life } from "../../flow/Life";
import { Context, type View } from "../../flow/ui";
import {
  type Change,
  denied,
  keepLocal,
  localRows,
  outdated,
  type Row,
  separate,
  type Snapshot,
  tempo,
  version,
} from "../../../lib/parts/offline/queue";
import { prepare } from "../../../lib/parts/offline/shell";
import {
  current,
  exists,
  message,
  remember,
  unlock,
  type Vault,
} from "../../../lib/parts/offline/vault";
import { signOutNotes } from "../../../lib/self/discard";
import { useBook } from "./useBook";
import "./offline.css";

const screens = ["Today", "Tasks", "Capture", "Journal", "Focus", "Calm"] as const;
type Screen = (typeof screens)[number];
function taskStatus(status: Row["status"]) {
  return status === "done" ? "Done" : status === "in_progress" ? "In progress" : "To do";
}
function day() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function Header({ lock, typing }: { lock?: () => void; typing?: boolean }) {
  const [help, openHelp] = useState(false);
  return (
    <>
      <header>
        <strong>Tempo</strong>
        <button
          type="button"
          onClick={() =>
            typing
              ? document.querySelector(".offline [role=alert]")?.scrollIntoView()
              : openHelp(true)
          }
        >
          Get help
        </button>
        {lock && (
          <button type="button" onClick={lock}>
            Lock
          </button>
        )}
      </header>
      {help && !typing && <Help close={() => openHelp(false)} />}
    </>
  );
}

export default function Offline() {
  const [vault, open] = useState<Vault>();
  const [ready, setReady] = useState<{ owner: string; snapshot?: Snapshot; setup: boolean }>();
  const [status, say] = useState("Opening Tempo…");
  const [shell, warn] = useState("");
  const epoch = useRef(0);
  const lock = useCallback(() => {
    epoch.current++;
    open(undefined);
    setReady(undefined);
    say("Your words are locked.");
  }, []);
  const start = useCallback(async () => {
    const turn = ++epoch.current;
    say("Opening Tempo…");
    warn("");
    try {
      let snapshot: Snapshot | undefined;
      const notes = signOutNotes();
      let fallback = "Tempo could not connect. Open your saved copy with your phrase.";
      try {
        snapshot = await tempo.read();
      } catch (e) {
        if (e instanceof Error && e.message === denied) throw e;
        if (e instanceof Error && e.message === outdated) fallback = outdated;
      }
      if (turn !== epoch.current) return;
      if (snapshot?.owner) remember(snapshot.owner, notes);
      const owner = current();
      const setup = !exists(owner);
      if (setup && !snapshot) throw Error(denied);
      setReady({ owner, snapshot, setup });
      say(snapshot ? "" : fallback);
      if (snapshot) {
        warn("Getting this page ready for offline use…");
        void prepare()
          .then(() => warn(""))
          .catch(() =>
            warn("Keep this tab open. This window could not save the page for offline use.")
          );
      }
    } catch (e) {
      if (turn === epoch.current) say(message(e));
    }
  }, []);
  useEffect(() => {
    void start();
    function check(event: StorageEvent) {
      if (
        !event.key ||
        event.key.startsWith("tempo:flow:sign-out:") ||
        event.key === "tempo:offline:active"
      )
        lock();
    }
    const channel =
      typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("tempo:flow:sign-out") : null;
    if (channel) channel.onmessage = lock;
    window.addEventListener("storage", check);
    window.addEventListener("pagehide", lock);
    return () => {
      channel?.close();
      window.removeEventListener("storage", check);
      window.removeEventListener("pagehide", lock);
    };
  }, [start, lock]);
  return (
    <main className="offline" data-offline-shell="">
      {!vault && <Header />}
      {shell && <output>{shell}</output>}
      {vault ? (
        <Desk vault={vault} lock={lock} />
      ) : (
        <>
          <h1>Tempo offline</h1>
          {ready && (
            <form
              autoComplete="off"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const phrase = String(new FormData(form).get("phrase"));
                const turn = ++epoch.current;
                say("Opening…");
                try {
                  const result = await unlock(ready.owner, phrase, ready.snapshot);
                  if (turn === epoch.current) {
                    form.reset();
                    open(result);
                    setReady(undefined);
                    say("");
                  }
                } catch (e) {
                  if (turn === epoch.current) say(message(e));
                }
              }}
            >
              {ready.setup && (
                <p>
                  Use a private phrase of at least 12 characters. You need it to open this copy. A
                  private window may forget it when you leave.
                </p>
              )}
              <label>
                {ready.setup ? "Choose a phrase" : "Your offline phrase"}
                <WritingInput type="password" autoComplete="off" name="phrase" required minLength={12} />
              </label>
              <button type="submit" className="lit">
                {ready.setup ? "Save on this device" : "Unlock"}
              </button>
            </form>
          )}
          <output>{status}</output>
          {!ready && status !== "Opening Tempo…" && (
            <button type="button" onClick={start}>
              Open again
            </button>
          )}
          <a href="/today">Back to Tempo</a>
        </>
      )}
    </main>
  );
}

function Desk({ vault, lock }: { vault: Vault; lock: () => void }) {
  const { book, online, notice, writing, save, persist, sync, lockWhenSaved } = useBook(
    vault,
    lock
  );
  const [screen, go] = useState<Screen>("Today");
  const [editing, edit] = useState<Row>();
  const [undo, setUndo] = useState<{ before: Row; after: Change }>();
  const [now, tick] = useState(Date.now);
  const gate = useHelpGate();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  const rows = localRows(book);
  const first = book.queue[0];
  const draftKey = editing?.id ?? screen;
  const text = book.drafts[draftKey] ?? editing?.words ?? "";
  const warning = gate.read("", [text], text);
  useEffect(() => {
    if (!book.started || screen !== "Focus") return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [book.started, screen]);

  function submit(row: Row, previous?: Row, undoOf?: string) {
    // Rendered rows can still carry metadata from a queued change.
    const change: Change = { ...row, token: crypto.randomUUID(), undoOf, copyFrom: undefined };
    if (previous) change.before = version(previous);
    const drafts = { ...book.drafts };
    if (!previous || editing?.id === row.id) delete drafts[draftKey];
    void save({
      ...book,
      drafts,
      started: row.kind === "focus" ? undefined : book.started,
      queue: [...book.queue, change],
    });
    setUndo(previous ? { before: previous, after: change } : undefined);
    edit(undefined);
  }
  const elapsed = Math.max(0, now - (book.started ?? now));
  const tasks = rows.filter(
    (row) => row.kind === "task" && (screen === "Tasks" || row.day === day())
  );
  const kind = screen === "Capture" ? "brain-dump" : screen === "Journal" ? "journal" : "task";
  const calm: Pick<View, "screen" | "go"> = { screen: "breathwork", go: () => go("Today") };
  const label =
    kind === "task" ? "Task" : kind === "journal" ? "Reflection" : "What’s on your mind?";
  return (
    <>
      <Header key={warning ? "typing" : "desk"} lock={lockWhenSaved} typing={!!warning} />
      <output>
        {notice ||
          (writing
            ? "Saving here…"
            : book.queue.length
              ? "Saved here, will be sent."
              : book.refused?.length
                ? "Some changes could not be sent."
                : online
                  ? "Up to date."
                  : "Offline. Your words are saved here.")}
      </output>
      {notice && notice !== outdated && (
        <button type="button" onClick={() => save(book)}>
          Try saving again
        </button>
      )}
      {!online && (
        <button type="button" onClick={sync}>
          Try to connect
        </button>
      )}
      <nav aria-label="Offline tools">
        {screens.map((name) => (
          <button
            key={name}
            type="button"
            aria-current={screen === name ? "page" : undefined}
            onClick={() => {
              go(name);
              edit(undefined);
              setUndo(undefined);
              gate.reset();
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      <h1>{screen}</h1>
      {warning && <Help typing hint={warning.hint} close={() => gate.close(warning)} />}
      {book.conflict !== undefined && first && !warning && (
        <section>
          <h2>This task changed elsewhere</h2>
          <p>
            Here · <bdi>{first.words}</bdi> ({taskStatus(first.status)})
          </p>
          <p>
            There · <bdi>{book.conflict?.words ?? "Removed"}</bdi>{" "}
            {book.conflict && taskStatus(book.conflict.status)}
          </p>
          <button type="button" className="lit" onClick={() => save(separate(book))}>
            Keep theirs and copy mine
          </button>
          {book.conflict && (
            <button type="button" onClick={() => save(keepLocal(book))}>
              Use mine and copy theirs
            </button>
          )}
        </section>
      )}
      {screen === "Calm" ? (
        <Context.Provider value={calm as View}>
          <Life />
        </Context.Provider>
      ) : screen === "Focus" ? (
        <>
          {book.started ? (
            <>
              <p dir="ltr">
                {Math.floor(elapsed / 60000)} min {Math.floor(elapsed / 1000) % 60} sec
              </p>
              <button
                type="button"
                className="lit"
                disabled={!elapsed}
                onClick={() =>
                  submit({
                    id: crypto.randomUUID(),
                    kind: "focus",
                    words: String(Math.min(elapsed, 28800000)),
                    changed: book.started ?? now,
                  })
                }
              >
                Save focus time
              </button>
              {elapsed > 28800000 && <p>One session can save up to eight hours.</p>}
            </>
          ) : (
            <button
              type="button"
              className="lit"
              onClick={() => {
                tick(Date.now());
                void persist({ ...book, started: Date.now() });
              }}
            >
              Start focus
            </button>
          )}
          {rows
            .filter((row) => row.kind === "focus")
            .slice(0, 5)
            .map((row) => (
              <p key={row.id}>
                {new Date(row.changed).toLocaleDateString()} ·{" "}
                {Math.round(Number(row.words) / 1000)} seconds
              </p>
            ))}
        </>
      ) : (
        <>
          <section>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!text.trim() || warning) return;
                submit(
                  {
                    ...editing,
                    id: editing?.id ?? crypto.randomUUID(),
                    kind,
                    words: text,
                    changed: Date.now(),
                    day: editing ? editing.day : day(),
                    status: editing?.status ?? "todo",
                  },
                  editing
                );
                field.current?.focus();
              }}
            >
              <label>
                {label}
                <WritingArea
                  ref={field}
                  dir="auto"
                  name="goal"
                  value={text}
                  required
                  maxLength={kind === "task" ? 500 : 20000}
                  onChange={(event) => {
                    gate.reset();
                    void persist({
                      ...book,
                      drafts: { ...book.drafts, [draftKey]: event.target.value },
                    });
                  }}
                />
              </label>
              <button
                type="submit"
                className={book.conflict === undefined ? "lit" : ""}
                disabled={
                  !text.trim() || !!warning || text.length > (kind === "task" ? 500 : 20000)
                }
              >
                {editing
                  ? "Save edit"
                  : kind === "task"
                    ? "Add task"
                    : kind === "journal"
                      ? "Add reflection"
                      : "Save capture"}
              </button>
              {editing && (
                <button type="button" onClick={() => edit(undefined)}>
                  Back
                </button>
              )}
            </form>
          </section>
          {undo && !editing && (
            <button
              type="button"
              onClick={() => {
                // Undo compares against what we saved, even if a refresh has
                // already brought in a newer edit from a different device.
                submit({ ...undo.before, changed: Date.now() }, undo.after, undo.after.token);
                setUndo(undefined);
              }}
            >
              Undo edit
            </button>
          )}
          {kind === "task" ? (
            <>
              {!tasks.length && (
                <p>{screen === "Today" ? "No tasks planned for today." : "No tasks here yet."}</p>
              )}
              {tasks.map((row) => (
                <article key={row.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={row.status === "done"}
                      disabled={!!editing}
                      onChange={() =>
                        submit(
                          {
                            ...row,
                            status: row.status === "done" ? "todo" : "done",
                            changed: Date.now(),
                          },
                          row
                        )
                      }
                    />
                    <bdi>{row.words}</bdi>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setUndo(undefined);
                      edit(row);
                      field.current?.focus();
                    }}
                  >
                    Edit
                  </button>
                </article>
              ))}
            </>
          ) : (
            rows
              .filter((row) => row.kind === kind)
              .map((row) => (
                <article key={row.id}>
                  <bdi>{row.words}</bdi>
                </article>
              ))
          )}
        </>
      )}
      {!!book.otherDrafts?.length && (
        <section>
          <h2>Drafts from another tab</h2>
          {book.otherDrafts.map((words) => (
            <article key={words}>
              <bdi>{words}</bdi>
            </article>
          ))}
        </section>
      )}
      {!!book.refused?.length && (
        <section>
          <h2>Saved only on this device</h2>
          {book.refused.map((change) => (
            <article key={change.token}>
              <bdi>{change.words}</bdi>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
