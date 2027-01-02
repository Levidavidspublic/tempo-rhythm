// Agent Hub tables (contract P12): a typed wrapper around the `room(u, op, a)` database function
// (insforge/migrations/20261221080000_tempo-rooms.sql). The room engine (P13) and screens (P14)
// call these helpers; nothing here talks to a model or an agent.
// Every input is checked here first, so a bad handle, verb or id never reaches the database.
// The owner id `u` comes only from the server session: an `a` that tries to name a user is refused.
import { type Input, type Rpc, rpc } from "./connect";

export const ROOM_HANDLE = /^[a-z][a-z0-9-]{1,30}$/;
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  "all",
  "everyone",
  "here",
  "you",
  "me",
  "human",
  "system",
]);
export const ANSWER_RULES = ["conductor", "all", "none"] as const;
export const AGENT_KINDS = ["builtin", "executor", "webhook", "mcp", "email"] as const;
export const AGENT_STATUSES = ["idle", "working", "waiting", "failed", "offline"] as const;
export const ROOM_VERBS = ["chat", "instruct", "report", "ask"] as const;
export const SENDER_KINDS = ["human", "agent", "system"] as const;
export const APPROVAL_REASONS = [
  "instruct",
  "send",
  "buy",
  "post",
  "delete",
  "hop_limit",
  "plan",
] as const;
export const ROOM_OPS = [
  "create",
  "list",
  "get",
  "add_agent",
  "remove_agent",
  "post",
  "set_status",
  "rule_add",
  "rule_remove",
  "brief_get",
  "brief_put",
  "approval_add",
  "approval",
  "approvals",
  "decide",
  "archive",
  "unarchive",
] as const;

export type AnswerRule = (typeof ANSWER_RULES)[number];
export type AgentKind = (typeof AGENT_KINDS)[number];
export type AgentStatus = (typeof AGENT_STATUSES)[number];
export type RoomVerb = (typeof ROOM_VERBS)[number];
export type SenderKind = (typeof SENDER_KINDS)[number];
export type ApprovalReason = (typeof APPROVAL_REASONS)[number];
export type RoomOp = (typeof ROOM_OPS)[number];

/** `asked`: this worker went on to ask the agent. */
export type TurnOwner = { by: string; asked?: true };
export type RoomAgent = {
  id: string;
  room_id: string;
  handle: string;
  display_name: string;
  kind: AgentKind;
  connection_ref: string | null;
  model_label: string | null;
  status: AgentStatus;
  timeout_s: number;
  role?: string;
  instructions?: string;
  version?: number;
  apps?: import("../../rooms/apps").AppGrant[];
  /** Open turns by id, each with the time it runs out. */
  turns?: Record<string, string | null> | null;
  /** Who has each of these turns. Null: a send or a yes reserved it, and nobody has started it. */
  owners?: Record<string, TurnOwner | null>;
};
export type RoomMessage = {
  id: string;
  room_id: string;
  sender_kind: SenderKind;
  sender_handle: string | null;
  verb: RoomVerb;
  body: string;
  mentions: string[];
  hop: number;
  task_id: string | null;
  artifact: unknown;
  created_at: string;
  /** The id that the screen gave this send, when it gave one. */
  request_id?: string | null;
};
export type RoomBrief = {
  room_id: string;
  purpose: string | null;
  roles: unknown[];
  decisions: unknown[];
  open_questions: unknown[];
  version: number;
  updated_at: string;
};
export type RoomApproval = {
  id: string;
  room_id: string;
  message_id: string | null;
  connect_job_id: string | null;
  reason: ApprovalReason;
  payload: Record<string, unknown>;
  status: "pending" | "approved" | "declined";
  created_at?: string;
  decided_at?: string | null;
  /** The turn that a yes opened, as long as it is open, and whether its agent is asked. */
  turn_id?: string | null;
  turn_asked?: boolean;
};

/** A refused input. `code` is a short machine word; the screens map it to plain words. */
export class RoomInputError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "RoomInputError";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OWNER_KEYS = ["u", "user", "user_id", "userId", "owner"];

export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const isRoomHandle = (v: unknown): v is string =>
  typeof v === "string" && ROOM_HANDLE.test(v) && !RESERVED_HANDLES.has(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);
const text = (v: unknown, min: number, max: number) =>
  typeof v === "string" && v.trim().length >= min && v.length <= max;
const optText = (v: unknown, max: number) => v == null || text(v, 0, max);
const intIn = (v: unknown, min: number, max: number) =>
  v == null || (Number.isInteger(v) && (v as number) >= min && (v as number) <= max);
const ruleHandle = (v: unknown) => v === "*" || isRoomHandle(v);

