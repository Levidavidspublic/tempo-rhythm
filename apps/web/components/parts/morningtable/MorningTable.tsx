"use client";
import { useEffect, useRef, useState } from "react";
import type { Result } from "../../../lib/parts/morningtable/plan";
import "./morning.css";

async function send(body: object, signal?: AbortSignal): Promise<Result> {
  const response = await fetch("/api/flow/morningtable", {
    method: "POST",
    signal,
    cache: "no-store",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({
      ...body,
      browserZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  });
  if (!response.ok) throw Error();
  return response.json();
}
export default function MorningTable({ openTask }: { openTask: (id: string) => void }) {
  const [data, set] = useState<Result>({});
  const [pick, choose] = useState<number[]>();
  const [error, fail] = useState(false);
  const [running, busy] = useState(false);
  const [words, write] = useState("");
  const [target, address] = useState("");
  const active = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const talk = data.talk;
  const length = talk?.messages.length;
  useEffect(() => {
    if (length && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [length]);
  useEffect(() => {
    const stop = () => {
      if (active.current !== controller) active.current?.abort();
      busy(false);
    };
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    const controller = new AbortController();
    active.current = controller;
    send({ op: "read" }, controller.signal)
      .then((r) => {
        if (!controller.signal.aborted) set(r);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => {
      document.removeEventListener("visibilitychange", hide);
      active.current?.abort();
    };
  }, []);
  async function act(op: string) {
    if (document.hidden) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    busy(true);
    fail(false);
    const at = { id: talk?.id, revision: data.revision };
    try {
      let result = await send(
        op === "open"
          ? { op, pick }
          : op === "read"
            ? { op }
            : op === "task"
              ? { op: "read", id: talk?.id }
              : op === "write"
                ? {
                    ...at,
                    op,
                    text: words,
                    messageId: crypto.randomUUID(),
                    nextMemberId: target || undefined,
                  }
                : { ...at, op },
        signal
      );
      if (signal.aborted) return;
      if (op === "write") {
        write("");
        address("");
      }
      if (op === "task" && result.step && result.step.id === data.step?.id) {
        openTask(result.step.id);
        return;
      }
      set(result);
      if (op === "open" && !result.started) return;
      if (!["open", "resume", "next"].includes(op)) return;
      while (result.talk?.state === "open" && !result.line && !result.talk.busy) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        if (signal.aborted || document.hidden) return;
        const previous = result.revision;
        result = await send({ op: "next", id: result.talk.id, revision: previous }, signal);
        if (signal.aborted) return;
        set(result);
        if (result.revision === previous) return;
      }
    } catch {
      if (!signal.aborted) fail(true);
    } finally {
      if (!signal.aborted) busy(false);
    }
  }
  const selected = pick ?? data.picks ?? [];
  return (
    <section className="morning" aria-label="Morning table">
      {talk?.help && (
        <p role="alert" dir="auto">
          {talk.help}
        </p>
      )}
      <h2>Morning table</h2>
      {error && (
        <p role="alert">
          Table unavailable.{" "}
          <button type="button" onClick={() => act("read")}>
            Read again
          </button>
        </p>
      )}
      {data.line && <output>{data.line}</output>}
      {!talk && data.names && (
        <>
          <button
            type="button"
            disabled={running || selected.length !== 3}
            onClick={() => act("open")}
          >
            Talk about today
          </button>
          <details>
            <summary>Choose three voices</summary>
            {data.names.map((name, i) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={selected.includes(i)}
                  disabled={running || (!selected.includes(i) && selected.length >= 3)}
                  onChange={(e) =>
                    choose(e.target.checked ? [...selected, i] : selected.filter((x) => x !== i))
                  }
                />
                {name}
              </label>
            ))}
          </details>
        </>
      )}
      {talk && !talk.help && (
        <>
          <div ref={log} role="log" aria-label="Conversation">
            {talk.messages.map((m, i) => (
              <p key={m.messageId ?? `${m.turn}-${i}`} dir="auto">
                <strong>{talk.members.find((x) => x.handle === m.speaker)?.name ?? "You"}</strong>{" "}
                {m.text}
              </p>
            ))}
          </div>
          {talk.line && <output>{talk.line}</output>}
          {talk.state !== "ended" && (
            <>
              <div className="controls">
                {talk.state === "open" && (
                  <button type="button" onClick={() => act("pause")}>
                    Pause
                  </button>
                )}
                {!running && (
                  <button
                    type="button"
                    onClick={() => act(talk.state === "paused" ? "resume" : "next")}
                  >
                    Continue
                  </button>
                )}
                <button type="button" onClick={() => act("end")}>
                  End
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (words.trim()) void act("write");
                }}
              >
                <label>
                  Your words
                  <textarea
                    maxLength={1200}
                    value={words}
                    onChange={(e) => write(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Who speaks next"
                  value={target}
                  onChange={(e) => address(e.target.value)}
                >
                  <option value="">Anyone</option>
                  {talk.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button type="submit" disabled={!words.trim()}>
                  Say it
                </button>
              </form>
            </>
          )}
          {data.step && (
            <div aria-live="polite">
              <h3>One first step</h3>
              <p>
                A look at <bdi>{data.step.title}</bdi>
              </p>
              {data.step.fallback && <p>This came first in your plan’s own order.</p>}
              <button type="button" disabled={running} onClick={() => act("task")}>
                Open task
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
