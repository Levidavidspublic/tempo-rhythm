// Web boundary until @tempo/utils/src/tempo-backend lands. No SDK types in views.
export type Lang = "en" | "he";
export type Profile = { name: string | null; fullName: string | null; onboardedAt: number | null };
export type User = { id: string; email: string; emailVerified: true };
export type Approval = {
  id: string;
  email: string | null;
  status: "pending" | "approved" | "revoked";
};
export type Account = {
  user: User;
  access: { status: Approval["status"]; isAdmin: boolean; isAgent?: boolean; email: string; paid: boolean } | null;
  premium: boolean;
  profile: Profile | null;
};
export type Level = "low" | "medium" | "high";
export type Period = "daily" | "weekly" | "monthly" | "none";
export type Step = { id: string; text: string; completed: boolean };
export type Phrase = {
  id: string;
  text: string;
  source: "user" | "derived";
  status: "accepted" | "proposed" | "rejected";
};
export type PlanRow = { id: string; title: string; dueAt: number; dueOn?: string;
  timeEstimate?: number; projectId?: string; doOn?: string;
};
export type Details = {
  title: string;
  startMinute: number;
  durationMinutes: number;
  startsAtMs: number;
  endsAtMs: number;
  kind: "focus" | "task" | "habit" | "break" | "other";
};
type Links = { taskId?: string | null; habitId?: string | null };
type BlockState = "planned" | "done" | "skipped";
export type TimeBlockAction =
  | ({
      action: "create";
      id: string;
      localDate: string;
      taskId?: string;
      habitId?: string;
    } & Details)
  | ({ action: "edit"; id: string; version: number } & Details)
  | { action: "status"; id: string; version: number; status: BlockState }
  | { action: "remove"; id: string; version: number };
