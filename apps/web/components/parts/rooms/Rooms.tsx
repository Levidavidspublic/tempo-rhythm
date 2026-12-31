"use client";
import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Help } from "../../coach-crisis/Help";
import { Context } from "../../flow/ui";
import { Drafts, openDrafts } from "../../flow/Pages";
import { RoomHelp, useRoomDraft } from "./Draft";
import { activeMention, matchAgents, insertMention } from "../../rooms/mention";
import { inbox } from "../../../lib/parts/rooms/door";
import { draftSafety, starters, type Room, type State } from "../../../lib/parts/rooms/state";
import type { View } from "../../../lib/parts/rooms/session";
import { EarlierWork } from "./Earlier";
import { Decision, Offer } from "./Cards";
import { Settings, MyHours, form, type Send } from "./Settings";
import "./rooms.css";

function Create({ send, count }: { send: Send; count: number }) {
  const [pick, set] = useState<number>();
  const draft = useRoomDraft("create:" + pick, send);
  const row = pick === undefined ? null : starters[pick];
  return (
    <section>
      <h2>{count ? "Make a room" : "Start with one room"}</h2>
      <p>Pick just what you need. You can rename it.</p>
      {["Everyday", "Working for yourself"].map((title, i) => (
        <div key={title}>
          <h3>{title}</h3>
          {starters.map(
            ([name, , icon], j) =>
              j < 5 === (i === 0) && (
                <button type="button" key={name} aria-pressed={pick === j} onClick={() => set(j)}>
                  {icon} {name}
                </button>
              )
          )}
        </div>
      ))}
      <button type="button" onClick={() => set(-1)}>
        Make my own
      </button>
      {pick !== undefined && (
        <form
          key={pick}
          onSubmit={async (e) => {
            const f = form(e);
            if (
              await draft.save({
                op: "create",
                title: f.get("title"),
                purpose: f.get("goal"),
                icon: row?.[2] ?? "○",
                health: row?.[0] === "Health admin",
                confirm: f.has("confirm"),
              })
            )
              set(undefined);
          }}
        >
          {draft.help("title")}
          <label>
            Name
            <WritingInput {...draft.field("title", row?.[0])} maxLength={120} required />
          </label>
          {draft.help("goal")}
          <label>
            Purpose in one sentence
            <WritingInput {...draft.field("goal", row?.[1])} required maxLength={240} />
          </label>
          {count >= 5 && (
            <label>
              <input type="checkbox" required name="confirm" />
              Five or fewer is easier to follow. Make another?
            </label>
          )}
          <button type="submit" className="lit">
            Make room
          </button>
        </form>
      )}
    </section>
  );
}

