// Agent Hub room engine (contract P13, TRD §6.1–6.2).
// Posting a message: save it, read the @mentions, pick who answers, check the rule table,
// count hops, call each agent's adapter (in parallel), save the replies.
// Nothing here talks to a model directly: adapters do (room-adapters/*).
// The owner id `u` only ever comes from the server session.
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { chatWithBudget, rpcLedger } from "../../ai/budget";
import { didNotCome } from "../../ai/cut";
import { concern, conversationDose, conversationRoute } from "../../ai/crisis";
import { markedAnswer, leaveMedicine, MEDICINE_HISTORY, saysMedicine, talkOf, withoutMedicine } from "../../ai/dose";
import { markOf, HELP_MARK, LINES } from "../../ai/dose-lines";
import { userEndpointResolver } from "../../ai/byok";
import { withSaveRule } from "../../ai/now";
import { isFakeMode, type ChatInput } from "../../ai/provider";
import { type BriefEdit, editFromInput } from "../../rooms/brief";
import {
  type ApprovalRow,
  mergeNeedsYou,
  type NeedsYouItem,
  type NeedsYouJob,
} from "../../rooms/needs-you";
import { refusedHelp } from "../help-scan";
import { readBodyLimited } from "../read-body";
import { agents as agentsOp } from "./agents";
import { type Input, reply as json, owner, type Rpc, rpc } from "./connect";
import { appCall, type AppRequest, type Reviewed, reviewedTools } from "./room-apps";
import { builtinAdapter } from "./room-adapters/builtin";
import { type AgentsFn, executorAdapter } from "./room-adapters/executor";
import { fakeAdapter } from "./room-adapters/fake";
import {
  parseReply,
  SIGNATURE_HEADER,
  verifySignature,
  webhookAdapter,
} from "./room-adapters/webhook";
import { acceptBrief, autoPatchBrief, type BriefAnswer, type BriefChat, type RoundMessage, saveUserBrief } from "./room-brief";
import {
  type AgentKind,
  APPROVAL_REASONS,
  type ApprovalReason,
  isRoomHandle,
  isUuid,
  ROOM_VERBS,
  type RoomAgent,
  type RoomApproval,
  type RoomBrief,
  RoomInputError,
  type RoomMessage,
  type RoomVerb,
  roomCall,
  type TurnOwner,
} from "./rooms-db";

export type AdapterKind = AgentKind | "fake";

export type Envelope = {
  contract: "tempo-room/v1";
  roomId: string;
  to: string;
  turnId?: string;
  /** Echo this opaque id in the signed callback, even when omitting messageId and turnId. */
  callbackId?: string;
  from: { kind: "human" | "agent"; handle: string };
  verb: RoomVerb;
  text: string;
  brief: RoomBrief | null;
  history: { from: string; text: string }[];
  hop: number;
  /** The message this asks about. A webhook agent sends it back with a later answer. */
  messageId?: string;
  /** The task this message is about, when it has one (the Executor adapter needs it). */
  taskId?: string | null;
};

export type Reply = {
  kind: "final" | "progress" | "error" | "needs_you";
  text: string;
  /** The message that a later answer belongs to. */
  messageId?: string;
  artifact?: unknown;
  call?: AppRequest;
  approval?: { reason: string; message: string; requestId?: string; jobId?: string };
};

export interface RoomAdapter {
  kind: AdapterKind;
  send(env: Envelope, ctx: { signal: AbortSignal; agent: RoomAgent }): Promise<Reply>;
  stop?(roomId: string): Promise<void>;
}

export type RoomRule = {
  id?: string;
  from_handle: string;
  to_handle: string;
  verbs: string[];
  needs_approval: boolean;
};

export type RoomSnapshot = {
  room: { id: string; answer_rule: "conductor" | "all" | "none"; max_hops: number } & Input;
  agents: RoomAgent[];
  rules: RoomRule[];
  brief: RoomBrief | null;
  messages: RoomMessage[];
};

/** The handle used for a person in rules and history. Reserved, so never an agent. */
export const HUMAN = "human";
/** With answer_rule `conductor` and no mention, only this agent answers. */
export const CONDUCTOR = "conductor";
export const HISTORY_SIZE = 20;

// ---------- pure helpers ----------

const MENTION = /(^|[^A-Za-z0-9_@.-])@([a-z][a-z0-9-]{1,30})(?![a-z0-9-])/g;

/** `@handle` tokens in order, once each. `known` match agents in the room; `unknown` are shown greyed. */
export function parseMentions(
  text: string,
  agents: readonly Pick<RoomAgent, "handle">[]
): { known: string[]; unknown: string[] } {
  const handles = new Set(agents.map((a) => a.handle));
  const known: string[] = [];
  const unknown: string[] = [];
  for (const m of text.matchAll(MENTION)) {
    const h = m[2];
    if (known.includes(h) || unknown.includes(h)) continue;
    (handles.has(h) ? known : unknown).push(h);
  }
  return { known, unknown };
}

/** Who answers. Mentions win. A person with no mention follows the room's answer rule.
 *  An agent with no mention reaches nobody (so agents never loop by themselves). */
export function pickTargets(
  snap: Pick<RoomSnapshot, "room" | "agents">,
  mentions: readonly string[],
  sender: { kind: "human" | "agent"; handle: string }
): RoomAgent[] {
  const live = snap.agents.filter((a) => a.handle !== sender.handle);
  if (mentions.length > 0) return live.filter((a) => mentions.includes(a.handle));
  if (sender.kind === "agent") return [];
  if (snap.room.answer_rule === "conductor") return live.filter((a) => a.handle === CONDUCTOR);
  if (snap.room.answer_rule === "all") return live;
  return [];
}

/** Rule table check (TRD §3.3). Most specific matching row wins; on a tie, the stricter row.
 *  No row: `chat`, `report` and `ask` are allowed, `instruct` needs approval. */
export function needsApproval(
  rules: readonly RoomRule[],
  from: string,
  to: string,
  verb: RoomVerb
): boolean {
  let best: { score: number; needs: boolean } | null = null;
  for (const r of rules) {
    if (!r.verbs.includes(verb)) continue;
    if (r.from_handle !== "*" && r.from_handle !== from) continue;
    if (r.to_handle !== "*" && r.to_handle !== to) continue;
    const score = (r.from_handle === "*" ? 0 : 2) + (r.to_handle === "*" ? 0 : 1);
    if (!best || score > best.score || (score === best.score && r.needs_approval))
      best = { score, needs: r.needs_approval };
  }
  return best ? best.needs : verb === "instruct";
}

/** Plain "2 minutes" / "30 seconds" for the no-reply message. */
export function waitWords(seconds: number): string {
  if (seconds >= 60 && seconds % 60 === 0) {
    const m = seconds / 60;
    return `${m} minute${m === 1 ? "" : "s"}`;
  }
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}

export const noReplyText = (handle: string, seconds: number) =>
  `No reply from @${handle} in ${waitWords(seconds)}. Retry?`;

const asReason = (v: unknown, fallback: ApprovalReason): ApprovalReason =>
  typeof v === "string" && (APPROVAL_REASONS as readonly string[]).includes(v)
    ? (v as ApprovalReason)
    : fallback;

// ---------- in-flight calls, so Stop can abort them ----------

type Running = { u: string; control: AbortController; handle: string; turnId: string };
const inFlight = new Map<string, Set<Running>>();

function track(roomId: string, entry: Running) {
  let set = inFlight.get(roomId);
  if (!set) {
    set = new Set();
    inFlight.set(roomId, set);
  }
  set.add(entry);
  return () => {
    set.delete(entry);
    if (set.size === 0) inFlight.delete(roomId);
  };
}

/** Number of agent calls still running in a room, or for one agent in it (tests and the screens). */
export const runningIn = (roomId: string, handle?: string) => {
  const set = inFlight.get(roomId);
  if (!set) return 0;
  if (!handle) return set.size;
  let n = 0;
  for (const r of set) if (r.handle === handle) n++;
  return n;
};

// ---------- the engine ----------

