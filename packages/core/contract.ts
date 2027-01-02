export type Profile = { name: string | null; fullName: string | null; onboardedAt: number | null };
export type User = { id: string; email: string; emailVerified: true };
export type Approval = {
  id: string;
  email: string | null;
  status: "pending" | "approved" | "revoked";
};
export type Account = {
  user: User;
  access: { status: Approval["status"]; isAdmin: boolean; email: string; paid: boolean } | null;
  premium: boolean;
  profile: Profile | null;
};
export type Level = "low" | "medium" | "high";
export type Step = { id: string; text: string; completed: boolean };
export type TaskFields = {
  title: string;
  description?: string | null;
  status: "todo" | "in_progress" | "done" | "cancelled";
  priority: Level;
  energy?: Level | null;
  timeEstimate?: number | null;
  flexibility?: "fixed" | "elastic" | null;
  doOn?: string | null;
  dueAt?: number | null;
  /** The day, when only a day was chosen. Null: an hour was chosen, or nothing is known. */
  dueOn?: string | null;
  completedAt?: number | null;
  projectId?: string | null;
  projectName?: string | null;
  parentTaskId?: string | null;
  checklist?: Step[] | null;
};
export type Task = TaskFields & { _id: string; createdAt: number; updatedAt: number };
export type TaskBackend = {
  list(uid: string, key: "tasks"): Promise<Task[]>;
  update(uid: string, key: "tasks", id: string, patch: Partial<TaskFields>): Promise<string>;
};
export type Session =
  | { status: "signedOut" }
  | { status: "restricted"; account: Account }
  | { status: "approved"; account: Account; client: TaskBackend };

type CodeError = "invalid-email" | "limited" | "unavailable";
export type RequestResult = { status: "requested" | CodeError };
export type VerifyResult = { status: "verified" | "invalid-code" | CodeError };
export type SignInActions = {
  requestInsforgeOtp(email: string): Promise<RequestResult>;
  verifyInsforgeOtp(email: string, code: string): Promise<VerifyResult>;
};

export type FailureCode =
  | "validation"
  | "invalid-email"
  | "invalid-code"
  | "session"
  | "approval"
  | "forbidden"
  | "missing"
  | "conflict"
  | "stale"
  | "expired"
  | "rate-limit"
  | "unavailable"
  | "unconfirmed";
export const failureCodes: readonly FailureCode[] = [
  "validation",
  "invalid-email",
  "invalid-code",
  "session",
  "approval",
  "forbidden",
  "missing",
  "conflict",
  "stale",
  "expired",
  "rate-limit",
  "unavailable",
  "unconfirmed",
];
export type ProposalKind = "task" | "event" | "block" | "page" | "memory";
export type ProposalSource = {
  area: "coach" | "capture" | "jobs" | "rooms";
  id: string | null;
};
export type Proposal = {
  id: string;
  kind: ProposalKind;
  title: string;
  /** Exact fields for the kind. insforge/migrations/20261223100000_lead-proposals.sql checks them. */
  payload: Record<string, unknown>;
  confidence: number;
  why: string | null;
  from: ProposalSource;
  status: "pending" | "accepted" | "rejected" | "undone";
  createdAt: number;
  undoUntil: number | null;
};
export function fail(code: FailureCode): never {
  throw { code, retryable: code === "unavailable" || code === "rate-limit" };
}

type Item = { id: string; title: string };
type DayTask = Item & {
  doOn: string | null;
  dueAt: number | null;
  /** A day-only deadline stays on this date across time zones. */
  dueOn: string | null;
  /** The server resolves a timed deadline in the task time zone. */
  dueDay: string | null;
  timeEstimate: number | null;
};
type Timed = Item & { version: number; startsAtMs: number; endsAtMs: number };
type Block = Timed & {
  taskId: string | null;
  localDate: string;
  startMinute: number;
  durationMinutes: number;
};
export type Today = {
  plan: {
    id: string | null;
    date: string;
    timezone: string;
    intention: string | null;
    topTaskIds: string[] | null;
    mood: number | null;
    doneKeys: string[];
    mode: "normal" | "small";
    undoUntil: number | null;
  };
  tasks: DayTask[];
  later: DayTask[];
  events: (Item & {
    version: number;
    startsAtMs: number | null;
    endsAtMs: number | null;
    startDate: string | null;
    endDate: string | null;
  })[];
  blocks: (Block & {
    status: "planned" | "done" | "skipped";
    bufferMinutes: number;
    firstStep: string | null;
  })[];
  load: { minutes: number; limit: number };
};
export type Move = Pick<Timed, "id" | "version" | "startsAtMs" | "endsAtMs"> & {
  kind: "event" | "block";
};
export type Moved = { item: Timed | Block };
export type Waiting = { proposals: Proposal[]; already?: (Item & { twice?: boolean })[] };
export type Capture = Waiting & { later: string[]; help?: string; modelFailed?: boolean };
export type Decision = { proposal: Proposal; savedId?: string };
export type StuckStep = { firstStep: string; minutes: number; askNext: string; alone?: true };
export type StuckInput = { timeZone?: string } & (
  | { taskId: string; text?: string }
  | { taskId?: string; text: string }
);
type Intensity = "fast" | "think" | "super";
export type Ask = {
  text: string;
  model?: string;
  intensity?: Intensity;
  history?: { role: "user" | "assistant"; content: string }[];
  chatId?: string | null;
  cards?: true;
};
export type Answer = ({ intensityApplied: boolean } | { replayed: true }) & {
  text: string;
  meta: { model: string; intensity: Intensity; byok: boolean };
  modelFailed?: true;
  chatId: string | null;
  saved: boolean;
  sources: { ref: string; kind: "file" | "link" | "chat" | "knowledge"; id: string; name: string }[];
  artifact: { kind: "openui"; program: string; fallback: string } | null;
  proposals?: Proposal[] | null;
  forget?: { id: string; content: string }[];
};
export type ChatError = {
  error: string;
  code: "bad_input" | "bad_model" | "first_words" | "budget" | "provider" | "unavailable";
};
export type Send = (
  path: string,
  init: { method: "POST"; headers: Record<string, string>; body: string }
) => Promise<{ ok: boolean; status?: number; json(): Promise<unknown> }>;
