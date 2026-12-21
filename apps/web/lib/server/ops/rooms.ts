// Agent Hub room engine (contract P13, TRD §6.1–6.2).
// Posting a message: save it, read the @mentions, pick who answers, check the rule table,
// count hops, call each agent's adapter (in parallel), save the replies.
// Nothing here talks to a model directly: adapters do (room-adapters/*).
// The owner id `u` only ever comes from the server session.
import type { NextRequest } from "next/server";
import { chatWithBudget, rpcLedger } from "../../ai/budget";
import { userEndpointResolver } from "../../ai/byok";
import type { ChatInput } from "../../ai/provider";
import { readBodyLimited } from "../read-body";
import { tools as agentTools } from "./agents";
import { type Input, reply as json, owner, type Rpc, rpc } from "./connect";
import { builtinAdapter } from "./room-adapters/builtin";
import { executorAdapter } from "./room-adapters/executor";
import { fakeAdapter } from "./room-adapters/fake";
import {
  parseReply,
  SIGNATURE_HEADER,
  verifySignature,
  webhookAdapter,
} from "./room-adapters/webhook";
import {
  type AgentKind,
  APPROVAL_REASONS,
  type ApprovalReason,
  isRoomHandle,
  ROOM_VERBS,
  type RoomAgent,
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

type Running = { control: AbortController; handle: string };
const inFlight = new Map<string, Set<Running>>();

function track(roomId: string, control: AbortController, handle: string) {
  let set = inFlight.get(roomId);
  if (!set) {
    set = new Set();
    inFlight.set(roomId, set);
  }
  const entry = { control, handle };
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
  db: Rpc;
  adapters: Partial<Record<AdapterKind, RoomAdapter>>;
  /** Pick the adapter for an agent. Default: by `agent.kind`. */
  adapterFor?: (agent: RoomAgent) => RoomAdapter | undefined;
  /** Milliseconds before an agent counts as offline. Default: `timeout_s` × 1000. */
  timeoutMs?: (agent: RoomAgent) => number;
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
    },
    deps.db
  );
  const message = saved.message as RoomMessage | null;
  if (!message) return { ok: false, error: (saved.error as string) ?? "not_saved" };
  snap.messages.push(message);
  return dispatch(u, snap, message, input.sender, known, unknown, hop, deps);
}