export type EngineDeps = {
  tools?: Reviewed;
  db: Rpc;
  adapters: Partial<Record<AdapterKind, RoomAdapter>>;
  /** Pick the adapter for an agent. Default: by `agent.kind`. */
  adapterFor?: (agent: RoomAgent) => RoomAdapter | undefined;
  /** Milliseconds before an agent counts as offline. Default: `timeout_s` × 1000. */
  timeoutMs?: (agent: RoomAgent) => number;
  /** Executor jobs waiting for a yes (P15). Missing: the Needs-you list shows room cards only. */
  jobs?: JobsPort;
  /** The Fast model that suggests a change to the room brief after each round (P16). Missing: no suggestion. */
  briefChat?: BriefChat;
};

export type PostInput = {
  requestId?: string;
  room: string;
  sender: { kind: "human" | "agent"; handle: string };
  verb?: RoomVerb;
  body: string;
  /** The message this one answers; its hop + 1 becomes this hop (agent-to-agent). */
  parentHop?: number;
  taskId?: string | null;
};

export type TargetOutcome =
  | { handle: string; outcome: "reply"; message: RoomMessage | null; reply: Reply }
  | { handle: string; outcome: "approval"; reason: ApprovalReason; approvalId: string | null }
  | { handle: string; outcome: "offline" | "failed" | "stopped"; text: string };

export type PostResult =
  | { ok: false; error: string }
  | {
      ok: true;
      message: RoomMessage;
      replayed?: true;
      /** Code answered this message, also when only an earlier one names a medicine. */
      own?: true;
      ignored: string[];
      results: TargetOutcome[];
      /** Agent-to-agent follow-ups started by a reply's own @mentions. */
      followUps: PostResult[];
    };

async function snapshot(u: string, room: string, db: Rpc): Promise<RoomSnapshot | null> {
  const out = await roomCall(u, "get", { room }, db);
  if (!out.room) return null;
  return {
    room: out.room as RoomSnapshot["room"],
    agents: (out.agents as RoomAgent[]) ?? [],
    rules: (out.rules as RoomRule[]) ?? [],
    brief: (out.brief as RoomBrief) ?? null,
    messages: (out.messages as RoomMessage[]) ?? [],
  };
}

const historyOf = (messages: readonly RoomMessage[]) => {
  const { byTempo } = talkOf(messages, m => m.body, m => m.sender_kind === "human");
  return messages.filter(m => !byTempo.has(m) && ![...LINES.any, ...LINES.emergency].some(line => m.body.startsWith(line))).slice(-HISTORY_SIZE).map((m) => ({
    from: m.sender_kind === "human" ? HUMAN : (m.sender_handle ?? m.sender_kind),
    text: m.body,
  }));
};

/** Posts a message and runs every agent it reaches. Never throws for an agent's failure. */
export async function postMessage(
  u: string,
  input: PostInput,
  deps: EngineDeps
): Promise<PostResult> {
  const snap = await snapshot(u, input.room, deps.db);
  if (!snap) return { ok: false, error: "no_room" };
  if (snap.room.archived_at) return { ok: false, error: "archived" };
  const hop = input.sender.kind === "agent" ? (input.parentHop ?? 0) + 1 : 0;
  const { known, unknown } = parseMentions(input.body, snap.agents);
  const body = input.body.slice(0, 20000);
  const verb = input.verb ?? "chat";
  // A keyed send saves with the message what each agent waits for: its turn, or the card that needs a yes first.
  const asked = input.requestId ? pickTargets(snap, known, input.sender) : [];
  const gated = (a: RoomAgent) => needsApproval(snap.rules, HUMAN, a.handle, verb);
  const turns = input.requestId
    ? Object.fromEntries(asked.filter((a) => !gated(a)).map((a) => [a.id, newTurn(input.requestId as string)]))
    : undefined;
  const cards = asked.filter(gated).map((a) => ruleCard(HUMAN, a.handle, verb, body));
  // 1. Save the message. With a request id the same call finds it again, and how each of its turns went.
  const save = () => roomCall(
    u,
    "post",
    {
      room: input.room,
      ...(turns && { turns, cards, request_id: input.requestId }),
      sender_kind: input.sender.kind,
      sender_handle: input.sender.kind === "agent" ? input.sender.handle : null,
      verb,
      body,
      mentions: known,
      hop: Math.min(hop, 100),
      task_id: input.taskId ?? null,
    },
    deps.db
  );
  const saved = await save();
  const message = saved.message as RoomMessage | null;
  if (!message) return { ok: false, error: (saved.error as string) ?? "not_saved" };
  const done = { ok: true as const, message, replayed: true as const, ignored: [], results: [], followUps: [] };
  const go = (snap: RoomSnapshot, turns?: Record<string, string>, targets?: RoomAgent[]) =>
    dispatch(u, snap, message, input.sender, known, unknown, hop, deps, turns, saved.cards as RoomApproval[] | undefined, targets);
  if (saved.replayed) return (await finishSend(u, message, save, deps.db, go)) ?? done;
  snap.messages.push(message);
  const went = await go(snap, turns);
  // A turn that ended elsewhere: the database has to say how.
  if (turns && went.ok && went.results.some((out) => out.outcome === "stopped"))
    return (await finishSend(u, message, save, deps.db, go)) ?? went;
  return went;
}

/** The only ways a turn of a send can have gone that count as done. Anything else, known or not, is an error. */
const SETTLED: readonly unknown[] = ["asked", "answered", "notice", "stopped"];
/** What the database says to a write about a turn: saved, or the turn has ended before. Anything else is an error. */
function wasSaved(out: Input): boolean {
  if (out.message || out.approval || out.ok === true) return true;
  if (out.error === "stopped") return false;
  throw Error("The room did not take this");
}

/** What the card of the rule table asks, and what it does after a yes. */
const ruleCard = (from: string, to: string, verb: RoomVerb, text: string) => ({
  reason: asReason(verb, "send"),
  payload: { from, to, verb, text, complete: true },
});

/** Long enough for another worker to say that its agent is asked. After that the caller has to try again. */
const LOOKS = 10;
const LOOK_EVERY_MS = 200;
const pause = (ms = LOOK_EVERY_MS) =>
  new Promise<void>((resolve) => void setTimeout(resolve, ms).unref?.());
/** For a write that changes nothing the second time, and that cannot open again what a Stop has ended. */
const twice = <T>(write: () => Promise<T>) => write().catch(write);
/** For a write that opens something. When its reply got lost, it is read back and never written again: a Stop may have
 *  ended it since. Null: nothing of it is open, so the error stays. */
const once = (write: () => Promise<Input>, readBack: () => Promise<Input | null>) =>
  write().catch(async (error) => {
    const found = await readBack();
    if (!found) throw error;
    return found;
  });

/** Workers of this server that gave up before they asked an agent. A retry names the one that it follows. */
const gaveUp = new Set<string>();
const canStart = (owner: TurnOwner | null | undefined) => !owner?.by || gaveUp.has(owner.by);

/**
 * A send that was saved before. Goes on once with each of its turns whose agent is not asked yet. Null or a result:
 * the database says of every turn that it is settled. Throws in every other case, so that the send can come again.
 */
async function finishSend(
  u: string,
  message: RoomMessage,
  save: () => Promise<Input>,
  db: Rpc,
  go: (snap: RoomSnapshot, turns: Record<string, string>, targets: RoomAgent[]) => Promise<PostResult>
): Promise<PostResult | null> {
  let result: PostResult | null = null;
  const tried = new Set<string>();
  for (let look = 0; look < LOOKS; look++) {
    const snap = await snapshot(u, message.room_id, db);
    const saved = await save();
    if (!saved.message) throw Error("The send is not found");
    const ways = Object.entries((saved.turns as Record<string, unknown> | undefined) ?? {});
    const agentOf = (id: string) => snap?.agents.find((agent) => agent.turns && id in agent.turns);
    const open = ways.filter(([id, way]) => {
      const by = agentOf(id)?.owners?.[id]?.by;
      return !SETTLED.includes(way) || (way === "asked" && by && gaveUp.has(by));
    });
    if (!open.length) return result;
    const free = open.flatMap(([id]) => {
      const agent = agentOf(id);
      return agent && !tried.has(id) && canStart(agent.owners?.[id]) ? [{ agent, id }] : [];
    });
    if (!snap || !free.length) {
      await pause();
      continue;
    }
    // The agents get the talk up to this message, as they would have then.
    const at = snap.messages.findIndex((m) => m.id === message.id);
    if (at >= 0) snap.messages.splice(at);
    snap.messages.push(message);
    for (const { id } of free) tried.add(id);
    const went = await go(snap, Object.fromEntries(free.map(({ agent, id }) => [agent.id, id])), free.map((turn) => turn.agent));
    result ??= went;
  }
  throw Error("An agent is not asked yet");
}

