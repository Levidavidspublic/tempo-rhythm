import { z } from "zod";
import { BLOCK_CODEC_LIMITS } from "./blocks";

// Shared field definitions adapted from the #2267 client. Keep the write
// schemas separate so a read projection can never grant write access.
const modeFields = () => ({ tempoMode: z.enum(["simple", "standard", "advanced"]).optional() });
const text = z.string();
export const required = text.refine((value) => value.trim().length > 0);
export const id = z.uuid().refine((value) => value === value.toLowerCase());
export const ms = z.int();
export const email = text.trim().toLowerCase().pipe(z.email());
const date = z.iso.date().refine((value) => !value.startsWith("0000"));
const zone = required.refine((value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return !/^[+-]/.test(value);
  } catch {
    return false;
  }
});
const flag = z.boolean();
const period = z.enum(["none", "daily", "weekly", "monthly"]);
const level = z.enum(["low", "medium", "high"]);
const status = z.enum(["approved", "pending", "revoked"]);
const markdown = required.max(BLOCK_CODEC_LIMITS.maxBodyChars);
export const identity = z.object({
  user: z.object({ id, email, emailVerified: z.literal(true) }),
});
export const gate = z.strictObject({
  legacy_convex_id: z.string().nullish(),
  user_id: id,
  approval_status: status,
  role: z.enum(["user", "admin"]).nullable(),
  user_type: z.enum(["free", "paid"]).nullable(),
  email: email.nullable(),
  is_active: flag.nullable(),
  deleted_at: ms.nullable(),
});
export const profile = z.strictObject({
  name: required.nullable(),
  fullName: required.nullable(),
  onboardedAt: ms.nullable(),
});
export const approval = z.strictObject({ id, email: email.nullable(), status });
export const connection = z.enum([
  "pending_confirm",
  "connected",
  "needs_reauth",
  "unavailable",
  "revoking",
  "disconnected",
]);
export const planRow = z.strictObject({
  id, title: required.max(500), dueAt: ms, dueOn: date.optional(),
  timeEstimate: ms.min(1).max(1440).optional(), projectId: id.optional(), doOn: date.optional(),
}).refine(row => !row.doOn || !row.dueOn);
const step = z.strictObject({ id: required, text: required, completed: flag });
const phrase = z.strictObject({
  id: required,
  text: required,
  source: z.enum(["user", "derived"]),
  status: z.enum(["proposed", "accepted", "rejected"]),
});
const details = {
  title: required,
  startMinute: ms.min(0).max(1439),
  durationMinutes: ms.min(5).max(720),
  startsAtMs: ms,
  endsAtMs: ms,
  kind: z.enum(["focus", "task", "habit", "break", "other"]),
};
const blockStatus = z.enum(["planned", "done", "skipped"]);
const versioned = { id, version: ms };
export const blockAction = z
  .discriminatedUnion("action", [
    z.strictObject({
      action: z.literal("create"),
      id,
      localDate: date,
      taskId: id.optional(),
      habitId: id.optional(),
      ...details,
    }),
    z.strictObject({ action: z.literal("edit"), ...versioned, ...details }),
    z.strictObject({ action: z.literal("status"), ...versioned, status: blockStatus }),
    z.strictObject({ action: z.literal("remove"), ...versioned }),
  ])
  .refine(
    (value) =>
      !("startsAtMs" in value) ||
      value.endsAtMs - value.startsAtMs === value.durationMinutes * 60000
  );
