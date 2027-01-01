import type { NextRequest } from "next/server";
import { talkOn } from "../../../parts/agenttalk/switch";
import { dangerInAll } from "../../../parts/agenttalk/safety";
import {
  type Agent,
  type Book,
  type View,
  MAX_WORDS,
  REPLY_CENTS,
  chatHeard,
  clampCents,
  clampRounds,
  emptyBook,
  liveAgents,
  openChat,
  openRoom,
  ownAgents,
  personRound,
  personSays,
  roomHeard,
  roomReady,
  startRoom,
  stopAll,
  stopOne,
  takeAnswer,
} from "../../../parts/agenttalk/model";
import { readBodyLimited } from "../../read-body";
import { isAgent, readBetaIdentity } from "../../../access/session";
import { betaAccess } from "../../../insforge/beta-admission";
import { propose } from "../flow/proposals";
import { reply, rpc, type Input, type Rpc } from "../connect";

export type Speaker = (ask: {
  agent: Agent;
  heard: string;
  room: boolean;
}) => Promise<{ text: string; cents?: number; proposal?: { title: string; body: string } } | { waiting: true } | { failed: true }>;

const closed = () => reply({}, 404);
const bad = (message: string, status = 400) => reply({ error: message }, status);

function stringsIn(value: unknown, into: string[] = []): string[] {
  if (typeof value === "string") into.push(value);
  else if (Array.isArray(value)) for (const item of value) stringsIn(item, into);
  else if (value && typeof value === "object") for (const item of Object.values(value)) stringsIn(item, into);
  return into;
}

async function loadAgents(u: string, db: Rpc): Promise<Agent[]> {
  try {
    const board = await db("crew", { u, h: null, op: "list", a: { op: "list" } });
    const rows = Array.isArray(board.agents) ? board.agents : [];
    return rows.flatMap((row) => {
      if (!row || typeof row !== "object") return [];
      const item = row as { id?: unknown; name?: unknown };
      return typeof item.id === "string" && typeof item.name === "string" ? [{ id: item.id, name: item.name }] : [];
    });
  } catch {
    return [];
  }
}

async function loadBook(u: string, db: Rpc) {
  const snap = await db("part_agenttalk_state", { u, expected: null, next_body: null });
  const body = snap.body && typeof snap.body === "object" ? (snap.body as Book) : emptyBook();
  return {
    revision: typeof snap.revision === "number" ? snap.revision : 0,
    book: {
      chats: Array.isArray(body.chats) ? body.chats : [],
      rooms: Array.isArray(body.rooms) ? body.rooms : [],
    },
  };
}

async function saveBook(u: string, db: Rpc, revision: number, book: Book) {
  return db("part_agenttalk_state", { u, expected: revision, next_body: book });
}

function viewOf(revision: number, book: Book, agents: Agent[]): View {
  return {
    revision,
    agents,
    chats: book.chats,
    rooms: book.rooms,
    maxRounds: clampRounds(undefined),
    maxCents: clampCents(undefined),
  };
}

async function speakFake(ask: { agent: Agent; heard: string; room: boolean }) {
  const last = ask.heard.trim().split("\n").at(-1) ?? "";
  const text = ask.room
    ? ask.agent.name + " sees only this room. " + last
    : ask.agent.name + " heard you. " + last;
  return { text, cents: REPLY_CENTS };
}

export async function defaultSpeaker(env = process.env): Promise<Speaker> {
  if (env.AI_PROVIDER === "fake" || env.NODE_ENV === "test") return speakFake;
  return async () => ({ waiting: true });
}

async function fillAnswers(
  place: Book["chats"][number] | Book["rooms"][number],
  speaker: Speaker,
  db: Rpc,
  u: string,
) {
  const room = "agents" in place;
  const agents = room ? liveAgents(place) : [{ id: place.agentId, name: place.name }];
  for (const agent of agents) {
    if (place.state === "stopped") return;
    if (room && place.stopped.includes(agent.id)) continue;
    if (place.lines.some((row) => row.from === agent.id && row.round === place.round)) continue;
    const heard = room ? roomHeard(place) : chatHeard(place);
    const said = await speaker({ agent, heard, room });
    if ((place.state as string) === "stopped" || (room && place.stopped.includes(agent.id))) return;
    if ("waiting" in said) {
      place.state = "working";
      return;
    }
    if ("failed" in said) {
      place.state = "failed";
      return;
    }
    const outcome = takeAnswer(place, agent.id, agent.name, said.text, said.cents ?? REPLY_CENTS);
    if (outcome === "stopped") return;
    if (said.proposal) {
      await propose(db, u, {
        items: [{
          kind: "task",
          title: said.proposal.title.slice(0, 200),
          payload: { title: said.proposal.title.slice(0, 200), description: said.proposal.body.slice(0, 2000) },
          confidence: 0.5,
          why: "An agent offered a change. Nothing is saved until you accept.",
        }],
        from: { area: "rooms", id: place.id },
      }).catch(() => undefined);
    }
  }
}