type Sender = { kind: "human" | "agent"; handle: string };

/** One saved message on its way to agents: what `runAgent` needs. */
type RunCtx = {
  u: string;
  snap: RoomSnapshot;
  message: RoomMessage;
  sender: Sender;
  hop: number;
  deps: EngineDeps;
};

function roomTools(ctx: RunCtx) {
  const { u, snap, message, deps } = ctx;
  const room = snap.room.id;
  return {
    clearWaiting: (handle: string) =>
      roomCall(u, "set_status", { room, handle, status: "idle", from_status: "waiting" }, deps.db),
    system: async (body: string) =>
      wasSaved(await roomCall(u, "post", { room, sender_kind: "system", verb: "report", body }, deps.db)),
    approval: async (
      reason: ApprovalReason,
      payload: Input,
      jobId?: string | null,
      turn?: Turn
    ) => {
      const out = await roomCall(
        u,
        "approval_add",
        {
          room,
          message_id: message.id,
          reason,
          payload,
          connect_job_id: jobId ?? null,
          ...(turn && { ...turn, status: "waiting" }),
        },
        deps.db
      );
      // Null: the turn has ended already.
      return wasSaved(out) ? ((out.approval as Input).id as string) : null;
    },
  };
}

type Turn = { handle: string; turn_id: string; worker: string; /** The worker that gave up, and whose turn this one takes over. */ from?: string };
/** A turn for a new worker. It may follow one that gave up. That name is taken at once, so only one goes on. */
function turnFor(agent: RoomAgent, id: string): Turn {
  const before = agent.owners?.[id]?.by;
  return { handle: agent.handle, turn_id: id, worker: crypto.randomUUID(), ...(before && gaveUp.delete(before) && { from: before }) };
}
/** A send and a yes about the same message never share a turn: each has its own key. */
const sendKey = (m: RoomMessage) => m.request_id ?? m.id;
const yesKey = (m: RoomMessage) => `yes:${sendKey(m)}`;

// The local controller only saves work. Postgres owns the turn, including
// when Stop or a new question reached another server.
async function beginTurn(ctx: RunCtx, agent: RoomAgent, turn: Turn, reserved = false) {
  const { u, deps, snap } = ctx;
  const room = snap.room.id;
  const beat = (more: Input = {}) => deps.db("room", { u, op: "heartbeat", a: { room, ...turn, ...more } });
  const initial = { room, ...turn, agent_id: agent.id, status: "working" };
  const stillOpen = async () => {
    const now = (await snapshot(u, room, deps.db))?.agents.find((a) => a.id === agent.id);
    return now?.turns && turn.turn_id in now.turns && now.owners?.[turn.turn_id]?.by === turn.worker ? { ok: true } : null;
  };
  // Two answers have to be a clear yes before an agent is asked: the turn is ours, and it is saved that we ask now.
  // A lost answer is asked for again. A Stop that came in between has ended the turn, and then the answer is no.
  const ours = async () =>
    reserved
      ? (await twice(() => beat({ start: true }))).ok === true && (await twice(() => beat())).ok === true
      : (await once(() => roomCall(u, "set_status", initial, deps.db), stillOpen)).ok === true;
  // Stop has to find this turn while the answers are still on their way, so it is listed before the first question.
  const control = new AbortController();
  const untrack = track(room, { u, control, handle: agent.handle, turnId: turn.turn_id });
  let mine = false;
  try {
    mine = await ours();
  } finally {
    if (!mine) {
      untrack();
      // This worker never asks the agent now. If it has the turn all the same, a retry may follow it. Nobody knows
      // whether it took over from the one before, so both names stay open for the next one.
      for (const worker of [turn.worker, turn.from])
        if (worker) {
          gaveUp.add(worker);
          setTimeout(() => gaveUp.delete(worker), 120_000).unref?.();
        }
    }
  }
  if (!mine) return null;
  const timer = setInterval(() => {
    void beat()
      .then((out) => {
        if (out.ok === false) control.abort();
      })
      .catch(() => undefined);
  }, 15000);
  const close = () => {
    clearInterval(timer);
    untrack();
  };
  const report = (status: string, body: string) => {
    const notice = { room, ...turn, status, sender_kind: "system", verb: "report", body };
    return roomCall(u, "post", notice, deps.db);
  };
  return { turn, control, close, report };
}
type ActiveTurn = NonNullable<Awaited<ReturnType<typeof beginTurn>>>;

/** What a person already said yes to: skip that gate when the card's call runs (P15). */
export type Skip = { rules?: boolean; hops?: boolean };

/**
 * What an agent says or asks for, as a person may read it (lib/ai/dose.ts). Each talk is what people wrote in the room
 * up to one message that this may answer, that message last. About a dose, Tempo's own answer takes the place of all
 * of it. What an app gives back is the person's own data and does not come through here.
 */
function safeReply(reply: Reply, talks: string[][]): Reply {
  const own = talks.map((talk) => conversationRoute(talk.at(-1) ?? "", talk.slice(0, -1)).own);
  const kinds = talks.map((talk) => conversationDose(talk.at(-1) ?? "", talk.slice(0, -1)));
  const mark = markOf(JSON.stringify(reply));
  if (mark) return { kind: reply.kind === "progress" ? "progress" : "final", text: markedAnswer(mark === HELP_MARK || kinds.includes("emergency") ? "help" : "medicine", talks.at(-1)?.at(-1) ?? "") };
  const fixed = own[kinds.indexOf("emergency")] ?? own[kinds.indexOf("dose")] ?? own.find((text) => text);
  if (fixed) return { kind: reply.kind === "progress" ? "progress" : "final", text: fixed };
  const talk = talks.at(-1) ?? [];
  const [last, all] = [talk.at(-1) ?? "", talk.join("\n")];
  const { call, approval } = reply;
  if (LINES.emergency.some(line => line === reply.text)) return { kind: "final", text: reply.text };
  const said = talk.slice(0, -1).slice(-MEDICINE_HISTORY).join("\n\n");
  const safe = (text: string) => (text.trim() ? withoutMedicine(text, { asked: last, said }) || leaveMedicine(last) : "");
  return {
    ...reply,
    text: safe(reply.text) || (reply.kind === "final" ? didNotCome(last) : ""),
    ...(call && { call: call.value === last || !saysMedicine(call.value, all) ? call : undefined }),
    ...(approval && { approval: { ...approval, message: safe(approval.message) } }),
  };
}
/** What people wrote up to this message. The message itself comes last when a person wrote it. */
function talkUpTo(messages: readonly RoomMessage[], message: RoomMessage): string[] {
  const at = messages.findIndex((m) => m.id === message.id);
  // After a yes the message has the same id and other words. Then both count.
  const before = messages.slice(0, at < 0 ? undefined : at + (messages[at].body === message.body ? 0 : 1));
  return talkOf([...before, message], (m) => m.body, (m) => m.sender_kind === "human").words;
}

/**
 * The id of a new turn. Its last part is a short hash of the rest and of the message that is asked, so a late answer that
 * names its turn says which message it answers. `key` is the send's own id, which is known before the message is saved.
 */
const turnMark = (start: string, key: string) =>
  createHash("sha256").update(start + key.toLowerCase()).digest("hex").slice(0, 12);
const isTurnFor = (id: string, key: string) => id.slice(24) === turnMark(id.slice(0, 24), key);
function newTurn(key: string): string {
  const start = crypto.randomUUID().slice(0, 24);
  return start + turnMark(start, key);
}

/**
 * The talks that a late answer may belong to: the one of the turn it names, else of the message it names. When it names
 * neither: every still-open message put to this agent. Null when there is none, or when what it
 * names is not here: then nobody can say what was asked.
 */