function Talk({
  r,
  send,
  simple,
  share,
}: {
  r: Room;
  send: Send;
  simple: boolean;
  share: (id: string) => void;
}) {
  const draft = useRoomDraft("talk:" + r.id, send);
  const text = draft.fields.goal ?? "";
  const [kind, choose] = useState("Talk");
  const [fileError, fileWarn] = useState("");
  const mention = activeMention(text, text.length);
  return (
    <>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await draft.save({ op: "post", room: r.id, kind, text });
        }}
      >
        {!simple && (
          <label>
            Save as
            <select value={kind} onChange={(e) => choose(e.target.value)}>
              <option>Talk</option>
              <option value="Tasks">Job</option>
              <option value="Files">File note</option>
            </select>
          </label>
        )}
        {kind === "Files" && (
          <label>
            Read a text file into the box
            <input
              type="file"
              accept=".txt,text/plain"
              disabled={!!text}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                event.target.value = "";
                try {
                  if (file.size > 16000 || !file.name.toLowerCase().endsWith(".txt")) throw Error();
                  const content =
                    file.name +
                    " — " +
                    new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
                  if (content.length > 4000 || content.includes("\0")) throw Error();
                  fileWarn("");
                  if (!draft.current().goal) draft.write("goal", content);
                } catch {
                  fileWarn(
                    "Use a short UTF-8 text file, up to 4,000 characters including its name."
                  );
                }
              }}
            />
          </label>
        )}
        {fileError && <output>{fileError}</output>}
        <button type="button" onClick={() => draft.openHelp("goal")}>
          Help is available
        </button>
        <label>
          What do you need?
          <WritingArea {...draft.field("goal")} required dir="auto" maxLength={4000} />
        </label>
        {draft.help("goal")}
        {mention &&
          matchAgents(r.places, mention.query).map((a) => (
            <button
              type="button"
              key={a.handle}
              onClick={() =>
                draft.write("goal", insertMention(text, mention, text.length, a.handle).text)
              }
            >
              @{a.handle}
            </button>
          ))}
        <button type="submit">{kind === "Talk" ? "Ask" : "Save"}</button>
      </form>
      {!simple && (
        <button type="button" onClick={() => share("")}>
          Ask another room
        </button>
      )}
    </>
  );
}
function History({ s, r }: { s: State; r?: Room }) {
  const [q, set] = useState("");
  const logs = s.history.filter(
    (x) =>
      (!r || x.room === r.id || x.room === "*") &&
      JSON.stringify(x).toLowerCase().includes(q.toLowerCase())
  );
  return (
    <details>
      <summary>History and download</summary>
      <label>
        Search history
        <WritingInput type="search" value={q} onChange={(e) => set(e.target.value)} />
      </label>
      <button
        type="button"
        onClick={() => {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(
            new Blob([JSON.stringify(r ? { room: r, history: logs } : s, null, 2)], {
              type: "application/json",
            })
          );
          link.download = "rooms.json";
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        }}
      >
        Download
      </button>
      {logs.reverse().map((x) => (
        <details key={x.at + x.room + x.what}>
          <summary>
            {x.what} · {new Date(x.at).toLocaleString()}
          </summary>
          {x.details ?? "You"}
        </details>
      ))}
    </details>
  );
}
export default function Rooms() {
  const [view, set] = useState<View>();
  const [selected, open] = useState<string>();
  const [tab, switchTab] = useState("Talk");
  const [share, offer] = useState<string>();
  const [filter, show] = useState("");
  const [help, assist] = useState("");
  const workspace = useContext(Drafts);
  const owner = useRef(useContext(Context)?.uid);
  const access = useRef(0);
  const [standalone, setStandalone] = useState<ReturnType<typeof openDrafts> | null>(null);
  const [message, tell] = useState("");
  const [answer, reply] = useState("");
  const latest = useRef(0);
  const send = useCallback<Send>(
    async (c) => {
      const quiet = c.op === "read" && !!latest.current;
      if (c.op !== "stopAll" && c.op !== "stop" && c.op !== "read") {
        const fixed = draftSafety(c);
        if (fixed) {
          if (fixed === "help") assist("header");
          else tell(fixed);
          return false;
        }
      }
      try {
        const generation = access.current;
        const res = await fetch("/api/rooms/life", {
          method: "POST",
          headers: { "content-type": "application/json", "x-tempo-session": "1" },
          body: JSON.stringify({ ...c, revision: latest.current }),
        });
        if (generation !== access.current) return false;
        if (res.status === 403) {
          access.current++;
          set(undefined);
          latest.current = 0;
          assist("");
          tell("Sign in to open your rooms.");
          return false;
        }
        const data = await res.json();
        if (!res.ok) {
          if (data.error === "help") assist("header");
          else tell(data.error ?? "Check this before you try again.");
          return false;
        }
        if (generation !== access.current) return false;
        if (owner.current && owner.current !== data.owner) {
          set(undefined);
          tell("Your account changed. Reload to open your rooms.");
          return false;
        }
        owner.current = data.owner;
        if (data.revision < latest.current) return false;
        latest.current = data.revision;
        if (!workspace && !standalone) setStandalone(openDrafts(data.owner));
        if (c.op === "stop" || c.op === "stopAll") {
          set((previous) =>
            previous ? { ...previous, state: data.state, revision: data.revision } : data
          );
        } else set(data);
        if (!quiet) {
          if (c.op === "create") {
            open(data.state.rooms.at(-1).id);
            offer(undefined);
          }
          if (c.op === "archive") open("");
          if (c.op === "offer") {
            open(c.room ?? "");
            requestAnimationFrame(() =>
              document
                .querySelector(".lifeRooms .decision button.lit")
                ?.scrollIntoView({ block: "center" })
            );
          }
          if (c.op === "stopAll")
            tell(
              "Stopped room jobs.\nAlready done · " +
                data.state.jobs.filter((j: { status: string }) => j.status === "Done").length +
                " · $0 spent here.\nCan't confirm · " +
                (data.stopped
                  ?.filter((x: { confirmed: boolean }) => !x.confirmed)
                  .map((x: { name: string }) => x.name)
                  .join(", ") || "outside programs")
            );
          else tell(c.op === "read" ? "" : "Saved.");
          reply(data.reply ?? "");
        }
        return true;
      } catch {
        tell("Not sent. Your words are kept.");
        return false;
      }
    },
    [workspace, standalone]
  );
  const action = useRef(send);
  useEffect(() => {
    action.current = send;
  }, [send]);
  useEffect(() => {
    const load = () => void action.current({ op: "read" });
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);
  const s = view?.state;
  const rooms = s?.rooms.filter((r) => !r.archived) ?? [];
  const r = selected === undefined ? rooms[0] : s?.rooms.find((x) => x.id === selected);
  const simple = s?.mode === "Simple",
    advanced = s?.mode === "Advanced";
  const list =
    s && view
      ? inbox(s, view.existing).filter(
          (item) => !filter || s.cards.some((c) => c.id === item.id && c.from === filter)
        )
      : [];
  const editable = view?.book.plan === 50;
  function enter(id: string) {
    open(id);
    switchTab("Talk");
    offer(undefined);
    tell("");
    reply("");
    show("");
  }
  const content = (
    <div className="lifeRooms">
      <header>
        {!workspace && <h1>Agents’ room</h1>}
        <span>One room for each part of life.</span>
        <button type="button" onClick={() => send({ op: "stopAll" })}>
          Stop everyone
        </button>
        <button type="button" onClick={() => assist("header")}>
          Help
        </button>
      </header>
      {help === "header" && <Help close={() => assist("")} />}
      <output>{message}</output>
      {!view || !s ? (
        <>
          {!message ? (
            "Opening rooms…"
          ) : (
            <button type="button" onClick={() => send({ op: "read" })}>
              Try again
            </button>
          )}
        </>
      ) : (
        <>
          {view.unavailable && <p>Some accounts or requests could not load.</p>}
          {!editable && <p>Read and download only.</p>}
          <nav className="places" aria-label="Choose a room">
            {rooms.map((x) => (
              <button
                type="button"
                className="place"
                key={x.id}
                aria-pressed={x.id === r?.id}
                onClick={() => enter(x.id)}
              >
                <span aria-hidden="true">{x.icon}</span>
                {x.title}
                {s.cards.some((c) => c.from === x.id && c.status === "Waiting for your yes") && (
                  <strong>asks you</strong>
                )}
              </button>
            ))}
          </nav>
          <div className="roomGrid">
            <section className="roomMain">
              {r && (
                <>
                  <h2>{r.title}</h2>
                  {!simple && (
                    <div className="tabs">
                      {["Talk", "Tasks", "Files"].map((t) => (
                        <button
                          type="button"
                          key={t}
                          aria-pressed={tab === t}
                          onClick={() => switchTab(t)}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
              {simple && <h2>Who needs me?</h2>}
              {advanced && (
                <label>
                  Show requests
                  <select value={filter} onChange={(e) => show(e.target.value)}>
                    <option value="">All rooms</option>
                    {rooms.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!list.length && !view.unavailable && <p>Nothing needs you.</p>}
              {list.slice(0, simple ? 1 : undefined).map((item) => {
                const c = s.cards.find((x) => x.id === item.id);
                if (!c)
                  return (
                    <p key={item.id}>
                      <a href="/needs-you">{item.text}</a>
                    </p>
                  );
                const from = s.rooms.find((x) => x.id === c.from);
                if (!editable || (r?.id !== c.from && from?.health))
                  return (
                    <button type="button" key={c.id} onClick={() => enter(c.from)}>
                      Something waits in {from?.title}
                    </button>
                  );
                return <Decision key={c.id + c.version + c.goal} {...{ s, c, send }} />;
              })}
              {r ? (
                <section key={r.id}>
                  {s.cards
                    .filter((c) => c.from === r.id && c.status === "Accepted")
                    .map((c) => (
                      <article key={c.id}>
                        <p>
                          <bdi>
                            @{c.asker} · {r.title}
                          </bdi>
                        </p>
                        <p dir="auto">{c.goal}</p>
                        {c.question && (
                          <p>
                            <bdi>@{c.agent}</bdi> · {c.question}
                          </p>
                        )}
                        {c.answer && <p>You · {c.answer}</p>}
                        <p>
                          <bdi>
                            @{c.agent} · {s.rooms.find((x) => x.id === c.to)?.title}
                          </bdi>
                        </p>
                        <p dir="auto">{r.entries.find((e) => e.id === c.id)?.text}</p>
                        <p>
                          {c.account} · {c.model} · $0
                        </p>
                        <button type="button" onClick={() => offer(c.id)}>
                          Send this to…
                        </button>
                      </article>
                    ))}
                  <p dir="auto">{r.purpose}</p>
                  <p>{r.brief}</p>
                  <p>
                    {r.places.map((a) => "@" + a.handle).join(" · ")} · Example answers · Limit USD{" "}
                    {r.policy.day / 100} a day
                  </p>
                  {editable && !r.archived && (
                    <>
                      <button
                        type="button"
                        onClick={() => send({ op: r.stopped ? "start" : "stop", room: r.id })}
                      >
                        {r.stopped ? "Start room" : "Stop room"}
                      </button>
                      {share !== undefined ? (
                        <Offer
                          {...{ r, rooms, send }}
                          key={share}
                          chosen={share}
                          close={() => offer(undefined)}
                        />
                      ) : (
                        <Talk {...{ r, send, simple }} share={offer} />
                      )}
                      <p aria-live="polite">{answer}</p>
                    </>
                  )}
                  {r.entries
                    .filter(
                      (e) =>
                        !s.cards.some((c) => c.id === e.id) &&
                        (simple || tab === "Talk" || e.kind === tab)
                    )
                    .slice()
                    .reverse()
                    .map((e) => (
                      <article key={e.id}>
                        <strong>
                          {e.by} · {e.kind}
                        </strong>
                        <p dir="auto">{e.text}</p>
                        {e.account && (
                          <details>
                            <summary>Account and cost</summary>
                            {e.account} · {e.model} · $0
                          </details>
                        )}
                        {editable && !r.archived && (
                          <>
                            {e.kind === "Tasks" && (
                              <button
                                type="button"
                                onClick={() => send({ op: "toggle", room: r.id, id: e.id })}
                              >
                                {e.done ? "Undo" : "Done"}
                              </button>
                            )}
                            <button type="button" onClick={() => offer(e.id)}>
                              Send this to…
                            </button>
                          </>
                        )}
                      </article>
                    ))}
                  {editable && !r.archived && (
                    <>
                      <EarlierWork room={r.id} send={send} />
                      <Settings {...{ r, send, simple, advanced }} book={view.book} h={s.hours} />
                      <details>
                        <summary>Archive room</summary>
                        <button type="button" onClick={() => send({ op: "archive", room: r.id })}>
                          Stop jobs and archive
                        </button>
                      </details>
                    </>
                  )}
                </section>
              ) : (
                <>
                  {rooms.length > 0 && <h2>Your rooms</h2>}
                  {rooms.map((x, i) => (
                    <article
                      key={x.id}
                      draggable={editable}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", x.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        void send({
                          op: "move",
                          room: e.dataTransfer.getData("text/plain"),
                          to: s.rooms.indexOf(x),
                        });
                      }}
                    >
                      <button
                        type="button"
                        className="name"
                        data-colour={x.colour}
                        onClick={() => enter(x.id)}
                      >
                        {x.icon} {x.title}
                      </button>
                      <p dir="auto">{x.purpose}</p>
                      {editable && !simple && (
                        <>
                          {i > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                send({
                                  op: "move",
                                  room: x.id,
                                  to: s.rooms.indexOf(rooms[i - 1]),
                                })
                              }
                            >
                              Move up
                            </button>
                          )}
                          {i < rooms.length - 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                send({
                                  op: "move",
                                  room: x.id,
                                  to: s.rooms.indexOf(rooms[i + 1]),
                                })
                              }
                            >
                              Move down
                            </button>
                          )}
                        </>
                      )}
                    </article>
                  ))}
                  {editable && (
                    <>
                      <Create send={send} count={rooms.length} />
                      <MyHours h={s.hours} send={send} />
                    </>
                  )}
                  {s.rooms
                    .filter((x) => x.archived)
                    .map((x) => (
                      <button type="button" key={x.id} onClick={() => enter(x.id)}>
                        Archived · {x.title}
                      </button>
                    ))}
                  <a href="/rooms">Open earlier rooms</a>
                </>
              )}
            </section>
            <aside className="roomSide">
              {(!simple || s.jobs.some((j) => j.status === "Working")) && (
                <>
                  <details open>
                    <summary>Waiting for you · {list.length}</summary>
                    {list.map((item) => {
                      const card = s.cards.find((c) => c.id === item.id);
                      const from = rooms.find((x) => x.id === card?.from);
                      return card ? (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            enter(card.from);
                            document
                              .getElementById("roomDecision-" + card.id)
                              ?.scrollIntoView({ block: "center" });
                          }}
                        >
                          {from?.health
                            ? "Something waits in Health admin"
                            : from?.title + " · " + item.text}
                        </button>
                      ) : (
                        <a key={item.id} href="/needs-you">
                          {item.text}
                        </a>
                      );
                    })}
                  </details>
                  {(["Working", "Done", "Stopped", "No news"] as const).map((status) => {
                    const rows = s.jobs.filter(
                      (j) =>
                        (j.status === "Working" && Date.now() - j.at > 120000
                          ? "No news"
                          : j.status) === status
                    );
                    if (!rows.length && status !== "Working" && status !== "Done") return null;
                    return (
                      <details key={status} open>
                        <summary>
                          {status} · {rows.length}
                        </summary>
                        {rows.map((j) => (
                          <p key={j.id}>
                            @{j.agent} · {s.rooms.find((x) => x.id === j.to)?.title} ·{" "}
                            {Date.now() - j.at > 120000 && j.status === "Working"
                              ? "No news"
                              : j.status}{" "}
                            · {new Date(j.at).toLocaleTimeString()} ·{" "}
                            {s.rooms.some((x) => x.health && (x.id === j.from || x.id === j.to))
                              ? "Something waits in Health admin"
                              : j.goal}{" "}
                            · {j.account}
                            {j.status === "Working" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => send({ op: "stop", room: j.from, job: j.id })}
                                >
                                  Stop job
                                </button>
                                {s.cards.some(
                                  (c) => c.id === j.id && !c.question && c.status === "Working"
                                ) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      send({
                                        op: "question",
                                        room: j.from,
                                        id: j.id,
                                        text: "What should I focus on first?",
                                      })
                                    }
                                  >
                                    Ask one example question
                                  </button>
                                )}
                                {s.cards.find((c) => c.id === j.id)?.status === "Working" && (
                                  <button
                                    type="button"
                                    onClick={() => send({ op: "finish", room: j.from, id: j.id })}
                                  >
                                    Run example step
                                  </button>
                                )}
                              </>
                            )}
                          </p>
                        ))}
                      </details>
                    );
                  })}
                </>
              )}
              {r && (
                <button type="button" onClick={() => enter("")}>
                  All rooms
                </button>
              )}
              {editable && (
                <label>
                  View{" "}
                  <select
                    value={s.mode}
                    onChange={(e) => send({ op: "mode", mode: e.target.value })}
                  >
                    <option>Simple</option>
                    <option>Standard</option>
                    <option>Advanced</option>
                  </select>
                </label>
              )}
            </aside>
          </div>
          <History s={s} r={r} />
          <datalist id="room-models">
            <option>Fast</option>
            <option>Careful</option>
          </datalist>
        </>
      )}
    </div>
  );
  return (
    <Drafts.Provider value={workspace ?? standalone}>
      <RoomHelp.Provider value={{ active: help, show: assist }}>{content}</RoomHelp.Provider>
    </Drafts.Provider>
  );
}
