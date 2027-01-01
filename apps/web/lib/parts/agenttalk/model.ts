export const STATES = ["waiting", "working", "answered", "stopped", "failed"] as const;
export type TalkState = (typeof STATES)[number];

export const STATE_WORDS: Record<TalkState, string> = {
  waiting: "Waiting",
  working: "Working",
  answered: "Answered",
  stopped: "Stopped",
  failed: "Failed",
};

export const DEFAULT_ROUNDS = 8;
export const DEFAULT_CENTS = 100;
export const MAX_ROUNDS = 8;
export const MAX_CENTS = 500;
export const MAX_WORDS = 4000;
export const MIN_ROOM = 2;
export const MAX_ROOM = 4;
export const REPLY_CENTS = 1;

export type Agent = { id: string; name: string };
export type Line = {
  id: string;
  from: "person" | string;
  name: string;
  text: string;
  round: number;
};
/** The one job in Work together that an agent has for the message of this round. */
export type Job = { id: string; agent: string };
export type Chat = {
  job?: Job;
  id: string;
  agentId: string;
  name: string;
  state: TalkState;
  round: number;
  spent: number;
  maxRounds: number;
  maxCents: number;
  lines: Line[];
  pending?: string;
};
export type Room = {
  job?: Job;
  id: string;
  agents: Agent[];
  state: TalkState;
  round: number;
  spent: number;
  maxRounds: number;
  maxCents: number;
  started: boolean;
  stopped: string[];
  lines: Line[];
};
export type Book = {
  chats: Chat[];
  rooms: Room[];
};
export type View = Book & {
  revision: number;
  agents: Agent[];
  maxRounds: number;
  maxCents: number;
};

export function emptyBook(): Book {
  return { chats: [], rooms: [] };
}

export function wordsOf(state: TalkState) {
  return STATE_WORDS[state];
}

export function clampRounds(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 1) return DEFAULT_ROUNDS;
  return Math.min(n, MAX_ROUNDS);
}

export function clampCents(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 0) return DEFAULT_CENTS;
  return Math.min(n, MAX_CENTS);
}

export function ownAgents(agents: Agent[], ids: string[]) {
  const known = new Map(agents.map((agent) => [agent.id, agent]));
  const picked: Agent[] = [];
  for (const id of ids) {
    const agent = known.get(id);
    if (!agent || picked.some((row) => row.id === id)) return null;
    picked.push(agent);
  }
  return picked;
}

export function roomReady(ids: unknown, agents: Agent[]) {
  if (!Array.isArray(ids) || ids.length < MIN_ROOM || ids.length > MAX_ROOM) return null;
  if (!ids.every((id) => typeof id === "string")) return null;
  return ownAgents(agents, ids);
}

function line(from: Line["from"], name: string, text: string, round: number): Line {
  return { id: crypto.randomUUID(), from, name, text, round };
}

export function openChat(book: Book, agent: Agent, maxRounds: number, maxCents: number): Chat {
  const existing = book.chats.find((chat) => chat.agentId === agent.id);
  if (existing) return existing;
  const chat: Chat = {
    id: crypto.randomUUID(),
    agentId: agent.id,
    name: agent.name,
    state: "waiting",
    round: 0,
    spent: 0,
    maxRounds,
    maxCents,
    lines: [],
  };
  book.chats.push(chat);
  return chat;
}

export function openRoom(
  book: Book,
  agents: Agent[],
  maxRounds: number,
  maxCents: number,
): Room {
  const room: Room = {
    id: crypto.randomUUID(),
    agents,
    state: "waiting",
    round: 0,
    spent: 0,
    maxRounds,
    maxCents,
    started: false,
    stopped: [],
    lines: [],
  };
  book.rooms.push(room);
  return room;
}

export function canStart(place: { state: TalkState; round: number; spent: number; maxRounds: number; maxCents: number }) {
  if (place.state === "stopped") return "This talk is stopped.";
  if (place.round >= place.maxRounds) return "The round limit is used up.";
  if (place.spent >= place.maxCents) return "The money limit is used up.";
  return null;
}

export function personSays(chat: Chat, text: string) {
  const blocked = canStart(chat);
  if (blocked) return blocked;
  chat.round += 1;
  chat.state = "working";
  chat.pending = chat.agentId;
  chat.lines.push(line("person", "You", text, chat.round));
  return null;
}

export function startRoom(room: Room) {
  if (room.started) return "This room is already open.";
  room.started = true;
  room.state = "waiting";
  return null;
}

export function personRound(room: Room, text: string) {
  if (!room.started) return "Start the room with a tap first.";
  const blocked = canStart(room);
  if (blocked) return blocked;
  room.round += 1;
  room.state = "working";
  room.lines.push(line("person", "You", text, room.round));
  return null;
}

export function liveAgents(room: Room) {
  return room.agents.filter((agent) => !room.stopped.includes(agent.id));
}

/** Room transcript only. Nothing from another chat or room. */
export function roomHeard(room: Room) {
  return room.lines.map((row) => row.name + ": " + row.text).join("\n");
}

export function chatHeard(chat: Chat) {
  return chat.lines.map((row) => row.name + ": " + row.text).join("\n");
}

export function takeAnswer(
  place: Chat | Room,
  agentId: string,
  name: string,
  text: string,
  cents: number,
) {
  if (place.state === "stopped") return "stopped";
  if ("stopped" in place && place.stopped.includes(agentId)) return "stopped";
  if ("agentId" in place && place.agentId !== agentId) return "wrong";
  if ("agents" in place && !place.agents.some((agent) => agent.id === agentId)) return "wrong";
  if (place.spent + cents > place.maxCents) {
    place.state = "failed";
    return "limit";
  }
  place.spent += cents;
  place.lines.push(line(agentId, name, text, place.round));
  if ("pending" in place) place.pending = undefined;
  const waiting =
    "agents" in place
      ? liveAgents(place).some((agent) => !place.lines.some((row) => row.from === agent.id && row.round === place.round))
      : false;
  place.state = waiting ? "working" : "answered";
  return null;
}

export function stopOne(book: Book, id: string) {
  const chat = book.chats.find((row) => row.id === id || row.agentId === id);
  if (chat) {
    chat.state = "stopped";
    chat.pending = undefined;
    return chat;
  }
  for (const room of book.rooms) {
    if (room.id === id) {
      room.state = "stopped";
      room.stopped = room.agents.map((agent) => agent.id);
      return room;
    }
    if (room.agents.some((agent) => agent.id === id) && room.state !== "stopped") {
      if (!room.stopped.includes(id)) room.stopped.push(id);
      if (liveAgents(room).length === 0) room.state = "stopped";
      return room;
    }
  }
  return null;
}

export function stopAll(book: Book) {
  for (const chat of book.chats) {
    chat.state = "stopped";
    chat.pending = undefined;
  }
  for (const room of book.rooms) {
    room.state = "stopped";
    room.stopped = room.agents.map((agent) => agent.id);
  }
}

export function asPlain(text: string) {
  return text.replaceAll("<", "‹").replaceAll(">", "›");
}