function talksOf(snap: RoomSnapshot, handle: string, turnId?: string, messageId?: string) {
  const { messages, agents } = snap;
  const turn = turnId?.toLowerCase();
  // A named turn is found or it is not. No message beside it takes its place.
  const asked = messages.find((m) =>
    turn === undefined ? m.id === messageId : isTurnFor(turn, sendKey(m)) || isTurnFor(turn, yesKey(m))
  );
  if (asked) return { talks: [talkUpTo(messages, asked)], replyTo: asked.id };
  if (turnId !== undefined || messageId !== undefined) return null;
  const person = { kind: "human", handle: HUMAN } as const;
  const broadcast = agents.length < 2 || pickTargets(snap, [], person).some((a) => a.handle === handle);
  const toThis: RoomMessage[] = [];
  const open = new Map<string, RoomMessage>();
  for (const m of messages) {
    if (
      (m.mentions?.includes(handle) && m.sender_handle !== handle) ||
      (m.sender_kind === "human" && !m.mentions?.length && broadcast)
    ) {
      toThis.push(m);
      open.set(m.id, m);
    }
    // Replies can arrive out of order. Close only the question actually answered.
    if (m.sender_handle !== handle) continue;
    const parent = (m.artifact as { replyTo?: string | null } | null)?.replyTo;
    if (parent) open.delete(parent);
    else if (parent === undefined && open.size === 1) open.clear(); // legacy
  }
  if (!toThis.length) return null;
  const candidates = open.size ? [...open.values()] : toThis;
  return {
    talks: candidates.map((m) => talkUpTo(messages, m)),
    replyTo: candidates.length === 1 ? candidates[0].id : null,
  };
}

/** Steps 4–7 for one agent: rule check, hop check, adapter call, save the reply.
 *  `held` is a turn that this call already has: the id of a reserved one, or one that has begun. */
async function runAgent(
  ctx: RunCtx,
  agent: RoomAgent,
  skip: Skip = {},
  held?: string | ActiveTurn | null
): Promise<TargetOutcome> {
  const { u, snap, message, sender, hop, deps } = ctx;
  const { db } = deps;
  const room = snap.room.id;
  const verb = message.verb;
  const from = sender.kind === "agent" ? sender.handle : HUMAN;
  const { system, approval } = roomTools(ctx);
  const handle = agent.handle;
  const removed = async (): Promise<TargetOutcome> => {
    const text = `@${handle} was removed before it answered.`;
    await system(text);
    return { handle, outcome: "failed", text };
  };
  // 4. Rule table: needs approval → a card, no adapter call.
  if (!held && !skip.rules && needsApproval(snap.rules, from, handle, verb)) {
    const { reason, payload } = ruleCard(from, handle, verb, message.body);
    const approvalId = await approval(reason, payload);
    return { handle, outcome: "approval", reason, approvalId };
  }
  // 5. Hops: above max_hops → a hop_limit card.
  if (!held && !skip.hops && hop > snap.room.max_hops) {
    const approvalId = await approval("hop_limit", {
      from,
      to: handle,
      hop,
      max_hops: snap.room.max_hops,
      verb,
      text: message.body,
      complete: true,
    });
    return { handle, outcome: "approval", reason: "hop_limit", approvalId };
  }
  const adapter = deps.adapterFor ? deps.adapterFor(agent) : deps.adapters[agent.kind];
  // 6. Working; call with the brief and the last 20 messages.
  const stopped: TargetOutcome = { handle, outcome: "stopped", text: "Stopped." };
  const reserved = typeof held === "string";
  const mine = turnFor(agent, reserved ? held : newTurn(sendKey(message)));
  let active: ActiveTurn | null;
  try {
    active = held && !reserved ? held : await beginTurn(ctx, agent, mine, reserved);
  } catch (error) {
    if (!reserved) throw error;
    // Say it at once, if nobody has the turn. Under a new name, because this start may have taken it after all: then the
    // turn stays for a retry, as it does when this cannot be saved either.
    const text = `@${handle} could not start. You can ask again.`;
    const notice = { room, ...mine, worker: crypto.randomUUID(), status: "failed", sender_kind: "system", verb: "report", body: text };
    return wasSaved(await roomCall(u, "post", notice, db)) ? { handle, outcome: "failed", text } : stopped;
  }
  if (!active) return reserved ? stopped : removed();
  const { control, turn, close, report } = active;
  const fail = async (
    text: string,
    outcome: "failed" | "offline" = "failed"
  ): Promise<TargetOutcome> =>
    wasSaved(await report(outcome, text)) ? { handle, outcome, text } : stopped;
  const limit = deps.timeoutMs ? deps.timeoutMs(agent) : agent.timeout_s * 1000;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    control.abort(new DOMException("Timed out", "TimeoutError"));
  }, limit);
  const aborted = new Promise<never>((_, reject) => {
    control.signal.addEventListener("abort", () => reject(control.signal.reason), { once: true });
  });
  aborted.catch(() => undefined);
  const talk = talkUpTo(snap.messages, message);
  const words = conversationRoute(talk.at(-1) ?? "", talk.slice(0, -1));
  const env: Envelope = {
    contract: "tempo-room/v1",
    turnId: turn.turn_id,
    callbackId: turn.turn_id,
    roomId: room,
    to: handle,
    from: { kind: sender.kind, handle: from },
    verb,
    text: message.body,
    brief: snap.brief,
    history: historyOf(snap.messages),
    hop,
    messageId: message.id,
    taskId: message.task_id,
  };
  try {
    // The last look before the agent is asked, with no wait in between: Stop may have come since the turn began.
    control.signal.throwIfAborted();
    if (!adapter) return await fail(`@${handle} cannot be reached from here yet.`);
    // About a medicine Tempo answers itself, so its own agent is not asked: safeReply puts the answer in.
    // Outside agents have their own progress and callback contract for direct requests.
    // Never forward danger or a follow-up to a question already answered locally.
    const fixed = words.own !== undefined && (agent.kind === "builtin" ||
      LINES.emergency.some(line => line === words.own) || talk.slice(0, -1).some(t => t.endsWith("\n\n(medicine)")));
    const answer: Reply = fixed
      ? { kind: "final", text: "" }
      : await Promise.race([adapter.send(env, { signal: control.signal, agent }), aborted]);
    const reply = safeReply(answer, [talk]);
    if (!reply.call) clearTimeout(timer);
    // 7. Save the reply.
    if (reply.kind === "needs_you") {
      const reason = asReason(reply.approval?.reason, "send");
      const approvalId = await approval(
        reason,
        {
          from: handle,
          message: (reply.approval?.message ?? reply.text).slice(0, 2000),
          request_id: reply.approval?.requestId ?? null,
        },
        reply.approval?.jobId,
        turn
      );
      if (!approvalId) return stopped;
      return { handle, outcome: "approval", reason, approvalId };
    }
    if (reply.kind === "progress") {
      // A webhook 202 now waits for a signed callback, without a worker lease.
      const wait = await roomCall(
        u,
        "set_status",
        { room, ...turn, status: "working", phase: "callback" },
        db
      );
      if (!wasSaved(wait)) return stopped;
      return { handle, outcome: "reply", message: null, reply };
    }
    if (reply.kind === "error")
      return await fail((reply.text || `@${handle} hit a problem.`).slice(0, 2000));
    let body = reply.text.slice(0, 20000);
    if (reply.call) {
      try {
        const call = appCall(
          { u, db, tools: deps.tools ?? [] },
          { roomId: room, handle, version: agent.version, messageId: message.id, apps: agent.apps },
          reply.call
        );
        const note = await Promise.race([aborted, call]);
        clearTimeout(timer);
        body = `${body.slice(0, 10000)}\n${note}`;
      } catch (error) {
        if (control.signal.aborted) throw error;
        return await fail(`@${handle} could not use that app. Check its access and connection.`);
      }
    }
    const onward = parseMentions(reply.text, snap.agents).known.filter((h) => h !== handle);
    const posted = await roomCall(
      u,
      "post",
      {
        room,
        sender_kind: "agent",
        artifact: { replyTo: message.id },
        sender_handle: handle,
        ...turn,
        verb: "report",
        body,
        mentions: onward,
        hop: Math.min(hop + 1, 100),
        task_id: message.task_id,
      },
      db
    );
    if (!wasSaved(posted)) return stopped;
    return { handle, outcome: "reply", message: (posted.message as RoomMessage) ?? null, reply };
  } catch {
    clearTimeout(timer);
    if (timedOut) return await fail(noReplyText(handle, agent.timeout_s), "offline");
    if (control.signal.aborted) return stopped;
    return await fail(`@${handle} hit a problem and stopped. Try again.`);
  } finally {
    clearTimeout(timer);
    close();
  }
}