// Steps 2–7 for one saved message, then onward for replies that @mention other agents.
async function dispatch(
  u: string,
  snap: RoomSnapshot,
  message: RoomMessage,
  sender: { kind: "human" | "agent"; handle: string },
  known: string[],
  unknown: string[],
  hop: number,
  deps: EngineDeps
): Promise<PostResult> {
  const { db } = deps;
  const room = snap.room.id;
  const verb = message.verb;
  const targets = pickTargets(snap, known, sender);
  const from = sender.kind === "agent" ? sender.handle : HUMAN;
  const history = historyOf(snap.messages);
  const setStatus = (handle: string, status: string) =>
    roomCall(u, "set_status", { room, handle, status }, db);
  const system = (body: string) =>
    roomCall(u, "post", { room, sender_kind: "system", verb: "report", body }, db);
  const approval = async (reason: ApprovalReason, payload: Input, jobId?: string | null) => {
    const out = await roomCall(
      u,
      "approval_add",
      { room, message_id: message.id, reason, payload, connect_job_id: jobId ?? null },
      db
    );
    return ((out.approval as Input | null)?.id as string) ?? null;
  };

  const run = async (agent: RoomAgent): Promise<TargetOutcome> => {
    const handle = agent.handle;
    // 4. Rule table: needs approval → a card, no adapter call.
    if (needsApproval(snap.rules, from, handle, verb)) {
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
    if (hop > snap.room.max_hops) {
      const approvalId = await approval("hop_limit", {
        from,
        to: handle,
        hop,
        max_hops: snap.room.max_hops,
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
    await setStatus(handle, "working");
    const control = new AbortController();
    const untrack = track(room, control, handle);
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
      history,
      hop,
      taskId: message.task_id,
    };
    try {
      const reply = await Promise.race([
        adapter.send(env, { signal: control.signal, agent }),
        aborted,
      ]);
      clearTimeout(timer);
      // 7. Save the reply.
      if (reply.kind === "needs_you") {
        await setStatus(handle, "waiting");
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
        await setStatus(handle, "failed");
        const text = (reply.text || `@${handle} hit a problem.`).slice(0, 2000);
        await system(text);
        return { handle, outcome: "failed", text };
      }
      const body = (reply.text || "(empty reply)").slice(0, 20000);
      const onward = parseMentions(body, snap.agents).known.filter((h) => h !== handle);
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
          hop: Math.min(hop + 1, 100),
          task_id: message.task_id,
        },
        db
      );
      await setStatus(handle, "idle");
      return { handle, outcome: "reply", message: (posted.message as RoomMessage) ?? null, reply };
    } catch {
      clearTimeout(timer);
      if (timedOut) {
        await setStatus(handle, "offline");
        const text = noReplyText(handle, agent.timeout_s);
        await system(text);
        return { handle, outcome: "offline", text };
      }
      if (control.signal.aborted) {
        await setStatus(handle, "idle");
        return { handle, outcome: "stopped", text: "Stopped." };
      }
      await setStatus(handle, "failed");
      const text = `@${handle} hit a problem and stopped. Try again.`;
      await system(text);
      return { handle, outcome: "failed", text };
    } finally {
      untrack();
    }
  };

  // Mentioned agents run in parallel.
  const results = await Promise.all(targets.map(run));

  // A reply that @mentions other agents is an agent-to-agent message: its hop is one more.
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
  return { ok: true, message, ignored: unknown, results, followUps };
}

/** Stop: aborts every running agent call in the room and asks each adapter to stop.
 *  With `handle` (P14's Stop button per agent), only that agent's calls stop; the others keep going. */
export async function stopRoom(
  u: string,
  room: string,
  deps: Pick<EngineDeps, "db" | "adapters">,
  handle?: string
): Promise<{ stopped: number }> {
  const running = [...(inFlight.get(room) ?? [])].filter((r) => !handle || r.handle === handle);
  for (const r of running) r.control.abort(new DOMException("Stopped", "AbortError"));
  if (!handle)
    await Promise.all(
      Object.values(deps.adapters).map((a) => a?.stop?.(room).catch(() => undefined))
    );
  if (running.length > 0)
    await roomCall(
      u,
      "post",
      {
        room,
        sender_kind: "system",
        verb: "report",
        body: handle ? `Stopped @${handle}.` : "Stopped.",
      },
      deps.db
    );
  return { stopped: running.length };
}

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

/** The live adapters for one person. Webhook secrets have no store yet, so webhook agents say "not set up". */
export function liveAdapters(
  u: string,
  db: Rpc,
  env: Record<string, string | undefined> = process.env
) {
  const chat = (input: ChatInput) =>
    chatWithBudget(input, {
      ledger: rpcLedger(db),
      deps: {
        env,
        fetch: (url, init) => fetch(url, init),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        resolveUserEndpoint: userEndpointResolver(db, env),
      },
    });
  return {
    builtin: builtinAdapter({ userId: u, chat }),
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
  if (!e2eAgents(env)) return { db, adapters };
  const fake = fakeAdapter({ delayMs: 1500 });
  return {
    db,
    adapters: { ...adapters, fake },
    adapterFor: (agent) => (agent.connection_ref === FAKE_REF ? fake : adapters[agent.kind as keyof typeof adapters]),
  };
}

/** One op for the signed-in person. `post` runs the engine; `stop` aborts running agents. */
export async function roomsOp(u: string, a: Input, deps: EngineDeps): Promise<Input> {
  const op = a.op;
  if (typeof op !== "string") throw new RoomInputError("bad_op");
  if (["u", "user", "user_id", "userId", "owner"].some((k) => k in a))
    throw new RoomInputError("owner_in_input");
  const { op: _op, ...rest } = a;
  if (PASS_THROUGH.has(op)) return roomCall(u, op as Parameters<typeof roomCall>[1], rest, deps.db);
  if (op === "post") {
    if (typeof a.room !== "string" || typeof a.body !== "string" || !a.body.trim())
      throw new RoomInputError("bad_body");
    const verb = a.verb ?? "chat";
    if (!(ROOM_VERBS as readonly unknown[]).includes(verb)) throw new RoomInputError("bad_verb");
    const out = await postMessage(
      u,
      {
        room: a.room,
        sender: { kind: "human", handle: HUMAN },
        verb: verb as RoomVerb,
        body: a.body,
        taskId: typeof a.task === "string" ? a.task : null,
      },
      deps
    );
    return out as unknown as Input;
  }
  if (op === "stop") {
    if (typeof a.room !== "string") throw new RoomInputError("bad_room");
    if (a.handle != null && !isRoomHandle(a.handle)) throw new RoomInputError("bad_handle");
    return stopRoom(u, a.room, deps, (a.handle as string | undefined) ?? undefined);
  }
  if (op === "options") return roomOptions();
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