/** Null when `a` is fine for `op`, else the reason it is refused. */
export function checkRoomInput(op: RoomOp, a: Input): string | null {
  if (OWNER_KEYS.some((k) => k in a)) return "owner_in_input";
  const room = a.room ?? a.id;
  switch (op) {
    case "create":
      if (!text(a.title, 1, 120)) return "bad_title";
      if (!optText(a.purpose, 2000)) return "bad_purpose";
      if (a.answer_rule != null && !oneOf(ANSWER_RULES, a.answer_rule)) return "bad_answer_rule";
      if (!intIn(a.max_hops, 1, 20)) return "bad_max_hops";
      return null;
    case "list":
      return a.archived == null || typeof a.archived === "boolean" ? null : "bad_archived";
    case "approvals":
      return a.room == null || isUuid(a.room) ? null : "bad_room";
    case "approval":
      return isUuid(a.id) ? null : "bad_id";
    case "decide":
      if (!isUuid(a.id)) return "bad_id";
      return a.decision === "approved" || a.decision === "declined" ? null : "bad_decision";
    default:
      break;
  }
  if (!isUuid(room)) return "bad_room";
  switch (op) {
    case "get":
    case "brief_get":
    case "archive":
    case "unarchive":
      return null;
    case "add_agent":
      if (!isRoomHandle(a.handle)) return "bad_handle";
      if (!text(a.display_name, 1, 80)) return "bad_display_name";
      if (!oneOf(AGENT_KINDS, a.kind)) return "bad_kind";
      if (!optText(a.connection_ref, 200)) return "bad_connection_ref";
      if (!optText(a.model_label, 120)) return "bad_model_label";
      return intIn(a.timeout_s, 5, 900) ? null : "bad_timeout";
    case "remove_agent":
      return isRoomHandle(a.handle) ? null : "bad_handle";
    case "set_status":
      if (!isRoomHandle(a.handle)) return "bad_handle";
      return oneOf(AGENT_STATUSES, a.status) ? null : "bad_status";
    case "post":
      if (!oneOf(SENDER_KINDS, a.sender_kind)) return "bad_sender";
      if (a.sender_kind === "agent" ? !isRoomHandle(a.sender_handle) : a.sender_handle != null)
        return "bad_sender";
      if (a.verb != null && !oneOf(ROOM_VERBS, a.verb)) return "bad_verb";
      if (!text(a.body, 1, 20000)) return "bad_body";
      if (
        a.mentions != null &&
        !(Array.isArray(a.mentions) && a.mentions.length <= 20 && a.mentions.every(isRoomHandle))
      )
        return "bad_mentions";
      if (!intIn(a.hop, 0, 100)) return "bad_hop";
      return a.task_id == null || isUuid(a.task_id) ? null : "bad_task";
    case "rule_add":
      if (!ruleHandle(a.from_handle) || !ruleHandle(a.to_handle)) return "bad_handle";
      if (
        !Array.isArray(a.verbs) ||
        a.verbs.length < 1 ||
        a.verbs.length > 4 ||
        !a.verbs.every((v) => oneOf(ROOM_VERBS, v))
      )
        return "bad_verbs";
      return a.needs_approval == null || typeof a.needs_approval === "boolean"
        ? null
        : "bad_needs_approval";
    case "rule_remove":
      return isUuid(a.rule) ? null : "bad_rule";
    case "brief_put": {
      if (!Number.isInteger(a.version) || (a.version as number) < 1) return "bad_version";
      if (!optText(a.purpose, 2000)) return "bad_purpose";
      const lists: [string, number][] = [
        ["roles", 50],
        ["decisions", 100],
        ["open_questions", 50],
      ];
      for (const [key, max] of lists) {
        const v = a[key];
        if (v != null && !(Array.isArray(v) && v.length <= max)) return `bad_${key}`;
      }
      return null;
    }
    case "approval_add":
      if (!oneOf(APPROVAL_REASONS, a.reason)) return "bad_reason";
      if (a.message_id != null && !isUuid(a.message_id)) return "bad_message";
      if (a.connect_job_id != null && !isUuid(a.connect_job_id)) return "bad_job";
      return a.payload == null || (typeof a.payload === "object" && !Array.isArray(a.payload))
        ? null
        : "bad_payload";
  }
  return "bad_op";
}

/** Calls `room(u, op, a)` after the checks above. `call` is swapped for a fake in tests. */
export async function roomCall(u: string, op: RoomOp, a: Input, call: Rpc = rpc): Promise<Input> {
  if (!isUuid(u)) throw new RoomInputError("bad_user");
  if (!oneOf(ROOM_OPS, op)) throw new RoomInputError("bad_op");
  const problem = checkRoomInput(op, a);
  if (problem) throw new RoomInputError(problem);
  return call("room", { u, op, a });
}

export type BriefWrite =
  | { ok: true; brief: RoomBrief }
  | { ok: false; conflict: true; brief: RoomBrief | null }
  | { ok: false; conflict: false; brief: null };

/** Writes the brief only if `version` is still the stored one. A stale version gets the current brief back. */
export async function putBrief(
  u: string,
  room: string,
  version: number,
  patch: Partial<Pick<RoomBrief, "purpose" | "roles" | "decisions" | "open_questions">>,
  call: Rpc = rpc
): Promise<BriefWrite> {
  const out = await roomCall(u, "brief_put", { room, version, ...patch }, call);
  if (out.ok === true) return { ok: true, brief: out.brief as RoomBrief };
  if (out.conflict === true)
    return { ok: false, conflict: true, brief: (out.brief as RoomBrief) ?? null };
  return { ok: false, conflict: false, brief: null };
}

/** Adds an agent. `taken` is true when the handle is already used in that room. */
export async function addRoomAgent(
  u: string,
  agent: Pick<RoomAgent, "handle" | "display_name" | "kind"> &
    Partial<Pick<RoomAgent, "connection_ref" | "model_label" | "timeout_s">> & { room: string },
  call: Rpc = rpc
): Promise<{ agent: RoomAgent | null; taken: boolean }> {
  const out = await roomCall(u, "add_agent", { ...agent }, call);
  return { agent: (out.agent as RoomAgent) ?? null, taken: out.error === "handle_taken" };
}