// Steps 2–7 for one saved message, then onward for replies that @mention other agents.
async function dispatch(
  u: string,
  snap: RoomSnapshot,
  message: RoomMessage,
  sender: Sender,
  known: string[],
  unknown: string[],
  hop: number,
  deps: EngineDeps,
  turns?: Record<string, string>,
  cards?: RoomApproval[],
  targets = pickTargets(snap, known, sender)
): Promise<PostResult> {
  const ctx: RunCtx = { u, snap, message, sender, hop, deps };
  // Mentioned agents run in parallel.
  if (sender.kind === "human" && !targets.length && !known.length)
    await roomTools(ctx).system("Nobody was asked. Use @ to choose.");
  const results = await Promise.all(
    targets.map(async (a): Promise<TargetOutcome> => {
      const card = cards?.find((c) => c.payload.to === a.handle);
      if (card) return { handle: a.handle, outcome: "approval", reason: card.reason, approvalId: card.id };
      return runAgent(ctx, a, {}, turns?.[a.id]);
    })
  );
  const followUps = await passOn(u, snap, results, deps);
  const talk = talkUpTo(snap.messages, message);
  const own = conversationRoute(talk.at(-1) ?? "", talk.slice(0, -1)).own !== undefined;
  return { ok: true, message, ...(own && { own }), ignored: unknown, results, followUps };
}

/** Every message of one round, oldest first: what the brief suggestion reads (P16). */
export function roundMessages(result: PostResult): RoundMessage[] {
  if (!result.ok) return [];
  const from = (m: RoomMessage) =>
    m.sender_kind === "human" ? HUMAN : (m.sender_handle ?? m.sender_kind);
  const out: RoundMessage[] = [{ from: from(result.message), text: result.message.body }];
  for (const r of result.results)
    if (r.outcome === "reply" && r.message)
      out.push({ from: from(r.message), text: r.message.body });
  for (const f of result.followUps) out.push(...roundMessages(f).slice(1));
  return out;
}

/** A reply that @mentions other agents is an agent-to-agent message: its hop is one more. */
async function passOn(
  u: string,
  snap: RoomSnapshot,
  results: readonly TargetOutcome[],
  deps: EngineDeps
): Promise<PostResult[]> {
  const followUps: PostResult[] = [];
  for (const r of results) {
    if (r.outcome !== "reply" || !r.message || r.message.mentions.length === 0) continue;
    snap.messages.push(r.message);
    followUps.push(
      await dispatch(
        u,
        snap,
        r.message,
        { kind: "agent", handle: r.handle },
        r.message.mentions,
        [],
        r.message.hop,
        deps
      )
    );
  }
  return followUps;
}

/** Stop: aborts every running agent call in the room and asks each adapter to stop.
 *  With `handle` (P14's Stop button per agent), only that agent's calls stop; the others keep going.
 *  With `shown`, only these turns stop: the ones on the screen when Stop was pressed, never one that began since. */
export async function stopRoom(
  u: string,
  room: string,
  deps: Pick<EngineDeps, "db" | "adapters">,
  handle?: string,
  shown?: readonly string[]
): Promise<{ stopped: number }> {
  if (!isUuid(room) || !isUuid(u)) throw new RoomInputError("bad_room");
  const out = await deps.db("room", { u, op: "stop", a: { room, handle, turns: shown } });
  const turns = out.turns as string[];
  for (const r of inFlight.get(room.toLowerCase()) ?? [])
    if (r.u === u && turns.includes(r.turnId))
      r.control.abort(new DOMException("Stopped", "AbortError"));
  if (!handle && turns.length)
    await Promise.all(
      Object.values(deps.adapters).map((a) => a?.stop?.(room).catch(() => undefined))
    );
  return { stopped: turns.length };
}

// ---------- Needs you: approve or decline a card (contract P15) ----------

/** Executor jobs (PR #2331 `connect_jobs`) that wait for a yes, and the two answers. */
export type JobsPort = {
  needsYou(u: string): Promise<NeedsYouJob[]>;
  /** Runs the job with the person's yes. Null: no confirmed result. That never means that it was decided before. */
  run(u: string, job: NeedsYouJob): Promise<{ state: string; result: string | null } | null>;
  decline(u: string, job: NeedsYouJob): Promise<boolean>;
  /** True only when this job itself, read by its id, is declined. */
  declined(u: string, id: string): Promise<boolean>;
};

/** Declines the job behind a card, or confirms that an earlier try already did. False when nobody can say so. */
async function declineLinkedJob(u: string, jobs: JobsPort, id: string): Promise<boolean> {
  let waiting: NeedsYouJob[];
  try {
    waiting = await jobs.needsYou(u);
  } catch {
    return false; // The list could not be read. That is not the same as a job that is gone.
  }
  const job = waiting.find((j) => j.id === id);
  if (job && (await jobs.decline(u, job).catch(() => false))) return true;
  // The job is declined, but the card was not settled, or the answer got lost on the way.
  return jobs.declined(u, id).catch(() => false);
}

export type Decision = "approved" | "declined";

export type DecideResult =
  | { ok: false; error: "no_jobs" | "no_agent" | Exclude<BriefAnswer, "saved" | "kept" | "same"> }
  | {
      ok: true;
      decision: Decision;
      /** A brief card: a part is saved. The rest clashes with newer words of the person and still waits. */
      kept?: true;
      /** A brief card: all of it was in the brief already, so nothing was written. */
      same?: true;
      results: TargetOutcome[];
      followUps: PostResult[];
      job?: { state: string; result: string | null } | null;
    };

const declinedText = (handle: string | null) =>
  handle ? `@${handle}: declined by you.` : "Declined by you.";

/** A yes whose turn is still open. The same yes goes on with exactly that turn when its agent was not asked. */
const isOpenYes = (card: RoomApproval) => card.status === "approved" && !!card.turn_id;

/**
 * The turn that a yes opens, begun and ours. The yes and its turn are saved in one step, and the card waits again when
 * the turn ends before its agent was asked. An error code when this request does not ask the agent.
 */
async function beginYes(
  ctx: RunCtx,
  card: RoomApproval,
  agent: RoomAgent,
  revision?: number
): Promise<ActiveTurn | "already_decided" | "changed" | "no_room" | "no_agent" | "not_saved"> {
  const { u, message, snap, deps } = ctx;
  const id = card.turn_id ?? newTurn(yesKey(message));
  const free = canStart(agent.owners?.[id]);
  const turn = turnFor(agent, id);
  let active: ActiveTurn | null = null;
  try {
    if (!card.turn_id) {
      const answer = { id: card.id, decision: "approved", ...(revision && { revision }), turn: { agent_id: agent.id, turn_id: turn.turn_id } };
      const out = await once(() => roomCall(u, "decide", answer, deps.db), async () => {
        const now = (await roomCall(u, "approval", { id: card.id }, deps.db)).approval as RoomApproval | null;
        if (now && isOpenYes(now) && now.turn_id === turn.turn_id) return { ok: true };
        return now && now.status !== "pending" ? { ok: false, error: "already_decided" } : null;
      });
      const refused = (["changed", "no_room", "no_agent", "already_decided"] as const).find((code) => code === out.error);
      if (refused) return refused;
      if (!wasSaved(out)) return "not_saved";
    }
    if (free) active = await beginTurn(ctx, agent, turn, true);
  } catch (error) {
    // The agent was not asked. Give the turn back, so that the card waits again.
    const back = { room: snap.room.id, ...turn, release: agent.status === "waiting" ? "waiting" : "idle" };
    await deps.db("room", { u, op: "heartbeat", a: back }).catch(() => undefined);
    throw error;
  }
  if (active) return active;
  // Somebody else has this turn. Wait until it is clear whether the agent is asked.
  for (let look = 0; look < LOOKS; look++) {
    await snapshot(u, snap.room.id, deps.db);
    const now = (await roomCall(u, "approval", { id: card.id }, deps.db)).approval as RoomApproval | null;
    if (now?.status === "pending") return "not_saved";
    if (!now || !isOpenYes(now) || now.turn_asked) return "already_decided";
    await pause();
  }
  throw Error("The agent is not asked yet");
}

/** Approve or decline one room card. The database changes a pending card once, so the waiting call
 *  runs at most once even if Approve is pressed twice. Decline makes no call: it records the answer
 *  and tells the agent "declined by you" in the room. `edit` is the person's own wording of a brief card,
 *  `revision` the version of that card they saw. */
