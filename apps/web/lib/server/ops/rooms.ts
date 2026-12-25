// Agent Hub room engine (contract P13, TRD §6.1–6.2).
// Posting a message: save it, read the @mentions, pick who answers, check the rule table,
// count hops, call each agent's adapter (in parallel), save the replies.
// Nothing here talks to a model directly: adapters do (room-adapters/*).
// The owner id `u` only ever comes from the server session.
import type { NextRequest } from "next/server";
import { chatWithBudget, rpcLedger } from "../../ai/budget";
import { userEndpointResolver } from "../../ai/byok";
import { isFakeMode, type ChatInput } from "../../ai/provider";
import { editFromInput } from "../../rooms/brief";
import {
  type ApprovalRow,
  mergeNeedsYou,
  type NeedsYouItem,
  type NeedsYouJob,
} from "../../rooms/needs-you";
import { readBodyLimited } from "../read-body";
import { agents as agentsOp, tools as agentTools } from "./agents";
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
import { autoPatchBrief, type BriefChat, type RoundMessage, saveUserBrief } from "./room-brief";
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
} from "./rooms-db";

export type AdapterKind = AgentKind | "fake";

export type Envelope = {
  contract: "tempo-room/v1";
  roomId: string;
  to: string;
  from: { kind: "human" | "agent"; handle: string };
  verb: RoomVerb;
  text: string;
  brief: RoomBrief | null;
  history: { from: string; text: string }[];
  hop: number;
  /** The task this message is about, when it has one (the Executor adapter needs it). */
  taskId?: string | null;
};