export type Fields = {
  tasks: {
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
  notes: {
    title: string;
    body: string;
    pinned?: boolean;
    periodType?: Period;
    date?: string | null;
    pageType?:
      | "daily"
      | "weekly"
      | "plain"
      | "project"
      | "template"
      | "journal"
      | "brain-dump"
      | null;
  };
  templates: { name: string; description?: string | null; periodType: Period; body: string };
  habits: { name: string; cadence: "daily" | "weekly" };
  habit_check_ins: {
    habitId: string;
    localDate: string;
    checkedAt: number;
    source: "habits" | "today" | "suggestion" | "legacy";
    note?: string | null;
  };
  goals: {
    title: string;
    description?: string | null;
    targetDate?: number | null;
    progressPercent?: number;
    status?: "active" | "completed" | "archived";
  };
  calendar_events: {
    title: string;
    startsAtMs?: number | null;
    endsAtMs?: number | null;
    startDate?: string | null;
    endDate?: string | null;
  };
  day_plans: {
    localDate: string;
    timezone?: string | null;
    intention?: string | null;
    topTaskIds?: string[] | null;
    energy?: Level | null;
    status: "draft" | "committed";
    committedAt?: number | null;
    reflection?: string | null;
  };
  time_blocks: Details &
    Links & {
      localDate: string;
      dayPlanId?: string | null;
      status: BlockState;
      source: "user" | "coach";
    };
  focus_blocks: {
    startedAtMs: number;
    durationMs: number;
    label: string | null;
    taskId: string | null;
  };
  user_preferences: {
    theme?: "system" | "light" | "dark";
    locale?: Lang;
    weekStartsOn?: 0 | 1 | 6;
    timeZone?: string;
    emailReminders?: boolean;
    inAppNotifications?: boolean;
    largerType?: boolean | null;
    friendlyLetters?: boolean | null;
    extraSpacing?: boolean | null;
    lessMotion?: boolean | null;
    warmPaper?: boolean | null;
    saveSound?: boolean | null;
    coachWebSearch?: boolean;
    tempoMode?: "simple" | "standard" | "advanced";
  };
  coach_settings: { dial?: number; panicUntil?: number | null };
  conversations: { title?: string; technique?: string | null };
  messages: {
    conversationId: string;
    role: "user" | "assistant" | "system";
    content: string | null;
  };
  notifications: {
    title: string;
    body: string;
    kind: "system" | "reminder" | "billing";
    readAt: number | null;
  };
  memories: {
    content: string;
    sector: "general" | "semantic" | "episodic" | "procedural" | "emotional";
    salience: number;
    decayRate: number;
    lastAccessed: number;
    accessCount: number;
    source: "chatgpt" | "claude" | "grok" | "other" | null;
    importedAt: number | null;
  };
  nags: { label: string; enabled?: boolean; phrases?: Phrase[] };
  flow_items: {
    kind: "routine" | "module" | "card";
    title: string;
    body: string;
    enabled: boolean;
  };
};
export type Resource = keyof Fields;
export type Row<K extends Resource> = Fields[K] & {
  _id: string;
  createdAt: number;
  updatedAt: number;
};
export type Tables = { [K in Resource]: Row<K>[] };
export type Archivable = Exclude<
  Resource,
  | "day_plans"
  | "user_preferences"
  | "coach_settings"
  | "conversations"
  | "messages"
  | "notifications"
  | "time_blocks"
  | "focus_blocks"
>;
export type Writable = Archivable | "user_preferences" | "coach_settings" | "day_plans";
export type Creatable = Writable | "focus_blocks";
export type Input<K extends Creatable> = Fields[K] &
  (K extends "goals" | "user_preferences" ? { id?: never } : { id: string });
export type Connection =
  | "pending_confirm"
  | "connected"
  | "needs_reauth"
  | "unavailable"
  | "revoking"
  | "disconnected"
  | null;
export interface Backend {
  current(): Promise<User>;
  account(): Promise<Account>;
  updateProfile(uid: string, patch: Partial<Profile>): Promise<Profile>;
  list<K extends Resource>(uid: string, key: K): Promise<Row<K>[]>;
  create<K extends Creatable>(uid: string, key: K, input: Input<K>): Promise<string>;
  update<K extends Writable>(
    uid: string,
    key: K,
    id: string,
    patch: Partial<Fields[K]>
  ): Promise<string>;
  recentlyRemovedPages(uid: string): Promise<{ id: string; title: string; at: number }[]>;
  archive(
    uid: string,
    key: Archivable,
    id: string,
    restore: boolean,
    archivedAt?: number
  ): Promise<number>;
  addPlan(uid: string, rows: PlanRow[]): Promise<string[]>;
  writeTimeBlock(uid: string, input: TimeBlockAction): Promise<string>;
  markNotificationRead(uid: string, id: string): Promise<number>;
  markAllNotificationsRead(uid: string): Promise<number>;
  connectionStatus(uid: string): Promise<Connection>;
  approvals(uid: string): Promise<Approval[]>;
  decideApproval(uid: string, target: string, status: "approved" | "revoked"): Promise<string>;
}
export type Session =
  | { status: "signedOut" }
  | { status: "restricted"; account: Account }
  | { status: "approved"; account: Account; client: Backend };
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
  | "rejected"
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
  "rejected",
  "expired",
  "rate-limit",
  "unavailable",
  "unconfirmed",
];

/** The areas with their own route, POST /api/flow/<area> (docs/contracts/tempo-wave.md section 6). */
export const flowAreas = ["today", "capture", "pages", "coach", "reach", "jobs", "rooms", "updates", "keys", "guide", "habits", "dashboards"] as const;
export type FlowArea = (typeof flowAreas)[number];

/** Something the AI wants to save. It waits for the person (section 5). */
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
export type ProposalItem = Pick<Proposal, "kind" | "title" | "payload" | "confidence" | "why">;

export function fail(code: FailureCode): never {
  throw { code, retryable: code === "unavailable" || code === "rate-limit" };
}
export function reason(e: unknown): FailureCode {
  return e && typeof e === "object" && "code" in e ? (e.code as FailureCode) : "unavailable";
}
export const uuid = () => crypto.randomUUID();
export const validId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
export function ulid() {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let time = Date.now(),
    prefix = "";
  for (let i = 0; i < 10; i++) {
    prefix = alphabet[time % 32] + prefix;
    time = Math.floor(time / 32);
  }
  return (
    prefix +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => alphabet[b % 32]).join("")
  );
}