export async function decideApproval(
  u: string,
  input: { id: string; decision: Decision; edit?: BriefEdit; revision?: number },
  deps: EngineDeps
): Promise<DecideResult> {
  if (input.decision === "approved") {
    const brief = await acceptBrief(u, input.id, deps.db, input.edit, input.revision);
    if (brief === "saved" || brief === "kept" || brief === "same")
      return {
        ok: true, decision: "approved", results: [], followUps: [],
        ...(brief === "kept" && { kept: true }), ...(brief === "same" && { same: true }),
      };
    if (brief) return { ok: false, error: brief };
  }
  const { id, decision, revision } = input;
  const readCard = async () => (await roomCall(u, "approval", { id }, deps.db)).approval as RoomApproval | null;
  const waits = (card: RoomApproval | null) =>
    !!card && (card.status === "pending" || (decision === "approved" && isOpenYes(card)));
  let pending = await readCard();
  if (!pending || !waits(pending)) return { ok: false, error: "already_decided" };
  const snap = await snapshot(u, pending.room_id, deps.db);
  if (!snap) return { ok: false, error: "no_room" };
  if (isOpenYes(pending)) {
    // Reading the room put the card back if its turn had run out.
    pending = await readCard();
    if (!pending || !waits(pending)) return { ok: false, error: "already_decided" };
  }
  const messageId = pending.message_id;
  const original = snap.messages.find(m => m.id === messageId);
  const payload = pending.payload;
  // Older cards kept only the first 2,000 characters. Never act on a possible fragment.
  if (decision === "approved" && payload?.to && !original &&
      (typeof payload.text !== "string" || (payload.text.length >= 2000 && !payload.complete)))
    return { ok: false, error: "not_saved" };
  if (decision === "declined" && pending.connect_job_id) {
    // The card is settled only when its job is known to be declined. Until then it waits and can be tried again.
    if (!deps.jobs || !(await declineLinkedJob(u, deps.jobs, pending.connect_job_id)))
      return { ok: false, error: "no_jobs" };
  }
  const p = (payload ?? {}) as Input;
  const to = typeof p.to === "string" ? p.to : null;
  const from = typeof p.from === "string" ? p.from : null;
  // The agent the card is about: the one that would act, else the agent that asked.
  const handle = to ?? (from && from !== HUMAN ? from : null);
  const agent = handle ? snap.agents.find((a) => a.handle === handle) : undefined;
  const message: RoomMessage = original ?? {
    id: pending.message_id ?? "",
    room_id: pending.room_id,
    sender_kind: from && from !== HUMAN ? "agent" : "human",
    sender_handle: from && from !== HUMAN ? from : null,
    verb: (ROOM_VERBS as readonly unknown[]).includes(p.verb) ? (p.verb as RoomVerb) : "instruct",
    body: typeof p.text === "string" ? p.text : "",
    mentions: [],
    hop: typeof p.hop === "number" ? p.hop : 0,
    task_id: null,
    artifact: null,
    created_at: "",
  };
  const sender: Sender =
    from && from !== HUMAN && to
      ? { kind: "agent", handle: from }
      : { kind: "human", handle: HUMAN };
  const ctx: RunCtx = {
    u,
    snap,
    message,
    sender,
    hop: typeof p.hop === "number" ? p.hop : message.hop,
    deps,
  };
  const { clearWaiting, system } = roomTools(ctx);
  const asksAgent = decision === "approved" && handle && !pending.connect_job_id && !p.change && !p.briefSuggestion;
  let turn: ActiveTurn | null = null;
  // Look at the job before the yes is saved. When the list cannot be read, nothing is decided and the card stays.
  const jobId = decision === "approved" ? pending.connect_job_id : null;
  const waiting = jobId && deps.jobs ? await deps.jobs.needsYou(u).catch(() => null) : null;
  if (jobId && !waiting) return { ok: false, error: "no_jobs" };
  if (asksAgent) {
    const begun = agent ? await beginYes(ctx, pending, agent, revision) : "no_agent";
    // Nobody is there to ask, so nothing is decided and the card stays.
    if (begun === "no_agent") await system(`@${handle} is not in this room any more. Nothing was sent.`);
    if (typeof begun === "string") return { ok: false, error: begun };
    turn = begun;
  } else {
    const out = await roomCall(u, "decide", { id, decision, ...(revision && { revision }) }, deps.db);
    if (out.error === "changed") return { ok: false, error: "changed" };
    if (out.ok !== true || !out.approval || p.change) return { ok: false, error: "already_decided" };
  }
  if (pending.reason === "plan" && p.briefSuggestion)
    return { ok: true, decision: input.decision, results: [], followUps: [] };
  const done = (results: TargetOutcome[] = [], followUps: PostResult[] = []): DecideResult => ({
    ok: true,
    decision: input.decision,
    results,
    followUps,
  });

  if (input.decision === "declined") {
    if (agent && agent.status === "waiting") await clearWaiting(agent.handle);
    await system(declinedText(handle));
    return done();
  }

  // Approved. An Executor job: run it with the yes, and post what came back.
  if (pending.connect_job_id) {
    const jobs = deps.jobs;
    const job = waiting?.find((j) => j.id === jobId);
    if (!jobs || !job) {
      await system("This Executor job is no longer waiting. Check Executor before trying again.");
      return done();
    }
    const active = agent ? await beginTurn(ctx, agent, turnFor(agent, newTurn(yesKey(message)))) : null;
    // The job was not run. It still waits in the list of jobs.
    if (active?.control.signal.aborted) active.close();
    if (agent && (!active || active.control.signal.aborted)) return { ok: false, error: "no_jobs" };
    const after = await jobs
      .run(u, job)
      .catch(() => null)
      .finally(() => active?.close());
    // The decision was claimed once. Stop can end its turn, but cannot undo
    // an external action. Save the receipt even when no agent can claim it.
    const turn = active && { ...active.turn, phase: "job" };
    if (after?.state === "needs you") {
      await roomTools(ctx).approval(
        "send",
        {
          from: agent?.handle ?? job.path,
          message: (after.result ?? "Executor needs a yes.").slice(0, 2000),
        },
        job.id,
        turn ?? undefined
      );
    } else {
      const succeeded = after?.state === "done";
      const fallback = succeeded ? "Done." : "No confirmed result. Check Executor before trying again.";
      await roomCall(
        u,
        "post",
        {
          room: pending.room_id,
          ...turn,
          status: succeeded ? "idle" : "failed",
          sender_kind: succeeded && agent ? "agent" : "system",
          sender_handle: succeeded && agent ? agent.handle : null,
          verb: "report",
          body: (after?.result || fallback).slice(0, 20000),
          hop: Math.min(message.hop + 1, 100),
        },
        deps.db
      );
    }
    return { ok: true, decision: "approved", results: [], followUps: [], job: after };
  }

  if (!agent) {
    await system("Approved.");
    return done();
  }
  const finish = async (result: TargetOutcome) => done([result], await passOn(u, snap, [result], deps));
  // A rule or hop card: run the call that was waiting, past the gate the person just opened.
  if (to) return finish(await runAgent(ctx, agent, { rules: true, hops: true }, turn));
  // The agent itself asked (needs_you with no job): tell it yes and let it go on.
  const yes: RoomMessage = {
    ...message,
    sender_kind: "human",
    sender_handle: null,
    verb: "chat",
    body: `Approved by you.${typeof p.message === "string" && p.message ? ` ${p.message}` : ""}`.slice(
      0,
      2000
    ),
  };
  return finish(await runAgent(
    { ...ctx, message: yes, sender: { kind: "human", handle: HUMAN }, hop: 0 },
    agent,
    { rules: true, hops: true },
    turn
  ));
}

/** One Needs-you list across rooms: pending room cards plus Executor jobs in "needs you". */
export async function needsYouList(
  u: string,
  deps: Pick<EngineDeps, "db" | "jobs">
): Promise<{ items: NeedsYouItem[]; jobsError: boolean }> {
  const [aps, rooms] = await Promise.all([
    roomCall(u, "approvals", {}, deps.db),
    roomCall(u, "list", {}, deps.db),
  ]);
  const approvals = Array.isArray(aps.approvals) ? (aps.approvals as ApprovalRow[]) : [];
  const titles: Record<string, string> = {};
  for (const r of Array.isArray(rooms.rooms) ? (rooms.rooms as Input[]) : [])
    if (typeof r.id === "string" && typeof r.title === "string") titles[r.id] = r.title;
  let jobs: NeedsYouJob[] = [];
  let jobsError = false;
  if (deps.jobs) {
    try {
      jobs = await deps.jobs.needsYou(u);
    } catch {
      jobsError = true;
    }
  }
  return { items: mergeNeedsYou(approvals, jobs, titles), jobsError };
}