export type Reply = {
  kind: "final" | "progress" | "error" | "needs_you";
  text: string;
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

type Running = { u: string; control: AbortController; handle: string };
const inFlight = new Map<string, Set<Running>>();

function track(u: string, roomId: string, control: AbortController, handle: string) {
  let set = inFlight.get(roomId);
  if (!set) {
    set = new Set();
    inFlight.set(roomId, set);
  }
  const entry = { u, control, handle };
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

// room(get) and set_status both return the database timestamp. Keep its full
// precision. A handle alone can be reused by a replacement agent.
type StoredAgent = RoomAgent & { updated_at?: string };
type Turn = { agentId: string; started: string };
type TurnInfo = { turn?: Turn; stops?: Turn[] };

function turnOf(agent?: StoredAgent): Turn | undefined {
  if (agent?.updated_at) return { agentId: agent.id, started: agent.updated_at };
}

function stoppedBy(message: RoomMessage, turn: Turn) {
  if (message.sender_kind !== "system") return false;
  const stops = (message.artifact as TurnInfo | null)?.stops;
  return (
    Array.isArray(stops) &&
    stops.some((stop) => stop.agentId === turn.agentId && stop.started >= turn.started)
  );
}

const interrupted = (handle: string) => `@${handle} did not answer. You can ask again.`;

// Same grace as updates_agents. Webhooks can legitimately answer later.
// Project the expired state on read. An unconditional set_status from a poll
// could overwrite a newer turn, and concurrent polls would post twice.
function roomView(u: string, out: Input): Input {
  if (!out.room) return out;
  const room = (out.room as RoomSnapshot["room"]).id;
  const messages = [...((out.messages as RoomMessage[]) ?? [])];
  const agents = ((out.agents as StoredAgent[]) ?? []).map((agent) => {
    const turn = turnOf(agent);
    if (agent.status !== "working" || !turn) return agent;
    if (messages.some((m) => stoppedBy(m, turn))) return { ...agent, status: "idle" };
    if (
      agent.kind === "webhook" ||
      !(Date.now() - Date.parse(turn.started) > (agent.timeout_s + 300) * 1000) ||
      [...(inFlight.get(room) ?? [])].some((r) => r.u === u && r.handle === agent.handle)
    )
      return agent;
    // A process can also exit between saving a reply and clearing its status.
    if (
      messages.some((m) => {
        const saved = (m.artifact as TurnInfo | null)?.turn;
        return saved?.agentId === turn.agentId && saved.started === turn.started;
      })
    )
      return { ...agent, status: "idle" };
    messages.push({
      id: `interrupted-${agent.id}-${turn.started}`,
      room_id: room,
      sender_kind: "system",
      sender_handle: null,
      verb: "report",
      body: interrupted(agent.handle),
      mentions: [],
      hop: 0,
      task_id: null,
      artifact: null,
      created_at: turn.started,
    });
    return { ...agent, status: "offline" };
  });
  return { ...out, agents, messages };
}

// A stop can land between checking the turn and inserting its answer. Keep
// that answer out of both the screen and subsequent model history.
async function readRoom(u: string, input: Input, db: Rpc) {
  const out = await roomCall(u, "get", input, db);
  if (!Array.isArray(out.messages)) return out;
  const messages = (out.messages as RoomMessage[]).filter((m, index, all) => {
    const turn = (m.artifact as TurnInfo | null)?.turn;
    return !turn || !all.some((entry, i) => i < index && stoppedBy(entry, turn));
  });
  return { ...out, messages };
}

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
  /** The Fast model that patches the room brief after each round (P16). Missing: no auto patch. */
  briefChat?: BriefChat;
};

export type PostInput = {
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
      ignored: string[];
      results: TargetOutcome[];
      /** Agent-to-agent follow-ups started by a reply's own @mentions. */
      followUps: PostResult[];
    };

async function snapshot(u: string, room: string, db: Rpc): Promise<RoomSnapshot | null> {
  const out = await readRoom(u, { room }, db);
  if (!out.room) return null;
  return {
    room: out.room as RoomSnapshot["room"],
    agents: (out.agents as RoomAgent[]) ?? [],
    rules: (out.rules as RoomRule[]) ?? [],
    brief: (out.brief as RoomBrief) ?? null,
    messages: (out.messages as RoomMessage[]) ?? [],
  };
}

const historyOf = (messages: readonly RoomMessage[]) =>
  messages.slice(-HISTORY_SIZE).map((m) => ({
    from: m.sender_kind === "human" ? HUMAN : (m.sender_handle ?? m.sender_kind),
    text: m.body,
  }));

/** Posts a message and runs every agent it reaches. Never throws for an agent's failure. */
export async function postMessage(
  u: string,
  input: PostInput,
  deps: EngineDeps
): Promise<PostResult> {
  const snap = await snapshot(u, input.room, deps.db);
  if (!snap) return { ok: false, error: "no_room" };
  if (snap.room.archived_at) return { ok: false, error: "archived" };
  return saveAndDispatch(u, input, deps, snap);
}

async function saveAndDispatch(
  u: string,
  input: PostInput,
  deps: EngineDeps,
  snap: RoomSnapshot,
  requestId?: string
): Promise<PostResult> {
  const hop = input.sender.kind === "agent" ? (input.parentHop ?? 0) + 1 : 0;
  const { known, unknown } = parseMentions(input.body, snap.agents);
  // 1. Save the message.
  const saved = await roomCall(
    u,
    "post",
    {
      room: input.room,
      sender_kind: input.sender.kind,
      sender_handle: input.sender.kind === "agent" ? input.sender.handle : null,
      verb: input.verb ?? "chat",
      body: input.body.slice(0, 20000),
      mentions: known,
      hop: Math.min(hop, 100),
      task_id: input.taskId ?? null,
      ...(requestId ? { artifact: { requestId } } : {}),
    },
    deps.db
  );
  const message = saved.message as RoomMessage | null;
  if (!message) return { ok: false, error: (saved.error as string) ?? "not_saved" };
  snap.messages.push(message);
  return dispatch(u, snap, message, input.sender, known, unknown, hop, deps);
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
    setStatus: (handle: string, status: string) =>
      roomCall(u, "set_status", { room, handle, status }, deps.db),
    system: (body: string) =>
      roomCall(u, "post", { room, sender_kind: "system", verb: "report", body }, deps.db),
    approval: async (reason: ApprovalReason, payload: Input, jobId?: string | null) => {
      const out = await roomCall(
        u,
        "approval_add",
        { room, message_id: message.id, reason, payload, connect_job_id: jobId ?? null },
        deps.db
      );
      return ((out.approval as Input | null)?.id as string) ?? null;
    },
  };
}

/** What a person already said yes to: skip that gate when the card's call runs (P15). */
export type Skip = { rules?: boolean; hops?: boolean };