const distinct = (values: string[]) => new Set(values).size === values.length;
export const writable = {
  tasks: z.strictObject({
    title: required,
    description: text.nullish(),
    status: z.enum(["todo", "in_progress", "done", "cancelled"]),
    priority: level,
    energy: level.nullish(),
    timeEstimate: ms.nullish(),
    flexibility: z.enum(["fixed", "elastic"]).nullish(),
    dueAt: ms.nullish(),
    dueOn: date.nullish(),
    completedAt: ms.nullish(),
    projectId: text.nullish(),
    projectName: text.nullish(),
    parentTaskId: id.nullish(),
    checklist: z
      .array(step)
      .refine((steps) => distinct(steps.map((s) => s.id)))
      .nullish(),
  }),
  notes: z.strictObject({
    title: required,
    body: text.max(BLOCK_CODEC_LIMITS.maxBodyChars),
    pinned: flag.optional(),
    periodType: period.optional(),
    date: date.nullish(),
    pageType: z
      .enum(["daily", "weekly", "plain", "project", "template", "journal", "brain-dump"])
      .nullish(),
  }),
  templates: z.strictObject({
    name: required,
    description: text.nullish(),
    periodType: period,
    body: markdown,
  }),
  habits: z.strictObject({ name: required, cadence: z.enum(["daily", "weekly"]) }),
  habit_check_ins: z.strictObject({
    habitId: id,
    localDate: date,
    checkedAt: ms,
    source: z.enum(["habits", "today", "suggestion", "legacy"]),
    note: text.nullish(),
  }),
  goals: z.strictObject({
    title: required,
    description: text.nullish(),
    targetDate: ms.nullish(),
    progressPercent: z.number().min(0).max(100).optional(),
    status: z.enum(["active", "completed", "archived"]).optional(),
  }),
  calendar_events: z.strictObject({
    title: required,
    startsAtMs: ms.nullish(),
    endsAtMs: ms.nullish(),
    startDate: date.nullish(),
    endDate: date.nullish(),
  }),
  day_plans: z.strictObject({
    localDate: date,
    timezone: zone.nullish(),
    intention: text.nullish(),
    topTaskIds: z.array(id).max(3).refine(distinct).nullish(),
    energy: level.nullish(),
    status: z.enum(["draft", "committed"]),
    committedAt: ms.nullish(),
    reflection: text.nullish(),
  }),
  focus_blocks: z.strictObject({
    startedAtMs: ms,
    durationMs: ms.min(1).max(28800000),
    label: required.max(120).nullable(),
    taskId: id.nullable(),
  }),
  user_preferences: z.strictObject({
    theme: z.enum(["system", "light", "dark"]).optional(),
    locale: z.enum(["en", "he"]).optional(),
    weekStartsOn: z.union([z.literal(0), z.literal(1), z.literal(6)]).optional(),
    timeZone: zone.optional(),
    emailReminders: flag.optional(),
    inAppNotifications: flag.optional(),
    largerType: flag.nullish(),
    friendlyLetters: flag.nullish(),
    extraSpacing: flag.nullish(),
    lessMotion: flag.nullish(),
    warmPaper: flag.nullish(),
    saveSound: flag.nullish(),
    coachWebSearch: flag.optional(),
    ...(process.env.NEXT_PUBLIC_TEMPO_PART_MODES === "1"
      ? modeFields() : {} as ReturnType<typeof modeFields>),
  }),
  coach_settings: z.strictObject({ dial: ms.min(0).max(10).optional(), panicUntil: ms.nullish() }),
  memories: z.strictObject({
    content: required.max(2000),
    sector: z.enum(["general", "semantic", "episodic", "procedural", "emotional"]),
    salience: z.number().nonnegative(),
    decayRate: z.number().nonnegative(),
    lastAccessed: ms,
    accessCount: ms.nonnegative(),
    source: z.enum(["chatgpt", "claude", "grok", "other"]).nullable(),
    importedAt: ms.nullable(),
  }),
  nags: z.strictObject({
    label: required.max(60),
    enabled: flag.optional(),
    phrases: z
      .array(phrase)
      .refine((rows) => distinct(rows.map((p) => p.id)))
      .optional(),
  }),
  flow_items: z.strictObject({
    kind: z.enum(["routine", "module", "card"]),
    title: required.max(200),
    body: required.max(20000),
    enabled: flag,
  }),
};

