"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Directory, View } from "../../../lib/parts/tabletalk/talk";
import { ProposalCard } from "../../flow/ProposalCard";
import "./talk.css";

async function post<T>(body: object): Promise<T> {
  const response = await fetch("/api/flow/tabletalk", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw Error();
  return response.json();
}

export default function TableTalk() {
  const [directory, setDirectory] = useState<Directory>();
  const [room, setRoom] = useState("");
  const [members, choose] = useState<string[]>([]);
  const [current, setCurrent] = useState<View>();
  const [error, fail] = useState(false);
  const [pending, setPending] = useState(false);
  const selected = useRef("");
  const [recipient, setRecipient] = useState("");
  const pendingWord = useRef<{ id: string; text: string; recipient: string } | null>(null);
  const [draft, write] = useState("");
  const t = current?.talk;
  const revision = current?.revision;
  const id = t?.id;
  const stopped = current?.membersChanged && t?.state !== "ended";
  const running = t?.state === "open" && !stopped;
  const waiting = current?.waiting;
  const busy = t?.busy;
  useEffect(() => {
    if (!id)
      post<Directory>({ op: "list" })
        .then(setDirectory)
        .catch(() => fail(true));
  }, [id]);
  const update = useCallback(async (key: string, body: object) => {
    try {
      const result = await post<View>({ ...body, id: key }).catch(async (error) => {
        if (!("op" in body) || body.op !== "next") throw error;
        const latest = await post<View>({ op: "read", id: key });
        if (!latest.membersChanged) throw error;
        return latest;
      });
      if (key !== selected.current) return;
      setCurrent((prev) =>
        prev &&
        (prev.revision > result.revision ||
          (prev.revision === result.revision && prev.membersChanged))
          ? prev
          : result
      );
      fail(false);
      return result;
    } catch {
      if (key === selected.current) fail(true);
    }
  }, []);
  async function enter(key: string, body: object) {
    selected.current = key;
    setPending(true);
    await update(key, body);
    setPending(false);
  }
  useEffect(() => {
    if (!id || !running || waiting || error) return;
    const timer = setTimeout(
      () => void update(id, { op: "next", revision }),
      busy ? Math.max(500, busy + 90000 - Date.now()) : 650
    );
    return () => clearTimeout(timer);
  }, [id, running, waiting, revision, busy, error, update]);
  useEffect(() => {
    if (!id || stopped || t?.state === "ended") return;
    const timer = setInterval(() => void update(id, { op: "read" }), 1250);
    return () => clearInterval(timer);
  }, [id, stopped, t?.state, update]);
  const log = useRef<HTMLDivElement>(null);
  const length = t?.messages.length;
  useEffect(() => {
    if (length && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [length]);
  const available = directory?.rooms.find((r) => r.id === room)?.members;
  return (
    <section className="tableTalk" aria-label="Table talk">
      {t?.help && (
        <p role="alert" dir="auto">
          {t.help}
        </p>
      )}
      {error && (
        <p role="alert">
          Talk unavailable.{" "}
          <button
            type="button"
            onClick={() => (id ? void update(id, { op: "read" }) : location.reload())}
          >
            Try again
          </button>
        </p>
      )}
      {t && current ? (
        <article>
          <header>
            <h2 dir="auto">{t.topic}</h2>
            <p>
              {t.count} of {t.turns} turns · Up to {Math.ceil(t.used / 100) / 100}¢ of {t.cents}¢
              used
            </p>
            <output>
              {stopped
                ? "A voice changed or left. The talk has stopped."
                : (t.line ??
                  (waiting ? `Waiting for @${waiting}` : running ? "Talking" : "Paused"))}
            </output>
          </header>
          {t.state !== "ended" && (
            <>
              <div className="talkActions">
                {!stopped && (
                  <button
                    type="button"
                    onClick={() =>
                      void update(t.id, { op: running ? "pause" : "resume", revision })
                    }
                  >
                    {running ? "Pause" : "Go on"}
                  </button>
                )}
                <button type="button" onClick={() => void update(t.id, { op: "end", revision })}>
                  End
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!draft.trim()) return;
                  const previous = pendingWord.current;
                  const word =
                    previous && previous.text === draft && previous.recipient === recipient
                      ? previous
                      : { id: crypto.randomUUID(), text: draft, recipient };
                  pendingWord.current = word;
                  const result = await update(t.id, {
                    op: "write",
                    revision,
                    text: draft,
                    messageId: word.id,
                    nextMemberId: recipient || undefined,
                  });
                  if (
                    pendingWord.current === word &&
                    result?.talk.messages.some((m) => m.messageId === word.id)
                  ) {
                    pendingWord.current = null;
                    write("");
                    setRecipient("");
                  }
                }}
              >
                <label>
                  Join in
                  <textarea
                    value={draft}
                    maxLength={1200}
                    onChange={(e) => {
                      pendingWord.current = null;
                      write(e.target.value);
                    }}
                  />
                </label>
                {!stopped && (
                  <>
                    <label>
                      Who answers next?
                      <select
                        value={recipient}
                        onChange={(e) => {
                          pendingWord.current = null;
                          setRecipient(e.target.value);
                        }}
                      >
                        <option value="">Next in the row</option>
                        {t.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} · @{m.handle}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p>
                      Pick a voice or use one @name. Otherwise, whoever waited longest goes next.
                    </p>
                  </>
                )}
                <button type="submit" disabled={!draft.trim()}>
                  Add my words
                </button>
              </form>
            </>
          )}
          {current.waiting && (
            <details>
              <summary>Outside turn</summary>
              <p>
                Talk {t.id} · revision {revision}
              </p>
            </details>
          )}
          <div ref={log} role="log" aria-label="Conversation">
            {t.messages.map((m, i) => (
              <div key={`${i}-${m.turn}`} className="talkWord">
                <strong>{m.speaker === "you" ? "You" : `@${m.speaker}`}</strong> ·{" "}
                {m.speaker === "you" ? "interjection" : m.turn} · {m.kind}
                <p dir="auto">{m.text}</p>
              </div>
            ))}
          </div>
          {t.state === "ended" && (
            <>
              <h3>In short</h3>
              <p>{current.summary}</p>
            </>
          )}
          {current.cards.map((proposal) => (
            <ProposalCard key={proposal.id} area="rooms" proposal={proposal} />
          ))}
          {(stopped || t.state !== "open") && (
            <button
              type="button"
              onClick={() => {
                selected.current = "";
                setCurrent(undefined);
                pendingWord.current = null;
                setRecipient("");
                write("");
              }}
            >
              Back to talks
            </button>
          )}
        </article>
      ) : (
        <>
          <h2>Table talk</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              void enter(crypto.randomUUID(), {
                op: "open",
                room,
                members,
                history: members.map((key) => Number(fields.get(key))),
                topic: fields.get("topic"),
                turns: Number(fields.get("turns")),
                cents: Number(fields.get("cents")),
              });
            }}
          >
            <label>
              Room
              <select
                required
                value={room}
                onChange={(e) => {
                  setRoom(e.target.value);
                  choose([]);
                }}
              >
                <option value="">Choose a room</option>
                {directory?.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Topic
              <textarea name="topic" required maxLength={1200} />
            </label>
            {available && (
              <fieldset>
                <legend>Choose 2 to 6 voices</legend>
                {available.map((m) => (
                  <div key={m.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={members.includes(m.id)}
                        disabled={members.length === 6 && !members.includes(m.id)}
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...members, m.id]
                              : members.filter((x) => x !== m.id)
                          )
                        }
                      />{" "}
                      {m.name} · @{m.handle}
                      {m.external ? " · outside" : ""}
                    </label>
                    {members.includes(m.id) && !m.external && (
                      <label>
                        Earlier messages for @{m.handle}
                        <input
                          name={m.id}
                          type="number"
                          required
                          min={0}
                          max={6}
                          defaultValue={6}
                        />
                      </label>
                    )}
                  </div>
                ))}
                {available.length < 2 && <p>This room needs at least two voices.</p>}
              </fieldset>
            )}
            <div className="talkActions">
              <label>
                Turns
                <input name="turns" type="number" required min={2} max={24} defaultValue={12} />
              </label>
              <label>
                Limit in cents
                <input name="cents" type="number" required min={1} max={25} defaultValue={25} />
              </label>
            </div>
            <button type="submit" disabled={pending || members.length < 2}>
              Start talking
            </button>
          </form>
          {directory?.recent.map((r) => (
            <button
              type="button"
              disabled={pending}
              key={r.id}
              onClick={() => void enter(r.id, { op: "read" })}
            >
              {r.topic}
            </button>
          ))}
        </>
      )}
    </section>
  );
}