export async function act(
  u: string,
  input: Input,
  db: Rpc,
  speaker: Speaker,
): Promise<View | { help: string } | { error: string }> {
  const danger = dangerInAll(stringsIn(input));
  if (danger) return danger;

  const agents = await loadAgents(u, db);
  const op = input.op;
  if (op === "home") {
    const { revision, book } = await loadBook(u, db);
    return viewOf(revision, book, agents);
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const { revision, book } = await loadBook(u, db);
    const next: Book = structuredClone(book);
    const maxRounds = clampRounds(input.maxRounds);
    const maxCents = clampCents(input.maxCents);

    if (op === "open") {
      const picked = typeof input.agent === "string" ? ownAgents(agents, [input.agent]) : null;
      if (!picked) return { error: "Pick one of your connected agents." };
      openChat(next, picked[0], maxRounds, maxCents);
    } else if (op === "room") {
      const picked = roomReady(input.agents, agents);
      if (!picked) return { error: "Pick two to four of your connected agents." };
      openRoom(next, picked, maxRounds, maxCents);
    } else if (op === "start") {
      const room = next.rooms.find((row) => row.id === input.id);
      if (!room) return { error: "That room is not here." };
      const problem = startRoom(room);
      if (problem) return { error: problem };
    } else if (op === "say") {
      const text = typeof input.text === "string" ? input.text : "";
      if (!text.trim()) return { error: "Write something first." };
      if (text.length > MAX_WORDS) return { error: "That is too long to send." };
      const chat = next.chats.find((row) => row.id === input.id);
      const room = next.rooms.find((row) => row.id === input.id);
      if (chat) {
        if (input.agent && input.agent !== chat.agentId) return { error: "Words go only to that agent." };
        const problem = personSays(chat, text);
        if (problem) return { error: problem };
        await fillAnswers(chat, speaker, db, u);
      } else if (room) {
        const problem = personRound(room, text);
        if (problem) return { error: problem };
        await fillAnswers(room, speaker, db, u);
      } else return { error: "That talk is not here." };
    } else if (op === "answer") {
      const text = typeof input.text === "string" ? input.text : "";
      if (!text.trim() || text.length > MAX_WORDS) return { error: "Check the answer and try again." };
      const agentId = typeof input.agent === "string" ? input.agent : "";
      const chat = next.chats.find((row) => row.id === input.id);
      const room = next.rooms.find((row) => row.id === input.id);
      const place = chat ?? room;
      if (!place) return { error: "That talk is not here." };
      const name = agents.find((agent) => agent.id === agentId)?.name ?? "Agent";
      const outcome = takeAnswer(place, agentId, name, text, REPLY_CENTS);
      if (outcome === "stopped") return viewOf(revision, book, agents);
      if (outcome) return { error: "That answer does not belong here." };
    } else if (op === "stop") {
      if (typeof input.id !== "string" || !stopOne(next, input.id)) return { error: "Nothing to stop." };
    } else if (op === "stopAll") {
      stopAll(next);
    } else return { error: "Unknown action." };

    const saved = await saveBook(u, db, revision, next);
    if (saved.conflict) continue;
    const stored = saved.body && typeof saved.body === "object" ? (saved.body as Book) : next;
    return viewOf(typeof saved.revision === "number" ? saved.revision : revision + 1, stored, agents);
  }
  return { error: "This changed in another tab. Look again." };
}

export async function handle(request: NextRequest, db: Rpc = rpc, env = process.env) {
  if (!talkOn(env)) return closed();
  try {
    const raw = await readBodyLimited(request, 256 * 1024);
    if (raw !== null) {
      const dangerFirst = dangerInAll([raw]);
      if (dangerFirst) return reply(dangerFirst, 422);
    }
    if (
      request.headers.get("x-tempo-session") !== "1" ||
      request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      request.headers.has("authorization")
    )
      return reply({}, 403);
    if (raw === null) return bad("That is too long to send.", 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return bad("Check the words and try again.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return bad("Check the words and try again.");
    const input = body as Input;
    const danger = dangerInAll(stringsIn(input));
    if (danger) return reply(danger, 422);

    const identity = await readBetaIdentity(request);
    if (!identity || isAgent(identity) || betaAccess(identity) !== "approved") return reply({}, 403);
    if (["user", "person", "owner", "u", "role", "sender"].some((key) => key in input)) return bad("Check the words and try again.");

    const speaker = await defaultSpeaker(env);
    const out = await act(identity.user.id, input, db, speaker);
    if ("help" in out) return reply(out, 422);
    if ("error" in out) return bad(out.error, 409);
    return reply(out);
  } catch {
    return reply({ error: "Tempo could not keep this talk. Try again." }, 503);
  }
}