export const readable = {
  ...writable,
  tasks: writable.tasks.extend({ repeatCfgId: id.nullish() }),
  time_blocks: z.strictObject({
    ...details,
    localDate: date,
    dayPlanId: id.nullish(),
    taskId: id.nullish(),
    habitId: id.nullish(),
    status: blockStatus,
    source: z.enum(["user", "coach"]),
  }),
  conversations: z.strictObject({ title: required.optional(), technique: text.nullish() }),
  messages: z.strictObject({
    conversationId: id,
    role: z.enum(["user", "assistant", "system"]),
    content: text.nullable(),
  }),
  notifications: z.strictObject({
    title: required,
    body: required,
    kind: z.enum(["system", "reminder", "billing"]),
    readAt: ms.nullable(),
  }),
};
export const archivable = z.enum([
  "tasks",
  "notes",
  "templates",
  "habits",
  "habit_check_ins",
  "goals",
  "calendar_events",
  "memories",
  "nags",
  "flow_items",
]);

// A partial edit may rely on an existing column. The SQL constraints check
// the merged record under the row lock, including single-column edits.
export function checkFields(table: Resource, fields: Record<string, unknown>, patch = false) {
  if (table === "calendar_events") {
    const {
      startsAtMs: start,
      endsAtMs: end,
      startDate: first,
      endDate: last,
    } = writable.calendar_events.partial().parse(fields);
    if (start != null || end != null) {
      if (
        first != null ||
        last != null ||
        (start == null && (!patch || start === null)) ||
        (start != null && end != null && end <= start)
      )
        return false;
    } else if (first != null || last != null) {
      if (first != null && last != null) return first < last;
      return patch && first !== null && last !== null;
    } else if (!patch || (start === null && first === null)) return false;
  }
  if (table === "notes") {
    const { date: day, pageType } = fields;
    if (pageType === "daily" || pageType === "weekly") {
      if (day == null) return patch && day === undefined;
      if (pageType === "weekly" && new Date(String(day)).getUTCDay() !== 1) return false;
    }
  }
  if (table === "nags") {
    const { phrases, enabled } = writable.nags.partial().parse(fields);
    const accepted = phrases?.filter((p) => p.status === "accepted");
    if (
      accepted?.some((p) => /[\p{Extended_Pictographic}\p{Regional_Indicator}]|\u20e3/u.test(p.text))
    )
      return false;
    if (enabled && !accepted?.length && !(patch && !phrases)) return false;
  }
  return true;
}

export type UUID = string;
export type Ms = number;
export type Day = string;
export type User = z.output<typeof identity>["user"];
export type Approval = z.output<typeof approval>;
export type Access = { status: Approval["status"]; isAdmin: boolean; isAgent?: boolean; email: string; paid: boolean };
export type Profile = z.output<typeof profile>;
export type Account = {
  user: User;
  access: Access | null;
  premium: boolean;
  profile: Profile | null;
};
export type PlanRow = z.input<typeof planRow>;
export type ConnectionState = z.output<typeof connection>;
export type TimeBlockAction = z.input<typeof blockAction>;
export type BlockDetails = z.input<z.ZodObject<typeof details>>;
export type Phrase = z.input<typeof phrase>;
export type Proposal = {
  day: Day;
  rows: Array<{
    id: UUID;
    sourceLine: string;
    title: string;
    durationMin?: number;
    reason?: string;
    decision: "keep" | "drop";
  }>;
};
export type Resource = keyof typeof readable;
export type Writable = keyof typeof writable;
export type Archivable = z.input<typeof archivable>;
export type Editable = Exclude<Writable, "focus_blocks">;
export type Input<K extends Writable> = z.input<(typeof writable)[K]>;
export type Create<K extends Writable> = Input<K> &
  (K extends "goals" | "user_preferences" ? { id?: never } : { id: UUID });
export type Patch<K extends Editable> = Partial<
  K extends "flow_items" ? Omit<Input<K>, "kind"> : Input<K>
>;
export type Row<K extends Resource> = z.output<(typeof readable)[K]> & {
  _id: UUID;
  createdAt: Ms;
  updatedAt: Ms;
};
export type ErrorCode =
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
export type Failure = { code: ErrorCode; retryable: boolean; resource?: string; id?: UUID };
