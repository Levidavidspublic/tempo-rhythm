import { z } from "zod";

/** Limits a person can meet. The database checks the hard ones again. */
export const most = { steps: 10, name: 80, words: 200, cents: 100_000 } as const;

const id = z.uuid();
const version = z.number().int().min(0).max(2_147_483_647);
const text = (limit: number) => z.string().max(limit).refine((s) => !!s.trim());

/** `agent: null` is Tempo's own helper. `ask` is the person's own wish to be asked first. */
export const stepShape = z.strictObject({
  words: text(most.words),
  agent: id.nullable(),
  cents: z.number().int().min(0).max(most.cents),
  ask: z.boolean(),
});
export type Step = z.infer<typeof stepShape>;

/** `uid` is who the screen was drawn for. The server never takes the owner from it, it only compares. */
const mine = { uid: id };
const clock = { zone: z.string().min(1).max(100), time: z.iso.time({ precision: -1 }) };
const schedule = z.union([
  z.strictObject({ ...clock, date: z.iso.date() }),
  z.strictObject({
    ...clock,
    days: z.array(z.number().int().min(1).max(7)).min(1).max(7).refine((days) => new Set(days).size === days.length),
  }),
]);
export type Schedule = z.infer<typeof schedule>;
export type ScheduleState = {
  revision: number;
  spec: Schedule | null;
  due: string | null;
  note: "missed" | "limit" | null;
};
const event = z.enum(["task", "page", "goal"]);
export type WorkflowEvent = z.infer<typeof event>;
export type EventState = {
  choice: WorkflowEvent | null;
  on: boolean;
  last: { kind: WorkflowEvent; at: string } | null;
  title: string | null;
};
export const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list"), uid: id.optional() }),
  z.strictObject({
    op: z.literal("save"),
    ...mine,
    id,
    version,
    tap: id,
    name: text(most.name),
    steps: z.array(stepShape).min(1).max(most.steps),
    closed: z.string().optional(),
  }),
  z.strictObject({ op: z.literal("copy"), ...mine, id, from: id }),
  z.strictObject({ op: z.literal(["away", "restore"]), ...mine, id, version }),
  z.strictObject({ op: z.literal("event"), ...mine, id, version, revision: version, event }),
  z.strictObject({ op: z.literal("schedule"), ...mine, id, version, revision: version, schedule: schedule.nullable() }),
  z.strictObject({ op: z.literal("start"), ...mine, id, version, tap: id }),
  z.strictObject({ op: z.literal("yes"), ...mine, id, n: z.number().int().min(1).max(most.steps) }),
  z.strictObject({ op: z.literal(["stop", "run"]), ...mine, id }),
]);
export type Command = z.infer<typeof command>;

export type Workflow = {
  id: string;
  name: string;
  steps: Step[];
  version: number;
  away: boolean;
};
export type StepState = "waiting" | "working" | "yes" | "done" | "stopped" | "failed";
export type Run = {
  id: string;
  workflow: string;
  name: string;
  state: "working" | "done" | "stopped" | "failed";
  hold: "plan" | "limit" | "busy" | "helper" | null;
  startedAt: string;
  endedAt: string | null;
  /** The answers travel with a run that works, and otherwise only when they are asked for. */
  whole: boolean;
  /** The most that the steps the person let begin may cost. */
  cents: number;
  steps: {
    n: number;
    words: string;
    agent: string;
    cents: number;
    ask: boolean;
    state: StepState;
    answer: string | null;
  }[];
};
export type Agent = { id: string; name: string; outside: boolean };
export type View = {
  uid: string;
  plan: boolean;
  /** Whether Tempo's agents are on at all. */
  crew: boolean;
  cap: number;
  reserved: number;
  agents: Agent[];
  workflows: Workflow[];
  events?: Record<string, EventState>;
  schedules?: Record<string, ScheduleState> | null;
  zone?: string | null;
  runs: Run[];
};
export type Refusal =
  | "validation" | "session" | "approval" | "missing" | "stale" | "plan" | "full"
  | "past" | "agent" | "active" | "limit" | "busy" | "crew" | "unavailable";