/** Steps 4–7 for one agent: rule check, hop check, adapter call, save the reply. */
async function runAgent(ctx: RunCtx, agent: RoomAgent, skip: Skip = {}): Promise<TargetOutcome> {
  const { u, snap, message, sender, hop, deps } = ctx;
  const { db } = deps;
  const room = snap.room.id;
  const verb = message.verb;
  const from = sender.kind === "agent" ? sender.handle : HUMAN;
  const { setStatus, system, approval } = roomTools(ctx);
  const handle = agent.handle;
  const removed = async (): Promise<TargetOutcome> => {
    const text = `@${handle} was removed before it answered.`;
    await system(text);
    return { handle, outcome: "failed", text };
  };
  // 4. Rule table: needs approval → a card, no adapter call.
  if (!skip.rules && needsApproval(snap.rules, from, handle, verb)) {
    const reason = asReason(verb, "send");
    const approvalId = await approval(reason, {
      from,
      to: handle,
      verb,
      text: message.body.slice(0, 2000),
    });
    return { handle, outcome: "approval", reason, approvalId };
  }
  // 5. Hops: above max_hops → a hop_limit card.
  if (!skip.hops && hop > snap.room.max_hops) {
    const approvalId = await approval("hop_limit", {
      from,
      to: handle,
      hop,
      max_hops: snap.room.max_hops,
      verb,
      text: message.body.slice(0, 2000),
    });
    return { handle, outcome: "approval", reason: "hop_limit", approvalId };
  }
  const adapter = deps.adapterFor ? deps.adapterFor(agent) : deps.adapters[agent.kind];
  if (!adapter) {
    await setStatus(handle, "failed");
    const text = `@${handle} cannot be reached from here yet.`;
    await system(text);
    return { handle, outcome: "failed", text };
  }
  // 6. Working; call with the brief and the last 20 messages.
  const working = await setStatus(handle, "working");
  if (working.ok === false) return removed();
  const turn = turnOf(working.agent as StoredAgent);
  const stopped: TargetOutcome = { handle, outcome: "stopped", text: "Stopped." };
  const control = new AbortController();
  const untrack = track(u, room, control, handle);
  // When two different questions overlap, both deserve answers. Only the
  // latest turn should clear the agent's working status.
  let latest = true;
  const cancelled = async () => {
    if (control.signal.aborted && !timedOut) return true;
    if (!turn) return false;
    const current = await snapshot(u, room, db);
    const live = current?.agents.find((a) => a.id === turn.agentId);
    latest = turnOf(live)?.started === turn.started;
    return (
      !live ||
      !current ||
      (control.signal.aborted && !timedOut) ||
      current.messages.some((m) => stoppedBy(m, turn))
    );
  };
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
  const env: Envelope = {
    contract: "tempo-room/v1",
    roomId: room,
    to: handle,
    from: { kind: sender.kind, handle: from },
    verb,
    text: message.body,
    brief: snap.brief,
    history: historyOf(snap.messages),
    hop,
    taskId: message.task_id,
  };
  try {
    const reply = await Promise.race([
      adapter.send(env, { signal: control.signal, agent }),
      aborted,
    ]);
    if (!reply.call || reply.kind !== "final") clearTimeout(timer);
    if (await cancelled()) return stopped;
    if (timedOut) throw control.signal.reason;
    // 7. Save the reply.
    if (reply.kind === "needs_you") {
      if (latest) await setStatus(handle, "waiting");
      const reason = asReason(reply.approval?.reason, "send");
      const approvalId = await approval(
        reason,
        {
          from: handle,
          message: (reply.approval?.message ?? reply.text).slice(0, 2000),
          request_id: reply.approval?.requestId ?? null,
        },
        reply.approval?.jobId
      );
      return { handle, outcome: "approval", reason, approvalId };
    }
    if (reply.kind === "progress") {
      // The agent took it and will answer later (webhook 202). Status stays "working".
      return { handle, outcome: "reply", message: null, reply };
    }
    if (reply.kind === "error") {
      if (latest) await setStatus(handle, "failed");
      const text = (reply.text || `@${handle} hit a problem.`).slice(0, 2000);
      await system(text);
      return { handle, outcome: "failed", text };
    }
    let body = (reply.text || "(empty reply)").slice(0, 20000);
    if (reply.call) {
      try {
        const note = await Promise.race([
          aborted,
          appCall(
            { u, db, tools: deps.tools ?? [] },
            {
              roomId: room,
              handle,
              version: agent.version,
              messageId: message.id,
              apps: agent.apps,
            },
            reply.call
          ),
        ]);
        clearTimeout(timer);
        body = `${body.slice(0, 10000)}\n${note}`;
      } catch (error) {
        clearTimeout(timer);
        if (timedOut) throw error;
        if (await cancelled()) return stopped;
        if (latest && (await setStatus(handle, "failed")).ok === false) return removed();
        const text = `@${handle} could not use that app. Check its access and connection.`;
        await system(text);
        return { handle, outcome: "failed", text };
      }
    }
    if (reply.call && (await cancelled())) return stopped;
    const onward = parseMentions(reply.text, snap.agents).known.filter((h) => h !== handle);
    const posted = await roomCall(
      u,
      "post",
      {
        room,
        sender_kind: "agent",
        sender_handle: handle,
        verb: "report",
        body,
        mentions: onward,
        ...(turn ? { artifact: { turn } } : {}),
        hop: Math.min(hop + 1, 100),
        task_id: message.task_id,
      },
      db
    );
    if (posted.error === "unknown_sender") return removed();
    if (await cancelled()) return stopped;
    if (latest) await setStatus(handle, "idle");
    return { handle, outcome: "reply", message: (posted.message as RoomMessage) ?? null, reply };
  } catch {
    clearTimeout(timer);
    if (await cancelled()) return stopped;
    if (timedOut) {
      if (latest) await setStatus(handle, "offline");
      const text = noReplyText(handle, agent.timeout_s);
      await system(text);
      return { handle, outcome: "offline", text };
    }
    if (latest) await setStatus(handle, "failed");
    const text = `@${handle} hit a problem and stopped. Try again.`;
    await system(text);
    return { handle, outcome: "failed", text };
  } finally {
    clearTimeout(timer);
    untrack();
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
  deps: EngineDeps
): Promise<PostResult> {
  const ctx: RunCtx = { u, snap, message, sender, hop, deps };
  // Mentioned agents run in parallel.
  const targets = pickTargets(snap, known, sender);
  if (sender.kind === "human" && !targets.length && !known.length)
    await roomTools(ctx).system("Nobody was asked. Use @ to choose.");
  const results = await Promise.all(targets.map((a) => runAgent(ctx, a)));
  const followUps = await passOn(u, snap, results, deps);
  return { ok: true, message, ignored: unknown, results, followUps };
}

/** Every message of one round, oldest first: what the brief patch reads (P16). */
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

// Serialize competing Stops in this worker, including room-wide vs individual.
const stopping = new Map<string, Promise<{ stopped: number }>>();

/** Stop: aborts every running agent call in the room and asks each adapter to stop.
 *  With `handle` (P14's Stop button per agent), only that agent's calls stop; the others keep going. */
export async function stopRoom(
  u: string,
  room: string,
  deps: Pick<EngineDeps, "db" | "adapters">,
  handle?: string
): Promise<{ stopped: number }> {
  const key = `${u}/${room.toLowerCase()}`;
  const prior = stopping.get(key);
  const pending = (async () => {
    await prior?.catch(() => undefined);
    return stopTurns(u, room, deps, handle);
  })();
  stopping.set(key, pending);
  try {
    return await pending;
  } finally {
    if (stopping.get(key) === pending) stopping.delete(key);
  }
}

async function stopTurns(
  u: string,
  room: string,
  deps: Pick<EngineDeps, "db" | "adapters">,
  handle?: string
) {
  const snap = await snapshot(u, room, deps.db);
  if (!snap || snap.room.archived_at) return { stopped: 0 };
  room = snap.room.id;
  const running = [...(inFlight.get(room) ?? [])].filter(
    (r) => r.u === u && !r.control.signal.aborted && (!handle || r.handle === handle)
  );
  const working = snap.agents.filter((a) => {
    if (a.status !== "working" || (handle && a.handle !== handle)) return false;
    const turn = turnOf(a);
    return !turn || !snap.messages.some((m) => stoppedBy(m, turn));
  });
  const remote = working.filter((a) => !running.some((r) => r.handle === a.handle));
  const stopped = running.length + remote.length;
  if (!stopped) return { stopped: 0 };

  const stops = working.flatMap((a) => turnOf(a) ?? []);
  const lines = remote.map((a) => interrupted(a.handle));
  if (running.length) lines.unshift(handle ? `Stopped @${handle}.` : "Stopped.");
  const saved = await roomCall(
    u,
    "post",
    {
      room,
      sender_kind: "system",
      verb: "report",
      body: lines.join("\n"),
      artifact: { stops },
    },
    deps.db
  );
  if (!saved.message) return { stopped: 0 };
  for (const r of running) r.control.abort(new DOMException("Stopped", "AbortError"));
  // A new question may already have reached that handle during the write.
  const current = await snapshot(u, room, deps.db);
  await Promise.all(
    working.map(async (a) => {
      const live = current?.agents.find((g) => g.id === a.id);
      if (live?.status === "working" && turnOf(live)?.started === turnOf(a)?.started)
        await roomCall(u, "set_status", { room, handle: a.handle, status: "idle" }, deps.db);
    })
  );
  if (!handle && running.length)
    await Promise.all(
      Object.values(deps.adapters).map((a) => a?.stop?.(room).catch(() => undefined))
    );
  return { stopped };
}

// ---------- Needs you: approve or decline a card (contract P15) ----------

/** Executor jobs (PR #2331 `connect_jobs`) that wait for a yes, and the two answers. */
export type JobsPort = {
  needsYou(u: string): Promise<NeedsYouJob[]>;
  /** Runs the job with the person's yes. Null when it could not run (for example, already decided). */
  run(u: string, job: NeedsYouJob): Promise<{ state: string; result: string | null } | null>;
  decline(u: string, job: NeedsYouJob): Promise<boolean>;
};

export type Decision = "approved" | "declined";

export type DecideResult =
  | { ok: false; error: "already_decided" | "no_room" | "no_jobs" }
  | {
      ok: true;
      decision: Decision;
      results: TargetOutcome[];
      followUps: PostResult[];
      job?: { state: string; result: string | null } | null;
    };

const declinedText = (handle: string | null) =>
  handle ? `@${handle}: declined by you.` : "Declined by you.";

/** Approve or decline one room card. The database changes a pending card once, so the waiting call
 *  runs at most once even if Approve is pressed twice. Decline makes no call: it records the answer
 *  and tells the agent "declined by you" in the room. */
export async function decideApproval(
  u: string,
  input: { id: string; decision: Decision },
  deps: EngineDeps
): Promise<DecideResult> {
  const out = await roomCall(u, "decide", { id: input.id, decision: input.decision }, deps.db);
  const ap = out.approval as RoomApproval | null;
  if (out.ok !== true || !ap || ap.payload?.change) return { ok: false, error: "already_decided" };
  const p = (ap.payload ?? {}) as Input;
  const to = typeof p.to === "string" ? p.to : null;
  const from = typeof p.from === "string" ? p.from : null;
  // The agent the card is about: the one that would act, else the agent that asked.
  const handle = to ?? (from && from !== HUMAN ? from : null);
  const snap = await snapshot(u, ap.room_id, deps.db);
  if (!snap) return { ok: false, error: "no_room" };
  const agent = handle ? snap.agents.find((a) => a.handle === handle) : undefined;
  const message: RoomMessage = snap.messages.find((m) => m.id === ap.message_id) ?? {
    id: ap.message_id ?? "",
    room_id: ap.room_id,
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
  const { setStatus, system } = roomTools(ctx);
  const done = (results: TargetOutcome[] = [], followUps: PostResult[] = []): DecideResult => ({
    ok: true,
    decision: input.decision,
    results,
    followUps,
  });

  if (input.decision === "declined") {
    if (ap.connect_job_id && deps.jobs) {
      const job = (await deps.jobs.needsYou(u).catch(() => [])).find(
        (j) => j.id === ap.connect_job_id
      );
      if (job) await deps.jobs.decline(u, job).catch(() => false);
    }
    if (agent && agent.status === "waiting") await setStatus(agent.handle, "idle");
    await system(declinedText(handle));
    return done();
  }

  // Approved. An Executor job: run it with the yes, and post what came back.
  if (ap.connect_job_id) {
    const jobs = deps.jobs;
    const job = jobs
      ? (await jobs.needsYou(u).catch(() => [])).find((j) => j.id === ap.connect_job_id)
      : undefined;
    if (!jobs || !job) {
      await system("This Executor job is no longer waiting. Check Executor before trying again.");
      return done();
    }
    const working = agent ? await setStatus(agent.handle, "working") : null;
    const turn = turnOf(working?.agent as StoredAgent);
    const after = await jobs.run(u, job).catch(() => null);
    if (turn) {
      const current = await snapshot(u, ap.room_id, deps.db);
      if (!current || current.messages.some((m) => stoppedBy(m, turn))) return done();
    }
    const who = agent?.handle ?? null;
    if (after?.state === "done") {
      if (who)
        await roomCall(
          u,
          "post",
          {
            room: ap.room_id,
            sender_kind: "agent",
            sender_handle: who,
            ...(turn ? { artifact: { turn } } : {}),
            verb: "report",
            body: (after.result ?? "Done.").slice(0, 20000),
            hop: Math.min(message.hop + 1, 100),
          },
          deps.db
        );
      else await system((after.result ?? "Done.").slice(0, 2000));
      if (who) await setStatus(who, "idle");
    } else if (after?.state === "needs you") {
      await roomTools(ctx).approval(
        "send",
        {
          from: who ?? job.path,
          message: (after.result ?? "Executor needs a yes.").slice(0, 2000),
        },
        job.id
      );
      if (who) await setStatus(who, "waiting");
    } else {
      if (who) await setStatus(who, "failed");
      await system(
        (after?.result ?? "No confirmed result. Check Executor before trying again.").slice(0, 2000)
      );
    }
    return { ok: true, decision: "approved", results: [], followUps: [], job: after };
  }

  if (!handle) {
    await system("Approved.");
    return done();
  }
  if (!agent) {
    await system(`@${handle} is not in this room any more. Nothing was sent.`);
    return done();
  }
  // A rule or hop card: run the call that was waiting, past the gate the person just opened.
  if (to) {
    const result = await runAgent(ctx, agent, { rules: true, hops: true });
    const followUps = await passOn(u, snap, [result], deps);
    return done([result], followUps);
  }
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
  const result = await runAgent(
    { ...ctx, message: yes, sender: { kind: "human", handle: HUMAN }, hop: 0 },
    agent,
    {
      rules: true,
      hops: true,
    }
  );
  const followUps = await passOn(u, snap, [result], deps);
  return done([result], followUps);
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
    const ok = await deps.jobs.decline(u, job).catch(() => false);
    return ok
      ? { ok: true, decision: "declined", results: [], followUps: [] }
      : { ok: false, error: "already_decided" };
  }
  const after = await deps.jobs.run(u, job).catch(() => null);
  if (!after) return { ok: false, error: "already_decided" };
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
  let tools: { path: string; read: boolean }[] = [];
  try {
    tools = agentTools(env.TEMPO_AGENT_TOOLS).map((t) => ({ path: t.path, read: t.read }));
  } catch {
    tools = [];
  }
  return { tools, fake: e2eAgents(env) };
}

// ---------- HTTP: /api/rooms and /api/rooms/agent-reply ----------

const PASS_THROUGH = new Set([
  "create",
  "list",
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
  const chat = liveChat(db, env);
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

// A keyed send returns a stable receipt. Replies and the brief are read
// through get. Never infer a retry from text or time. The existing RPC only
// exposes 200 messages and cannot make the lookup + insert atomic across workers.
const posting = new Map<string, Promise<Input>>();

async function submitPost(
  u: string,
  input: PostInput,
  deps: EngineDeps,
  requestId?: string
): Promise<Input> {
  const snap = await snapshot(u, input.room, deps.db);
  if (!snap) return { ok: false, error: "no_room" };
  if (snap.room.archived_at) return { ok: false, error: "archived" };
  if (requestId) {
    const prior = snap.messages.find(
      (m) => m.sender_kind === "human" && (m.artifact as Input | null)?.requestId === requestId
    );
    if (prior) return { ok: true, message: prior };
  }
  const out = await saveAndDispatch(u, input, deps, snap, requestId);
  if (!out.ok) return out;
  const patched =
    deps.briefChat &&
    (await autoPatchBrief(u, input.room, roundMessages(out), {
      db: deps.db,
      chat: deps.briefChat,
    }));
  if (requestId) return { ok: true, message: out.message };
  return patched ? { ...out, brief: patched.brief } : out;
}

async function keyedPost(
  u: string,
  input: PostInput,
  deps: EngineDeps,
  requestId: string
): Promise<Input> {
  const key = `${u}/${input.room.toLowerCase()}/${requestId}`;
  const pending = posting.get(key) ?? submitPost(u, input, deps, requestId);
  posting.set(key, pending);
  try {
    const result = await pending;
    const saved = result.message as RoomMessage | undefined;
    if (
      saved &&
      (saved.body !== input.body || saved.verb !== input.verb || saved.task_id !== input.taskId)
    )
      return { ok: false, error: "request_conflict" };
    return result;
  } finally {
    if (posting.get(key) === pending) posting.delete(key);
  }
}

/** One op for the signed-in person. `post` runs the engine; `stop` aborts running agents;
 *  `needs_you`, `decide` and `decide_job` are the Needs-you cards (P15). */
export async function roomsOp(u: string, a: Input, deps: EngineDeps): Promise<Input> {
  const op = a.op;
  if (typeof op !== "string") throw new RoomInputError("bad_op");
  if (["u", "user", "user_id", "userId", "owner"].some((k) => k in a))
    throw new RoomInputError("owner_in_input");
  const { op: _op, ...rest } = a;
  if (op === "get") return roomView(u, await readRoom(u, rest, deps.db));
  if (PASS_THROUGH.has(op)) return roomCall(u, op as Parameters<typeof roomCall>[1], rest, deps.db);
  if (op === "post") {
    if (typeof a.room !== "string" || typeof a.body !== "string" || !a.body.trim())
      throw new RoomInputError("bad_body");
    const verb = a.verb ?? "chat";
    if (!(ROOM_VERBS as readonly unknown[]).includes(verb)) throw new RoomInputError("bad_verb");
    const input: PostInput = {
      room: a.room,
      sender: { kind: "human", handle: HUMAN },
      verb: verb as RoomVerb,
      body: a.body,
      taskId: typeof a.task === "string" ? a.task.toLowerCase() : null,
    };
    if (a.requestId === undefined) return submitPost(u, input, deps);
    if (!isUuid(a.requestId)) throw new RoomInputError("bad_request_id");
    if (!isUuid(a.room)) throw new RoomInputError("bad_room");
    if (a.body.length > 20000) throw new RoomInputError("bad_body");
    return keyedPost(u, input, deps, a.requestId.toLowerCase());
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
    return stopRoom(u, a.room, deps, (a.handle as string | undefined) ?? undefined);
  }
  if (op === "options") return roomOptions();
  if (op === "needs_you") return needsYouList(u, deps);
  if (op === "decide" || op === "decide_job") {
    if (!isUuid(a.id)) throw new RoomInputError("bad_id");
    const input = { id: a.id, decision: decisionOf(a.decision) };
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
  try {
    const u = await identity(request);
    if (!u) return json({}, 403);
    const raw = await readBodyLimited(request, 64 * 1024);
    if (!raw) return json({}, 413);
    const a = JSON.parse(raw);
    if (!a || typeof a !== "object" || Array.isArray(a)) return json({}, 400);
    return json(await roomsOp(u, a, adapters ? { db, adapters: adapters(u) } : liveDeps(u, db)));
  } catch (e) {
    if (e instanceof RoomInputError) return json({ error: e.code }, 400);
    return json({}, 503);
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
    const reply = parseReply(raw);
    if (!reply) return json({}, 400);
    if (reply.kind === "progress") return json({ ok: true });
    const snap = await snapshot(found.u, room, db);
    const agent = snap?.agents.find((a) => a.handle === from);
    if (!agent || !snap) return json({}, 404);
    const turn = turnOf(agent);
    // A signed callback has no request ID. Once stopped, require a new working
    // turn before accepting another reply from this membership.
    if (
      snap.messages.some((m) => {
        if (agent.status === "working") return turn && stoppedBy(m, turn);
        const stops = (m.artifact as TurnInfo | null)?.stops;
        return (
          m.sender_kind === "system" &&
          Array.isArray(stops) &&
          stops.some((s) => s.agentId === agent.id)
        );
      })
    )
      return json({ ok: true });
    await roomCall(
      found.u,
      "post",
      reply.kind === "error"
        ? {
            room,
            sender_kind: "system",
            verb: "report",
            body: reply.text || `@${from} hit a problem.`,
          }
        : {
            room,
            sender_kind: "agent",
            sender_handle: from,
            ...(turn ? { artifact: { turn } } : {}),
            verb: "report",
            body: reply.text || "(empty reply)",
          },
      db
    );
    await roomCall(
      found.u,
      "set_status",
      {
        room,
        handle: from,
        status: reply.kind === "error" ? "failed" : reply.kind === "needs_you" ? "waiting" : "idle",
      },
      db
    );
    return json({ ok: true });
  } catch (e) {
    if (e instanceof RoomInputError) return json({ error: e.code }, 400);
    return json({}, 503);
  }
}
