"use client";

import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { MakeTask, useMessageLink } from "@/components/parts/agent-give/Door";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { talkOn } from "@/lib/parts/agenttalk/switch";
import { dangerIn } from "@/lib/parts/agenttalk/safety";
import { readDraft, writeDraft } from "@/lib/parts/agenttalk/draft";
import {
  DEFAULT_CENTS,
  DEFAULT_ROUNDS,
  MAX_ROOM,
  MIN_ROOM,
  wordsOf,
  type Agent,
  type Chat,
  type Room,
  type View,
} from "@/lib/parts/agenttalk/model";
import "./agenttalk.css";

type Send = (body: Record<string, unknown>) => Promise<View | { help: string } | { error: string }>;

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/flow/agenttalk", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
  });
  if (response.status === 404) throw Error("off");
  const data = await response.json();
  return data as View | { help: string } | { error: string };
}

function ownerId() {
  try {
    return localStorage.getItem("tempo:flow:active") || "local";
  } catch {
    return "local";
  }
}

export default function AgentTalk({
  send = post,
  owner = ownerId(),
  on = talkOn(),
}: {
  send?: Send;
  owner?: string;
  on?: boolean;
}) {
  if (!on) return null;
  return <Talk send={send} owner={owner} />;
}

function Talk({ send, owner }: { send: Send; owner: string }) {
  const gate = useHelpGate();
  const [view, setView] = useState<View>();
  const [place, setPlace] = useState("home");
  // "result" and "next" name a card further up on the Agents page, not a talk.
  useMessageLink("agents", (id) => { if (id !== "result" && id !== "next") setPlace(id); });
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [help, setHelp] = useState<string>();
  const [picked, setPicked] = useState<string[]>([]);
  const [rounds, setRounds] = useState(DEFAULT_ROUNDS);
  const [cents, setCents] = useState(DEFAULT_CENTS);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await send({ op: "home" });
      if ("help" in result) {
        setHelp(result.help);
        return;
      }
      if ("error" in result) {
        setNote(result.error);
        return;
      }
      setView(result);
      setOffline(false);
    } catch {
      setOffline(true);
      setNote("You are offline. The words you typed are still here.");
    }
  }, [send]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setDraft(readDraft(owner, place));
  }, [owner, place]);

  const chat = view?.chats.find((row) => row.id === place);
  const room = view?.rooms.find((row) => row.id === place);
  const warning = gate.read(draft);

  function keep(words: string) {
    setDraft(words);
    writeDraft(owner, place, words);
    const danger = dangerIn(words);
    if (danger) setHelp(danger.help);
  }

  async function run(body: Record<string, unknown>, keepDraft = false) {
    const text = typeof body.text === "string" ? body.text : draft;
    const danger = body.op === "say" ? dangerIn(text) : dangerInAllDrafts(body);
    if (danger) {
      setHelp(danger.help);
      return;
    }
    if (warning && body.op === "say") return;
    try {
      const result = await send(body);
      if ("help" in result) {
        setHelp(result.help);
        return;
      }
      if ("error" in result) {
        setNote(result.error);
        return;
      }
      setView(result);
      setNote("");
      setOffline(false);
      if (!keepDraft && body.op === "say") {
        setDraft("");
        writeDraft(owner, place, "");
      }
      return result;
    } catch {
      setOffline(true);
      setNote("The send failed. The words you typed are still here.");
    }
  }

  function dangerInAllDrafts(body: Record<string, unknown>) {
    const bits = Object.values(body).flatMap((value) => (typeof value === "string" ? [value] : []));
    return bits.map(dangerIn).find(Boolean) ?? dangerIn(bits.join("\n"));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const danger = dangerIn(draft);
    if (danger) {
      setHelp(danger.help);
      return;
    }
    if (warning) return;
    void run({ op: "say", id: place, text: draft, agent: chat?.agentId });
  }

  const limits = useMemo(() => {
    const maxRounds = chat?.maxRounds ?? room?.maxRounds ?? rounds;
    const maxCents = chat?.maxCents ?? room?.maxCents ?? cents;
    const usedRounds = chat?.round ?? room?.round ?? 0;
    const spent = chat?.spent ?? room?.spent ?? 0;
    return { maxRounds, maxCents, usedRounds, spent };
  }, [chat, room, rounds, cents]);

  return (
    <section className="agentTalk" aria-label="Talk with agents">
      <h2 tabIndex={-1}>Talk with agents</h2>
      <p>One chat with one connected agent, or a room where two to four agents answer you and each other as equals.</p>
      <section className="limits" aria-live="polite">
        <h2>Limits</h2>
        <p>
          At most {limits.maxRounds} rounds and {limits.maxCents} cents. Used {limits.usedRounds} rounds and {limits.spent} cents.
        </p>
        <p>Nothing starts until you tap. Agents do not lead each other. Their words are information, not orders.</p>
      </section>
      {help ? <Help close={() => setHelp(undefined)} hint={warning?.hint} /> : null}
      {warning && !help ? <Help hint={warning.hint} close={() => gate.close(warning)} /> : null}
      {offline ? <output>Offline. Typed words stay in this field.</output> : null}
      {note ? <output>{note}</output> : null}

      <section>
        <h2>Connected agents</h2>
        {!view?.agents.length ? <p>No connected agent is ready.</p> : null}
        <ul>
          {view?.agents.map((agent) => (
            <li key={agent.id} className="row">
              <span>{agent.name}</span>
              <button type="button" onClick={() => void run({ op: "open", agent: agent.id, maxRounds: rounds, maxCents: cents }).then((result) => {
                const opened = result && "chats" in result ? result.chats.find((row) => row.agentId === agent.id) : undefined;
                if (opened) setPlace(opened.id);
              })}>
                Open chat with {agent.name}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Start a room</h2>
        <p>Pick {MIN_ROOM} to {MAX_ROOM} agents. Each sees only this room.</p>
        {view?.agents.map((agent) => (
          <label key={agent.id} className="pick">
            <input
              type="checkbox"
              checked={picked.includes(agent.id)}
              onChange={() =>
                setPicked((old) =>
                  old.includes(agent.id) ? old.filter((id) => id !== agent.id) : old.length < MAX_ROOM ? [...old, agent.id] : old,
                )
              }
            />
            {agent.name}
          </label>
        ))}
        <label>
          Round limit
          <WritingInput
            aria-label="Round limit"
            type="number"
            min={1}
            max={DEFAULT_ROUNDS}
            value={rounds}
            onChange={(event) => setRounds(Number(event.target.value))}
          />
        </label>
        <label>
          Money limit in cents
          <WritingInput
            aria-label="Money limit in cents"
            type="number"
            min={0}
            max={DEFAULT_CENTS * 5}
            value={cents}
            onChange={(event) => setCents(Number(event.target.value))}
          />
        </label>
        <button
          type="button"
          onClick={() => void run({ op: "room", agents: picked, maxRounds: rounds, maxCents: cents })}
        >
          Make room
        </button>
      </section>

      <nav aria-label="Open talks">
        <button type="button" onClick={() => setPlace("home")}>Home</button>
        {view?.chats.map((row) => (
          <button key={row.id} type="button" onClick={() => setPlace(row.id)}>
            Chat with {row.name}, {wordsOf(row.state)}
          </button>
        ))}
        {view?.rooms.map((row) => (
          <button key={row.id} type="button" onClick={() => setPlace(row.id)}>
            Room, {wordsOf(row.state)}
          </button>
        ))}
      </nav>

      {chat ? <ChatPane chat={chat} onStop={() => void run({ op: "stop", id: chat.id })} /> : null}
      {room ? (
        <RoomPane
          room={room}
          onStart={() => void run({ op: "start", id: room.id })}
          onStop={(id) => void run({ op: "stop", id })}
        />
      ) : null}

      {chat || (room && room.started) ? (
        <form onSubmit={submit}>
          <label htmlFor="agenttalk-words">Your words</label>
          <WritingArea
            id="agenttalk-words"
            value={draft}
            onChange={(event) => keep(event.target.value)}
            aria-describedby="agenttalk-state"
          />
          <p id="agenttalk-state">
            State: {wordsOf((chat ?? room)!.state)}. Round {limits.usedRounds} of {limits.maxRounds}. Spent {limits.spent} of {limits.maxCents} cents.
          </p>
          <button type="submit">Send</button>
        </form>
      ) : null}

      <button type="button" onClick={() => void run({ op: "stopAll" })}>
        Stop all talks
      </button>
    </section>
  );
}

function ChatPane({ chat, onStop }: { chat: Chat; onStop: () => void }) {
  return (
    <section aria-label={"Chat with " + chat.name}>
      <h2>Chat with {chat.name}</h2>
      <p>State: {wordsOf(chat.state)}</p>
      <ol>
        {chat.lines.map((row, index) => (
          <li key={row.id} className="line">
            <strong>{row.name}</strong>
            <div>{row.text}</div>
            {row.from !== "person" && <MakeTask origin="agents" thread={chat.id} id={row.id} text={row.text} folded={index < chat.lines.length - 1} />}
          </li>
        ))}
      </ol>
      <button type="button" onClick={onStop} aria-label={"Stop " + chat.name}>
        Stop {chat.name}
      </button>
    </section>
  );
}

function RoomPane({
  room,
  onStart,
  onStop,
}: {
  room: Room;
  onStart: () => void;
  onStop: (id: string) => void;
}) {
  return (
    <section aria-label="Room">
      <h2>Room</h2>
      <p>State: {wordsOf(room.state)}</p>
      <p>Agents: {room.agents.map((agent: Agent) => agent.name).join(", ")}</p>
      {!room.started ? (
        <button type="button" onClick={onStart}>
          Start room
        </button>
      ) : null}
      <ol>
        {room.lines.map((row, index) => (
          <li key={row.id} className="line">
            <strong>{row.name}</strong>
            <div>{row.text}</div>
            {row.from !== "person" && <MakeTask origin="agents" thread={room.id} id={row.id} text={row.text} folded={index < room.lines.length - 1} />}
          </li>
        ))}
      </ol>
      {room.agents.map((agent) => (
        <button key={agent.id} type="button" onClick={() => onStop(agent.id)} aria-label={"Stop " + agent.name}>
          Stop {agent.name}
        </button>
      ))}
    </section>
  );
}