/** Approve or decline an Executor job from the Needs-you list. A job with a room card is decided as that card. */
export async function decideJob(
  u: string,
  input: { id: string; decision: Decision },
  deps: EngineDeps
): Promise<DecideResult> {
  const aps = await roomCall(u, "approvals", {}, deps.db);
  const pending = Array.isArray(aps.approvals) ? (aps.approvals as ApprovalRow[]) : [];
  if (pending.some((a) => a.id === input.id && a.payload?.change))
    return { ok: false, error: "already_decided" };
  const linked = pending.find((a) => a.connect_job_id === input.id);
  if (linked) return decideApproval(u, { id: linked.id, decision: input.decision }, deps);
  if (!deps.jobs) return { ok: false, error: "no_jobs" };
  const job = (await deps.jobs.needsYou(u)).find((j) => j.id === input.id);
  if (!job) return { ok: false, error: "already_decided" };
  if (input.decision === "declined") {
    // A failed attempt says nothing about the job. It counts as declined only when the job itself says so.
    const ok = (await deps.jobs.decline(u, job).catch(() => false)) || (await deps.jobs.declined(u, job.id).catch(() => false));
    return ok
      ? { ok: true, decision: "declined", results: [], followUps: [] }
      : { ok: false, error: "not_saved" };
  }
  const after = await deps.jobs.run(u, job).catch(() => null);
  if (!after) return { ok: false, error: "not_saved" };
  return { ok: true, decision: "approved", results: [], followUps: [], job: after };
}

type JobRow = { id: string; state: string; result: string | null };

/** The live Executor jobs: `connect_needs_you(u)` lists them; PR #2331 `agents` runs or declines them. */
export function liveJobs(db: Rpc, run: AgentsFn = (u, a, d) => agentsOp(u, a, d)): JobsPort {
  const rows = (out: Input): JobRow[] => (Array.isArray(out.jobs) ? (out.jobs as JobRow[]) : []);
  return {
    async needsYou(u) {
      const out = await db("connect_needs_you", { u, a: {} });
      return Array.isArray(out.jobs) ? (out.jobs as NeedsYouJob[]) : [];
    },
    async run(u, job) {
      try {
        const out = await run(
          u,
          { op: "run", task: job.task, id: job.id, version: job.version, decision: "yes" },
          db
        );
        const after = rows(out).find((j) => j.id === job.id);
        return after ? { state: after.state, result: after.result ?? null } : null;
      } catch {
        return null;
      }
    },
    async declined(u, id) {
      const { job } = await db("connect_needs_you", { u, a: { id } });
      return (job as Input | null | undefined)?.state === "declined";
    },
    async decline(u, job) {
      try {
        await run(u, { op: "decline", task: job.task, id: job.id, version: job.version }, db);
        return true;
      } catch {
        return false;
      }
    },
  };
}

const decisionOf = (v: unknown): Decision => {
  if (v === "approved" || v === "declined") return v;
  throw new RoomInputError("bad_decision");
};

/** The test agent (`connection_ref` "fake") answers only on a local e2e server, never in production. */
export const FAKE_REF = "fake";
export const e2eAgents = (env: Record<string, string | undefined> = process.env) =>
  env.NODE_ENV !== "production" && env.TEMPO_E2E_AUTH_BYPASS === "1";

/** What the "New room" form can offer: the reviewed Executor tools, and the test agent in e2e mode. */
export function roomOptions(env: Record<string, string | undefined> = process.env): Input {
  const tools = reviewedTools(env).map(({ path, read }) => ({ path, read }));
  return { tools, fake: e2eAgents(env) };
}

// ---------- HTTP: /api/rooms and /api/rooms/agent-reply ----------

const BRIEF_WORDS = new Set<unknown>(["brief_save", "decide", "decide_job"]);

/** The fixed help line when words speak of danger, or may do so, as the message boxes read them. */
function helpFor(words: string) {
  const read = concern(words);
  return read && { sure: read === "clear", line: LINES.emergency[/\p{Script=Hebrew}/u.test(words) ? 1 : 0] };
}

/** The same for everything a person sends in one request. */
function inputHelp(a: Input) {
  const words: string[] = [];
  const read = (v: unknown) => {
    if (typeof v === "string") {
      if (!isUuid(v)) words.push(v);
    } else if (v && typeof v === "object") Object.values(v).forEach(read);
  };
  const { op: _op, decision: _decision, ...rest } = a;
  read(rest);
  return helpFor(words.join("\n"));
}

/** The whole body, up to `max`. When it cannot be read to its end, `over` says whether it was too large. */
async function readWhole(request: NextRequest, max: number) {
  let size = Number(request.headers.get("content-length")) || 0;
  let read = 0;
  const count = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, to) {
      read += chunk.byteLength;
      size = Math.max(size, read);
      to.enqueue(chunk);
    },
  });
  const body = request.body?.pipeThrough(count) ?? null;
  const raw = await readBodyLimited({ headers: request.headers, body } as Request, max);
  return { raw, over: raw === null && size > max };
}

const PASS_THROUGH = new Set([
  "create",
  "list",
  "get",
  "add_agent",
  "remove_agent",
  "rule_add",
  "rule_remove",
  "brief_get",
  "approvals",
  "archive",
  "unarchive",
]);

/** The budgeted model call for one person (built-in agents and the brief patch). */
export function liveChat(
  db: Rpc,
  env: Record<string, string | undefined> = process.env
): BriefChat {
  return (input: ChatInput) =>
    chatWithBudget(input, {
      ledger: rpcLedger(db),
      deps: {
        env,
        fetch: (url, init) => fetch(url, init),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        resolveUserEndpoint: userEndpointResolver(db, env),
      },
    });
}

/** The live adapters for one person. Webhook secrets have no store yet, so webhook agents say "not set up". */
export function liveAdapters(
  u: string,
  db: Rpc,
  env: Record<string, string | undefined> = process.env
) {
  const send = liveChat(db, env);
  const chat: BriefChat = (input) => send({ ...input, messages: withSaveRule(input.messages) });
  return {
    builtin: builtinAdapter({ userId: u, chat, fake: isFakeMode(env), tools: reviewedTools(env) }),
    executor: executorAdapter({ userId: u, db }),
    webhook: webhookAdapter({ resolve: async () => null }),
  } satisfies EngineDeps["adapters"];
}

/** Live engine deps. On a local e2e server, the test agent (`connection_ref` "fake") gets canned replies. */
export function liveDeps(
  u: string,
  db: Rpc,
  env: Record<string, string | undefined> = process.env
): EngineDeps {
  const adapters = liveAdapters(u, db, env);
  const jobs = liveJobs(db);
  const briefChat = liveChat(db, env);
  if (!e2eAgents(env)) return { db, adapters, jobs, briefChat, tools: reviewedTools(env) };
  const fake = fakeAdapter({ delayMs: 1500 });
  return {
    db,
    tools: reviewedTools(env),
    jobs,
    briefChat,
    adapters: { ...adapters, fake },
    adapterFor: (agent) =>
      agent.connection_ref === FAKE_REF ? fake : adapters[agent.kind as keyof typeof adapters],
  };
}

/** One op for the signed-in person. `post` runs the engine; `stop` aborts running agents;
 *  `needs_you`, `decide` and `decide_job` are the Needs-you cards (P15). */
export async function roomsOp(u: string, a: Input, deps: EngineDeps): Promise<Input> {
  const op = a.op;
  // Words for a brief are read whole before anything is refused or saved. The screens show the numbers as well.
  // Words that may speak of danger go on once the person has closed the help sentence for them.
  const help = BRIEF_WORDS.has(op) ? inputHelp(a) : null;
  const closed = a.acknowledged === true || (a.edit as Input | undefined)?.acknowledged === true;
  if (help && (help.sure || !closed)) return { ok: false, error: "help", help: help.line };
  if (typeof op !== "string") throw new RoomInputError("bad_op");
  if (["u", "user", "user_id", "userId", "owner"].some((k) => k in a))
    throw new RoomInputError("owner_in_input");
  const { op: _op, ...rest } = a;
  if (PASS_THROUGH.has(op)) return roomCall(u, op as Parameters<typeof roomCall>[1], rest, deps.db);
  if (op === "post") {
    // Too long is refused before anything is saved or sent, so nobody loses the end of it.
    if (typeof a.room !== "string" || typeof a.body !== "string" || !a.body.trim() || a.body.length > 20000)
      throw new RoomInputError("bad_body");
    const verb = a.verb ?? "chat";
    if (!(ROOM_VERBS as readonly unknown[]).includes(verb)) throw new RoomInputError("bad_verb");
    if (a.requestId !== undefined && !isUuid(a.requestId))
      throw new RoomInputError("bad_request_id");
    const out = await postMessage(
      u,
      {
        room: a.room,
        requestId: a.requestId,
        sender: { kind: "human", handle: HUMAN },
        verb: verb as RoomVerb,
        body: a.body,
        taskId: typeof a.task === "string" ? a.task : null,
      },
      deps
    );
    // P16: after the round, one Fast call suggests a change to the room brief. It never blocks a failed post.
    if (out.ok && deps.briefChat && !out.replayed) {
      const patched = await autoPatchBrief(u, a.room, out.own ? [] : roundMessages(out), {
        db: deps.db,
        chat: deps.briefChat,
      });
      if (patched.suggestionError) return a.requestId
        ? { ok: true, message: out.message, suggestionError: true }
        : { ...out, brief: patched.brief, suggestionError: true };
      if (!a.requestId) return { ...out, brief: patched.brief } as unknown as Input;
    }
    if (out.ok && a.requestId) return { ok: true, message: out.message };
    return out as unknown as Input;
  }
  if (op === "brief_save") {
    if (!isUuid(a.room)) throw new RoomInputError("bad_room");
    const edit = editFromInput(rest);
    if (!edit) throw new RoomInputError("bad_brief");
    if (a.version !== undefined && !Number.isSafeInteger(a.version))
      throw new RoomInputError("bad_version");
    return (await saveUserBrief(
      u,
      a.room,
      edit,
      deps.db,
      a.version as number | undefined
    )) as unknown as Input;
  }
  if (op === "stop") {
    if (typeof a.room !== "string") throw new RoomInputError("bad_room");
    if (a.handle != null && !isRoomHandle(a.handle)) throw new RoomInputError("bad_handle");
    const shown = a.turns as unknown[] | undefined;
    if (shown !== undefined && !(Array.isArray(shown) && shown.length > 0 && shown.length <= 100 && shown.every(isUuid)))
      throw new RoomInputError("bad_turns");
    return stopRoom(u, a.room, deps, (a.handle as string | undefined) ?? undefined, shown as string[] | undefined);
  }
  if (op === "options") return roomOptions();
  if (op === "needs_you") return needsYouList(u, deps);
  if (op === "decide" || op === "decide_job") {
    if (!isUuid(a.id)) throw new RoomInputError("bad_id");
    const given = a.edit;
    const edit =
      given === undefined ? undefined
      : given && typeof given === "object" && !Array.isArray(given) ? editFromInput(given as Input)
      : null;
    // Only a yes to a brief card can carry words. An edit that cannot be read is never taken for none.
    if (edit === null || (edit && (op !== "decide" || a.decision !== "approved")))
      throw new RoomInputError("bad_brief");
    const revision = a.revision as number | undefined;
    if (revision !== undefined && !(Number.isSafeInteger(revision) && revision > 0)) throw new RoomInputError("bad_revision");
    const input = { id: a.id, decision: decisionOf(a.decision), ...(edit && { edit }), ...(revision && { revision }) };
    const out =
      op === "decide" ? await decideApproval(u, input, deps) : await decideJob(u, input, deps);
    return out as unknown as Input;
  }
  throw new RoomInputError("bad_op");
}

export async function roomsRoute(
  request: NextRequest,
  db: Rpc = rpc,
  identity = owner,
  adapters?: (u: string) => EngineDeps["adapters"]
) {
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return json({}, 403);
  let help = () => undefined as string | undefined;
  // A refusal after the words were read brings the help line for them. It is read only then.
  const refuse = (body: Input, status: number) => {
    const line = help();
    return json({ ...body, ...(line && { help: line }) }, status);
  };
  try {
    const u = await identity(request);
    if (!u) return json(await refusedHelp(request), 403);
    // Far more than is taken, so that a long paste is read for danger before it is refused.
    const { raw, over } = await readWhole(request, 2 * 1024 * 1024);
    if (over) return json({}, 413);
    const long = Buffer.byteLength(raw ?? "") > 64 * 1024;
    let a: Input;
    try {
      a = JSON.parse(raw ?? "");
    } catch {
      // Nobody knows what stood there, so the numbers come in any case.
      help = () => LINES.emergency[/\p{Script=Hebrew}/u.test(raw ?? "") ? 1 : 0];
      return refuse({}, long || !raw ? 413 : 503);
    }
    const object = !!a && typeof a === "object" && !Array.isArray(a);
    help = () => (object ? inputHelp(a) : helpFor(raw ?? ""))?.line;
    if (long) return help() ? refuse({ ok: false, error: "help" }, 200) : json({}, 413);
    if (!object) return refuse({}, 400);
    const out = await roomsOp(u, a, adapters ? { db, adapters: adapters(u) } : liveDeps(u, db));
    return out.ok === false ? refuse(out, 200) : json(out);
  } catch (e) {
    if (e instanceof RoomInputError) return refuse({ error: e.code }, 400);
    return refuse({}, 503);
  }
}

/** Who owns a webhook agent and its secret. No store yet: the default finds nobody. */
export type WebhookLookup = (
  room: string,
  handle: string
) => Promise<{ u: string; secret: string } | null>;

/** POST /api/rooms/agent-reply: a webhook agent's later answer. Refused unless the signature matches. */
export async function agentReplyRoute(
  request: NextRequest,
  db: Rpc = rpc,
  lookup: WebhookLookup = async () => null
) {
  try {
    const raw = await readBodyLimited(request, 64 * 1024);
    if (!raw) return json({}, 413);
    let head: Input;
    try {
      head = JSON.parse(raw);
    } catch {
      return json({}, 400);
    }
    const room = head?.room;
    const from = head?.from;
    if (typeof room !== "string" || typeof from !== "string") return json({}, 400);
    const found = await lookup(room, from);
    if (!found) return json({}, 404);
    if (!(await verifySignature(found.secret, raw, request.headers.get(SIGNATURE_HEADER))))
      return json({ error: "bad_signature" }, 401);
    const answer = parseReply(raw);
    if (!answer) return json({}, 400);
    if (answer.kind === "progress") return json({ ok: true });
    const turnId = head.turnId === undefined ? head.callbackId : head.turnId;
    if (turnId !== undefined && !isUuid(turnId)) return json({}, 400);
    if (head.callbackId !== undefined && head.callbackId !== turnId) return json({}, 400);
    // A safety marker can replace the parsed reply. Read identity from the signed envelope.
    if (head.messageId !== undefined && typeof head.messageId !== "string") return json({}, 400);
    // Without the talk nobody knows what this answers. Nothing is posted, and the agent can send it again.
    const snap = await snapshot(found.u, room, db);
    const context = snap && talksOf(snap, from, turnId, head.messageId);
    if (!context) return json({ error: "try_again" }, 503);
    const reply = safeReply(answer, context.talks);
    const error = reply.kind === "error";
    const out = await roomCall(
      found.u,
      "post",
      {
        room,
        handle: from,
        turn_id: turnId,
        phase: "callback",
        artifact: { replyTo: context.replyTo },
        status: error ? "failed" : reply.kind === "needs_you" ? "waiting" : "idle",
        sender_kind: error ? "system" : "agent",
        sender_handle: error ? null : from,
        verb: "report",
        body: reply.text || `@${from} hit a problem.`,
      },
      db
    );
    // Its turn has ended, so this answer is not in the room. The agent is told, and need not send it again.
    if (!wasSaved(out)) return json({ error: "stopped" }, 409);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof RoomInputError) return json({ error: e.code }, 400);
    return json({}, 503);
  }
}
