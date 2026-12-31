import { type Backend, fail, type Row, type Step, validId } from "../../insforge/flow/contract";
import { calendar, validDay } from "../../insforge/flow/dates";
import { advance, current, instant, type Series, validRule, type CalendarItem } from "./schedule";

export type Task = {
  id: string;
  version: number;
  title: string;
  steps: Step[];
  status: "todo" | "in_progress" | "done";
  completedAt: number | null;
  dueAt: number | null;
  dueOn: string | null;
  waitingFor?: string | null;
  series: (Series & { move?: Series["move"] & { external?: true } }) | null;
};
export type Change =
  | { op: "list" }
  | { op: "order"; before: string[]; order: string[] }
  | { op: "create" | "save"; task: Task }
  | { op: "undoCreate"; id: string; version: number };
export type Store = (change: Change) => Promise<Task[]>;

export function validTask(task: Task) {
  try {
    const { series: s, steps } = task;
    return (
      typeof task.id === "string" &&
      validId(task.id) &&
      Number.isSafeInteger(task.version) &&
      typeof task.title === "string" &&
      !!task.title.trim() &&
      task.title.length <= 500 &&
      ["todo", "in_progress", "done"].includes(task.status) &&
      [task.completedAt, task.dueAt].every((v) => v === null || Number.isSafeInteger(v)) &&
      (task.dueOn === null || validDay(task.dueOn)) &&
      Array.isArray(steps) &&
      steps.length <= 100 &&
      new Set(steps.map((step) => step.id)).size === steps.length &&
      steps.every(
        (step) =>
          typeof step.id === "string" &&
          step.id.length <= 128 &&
          typeof step.completed === "boolean" &&
          typeof step.text === "string" &&
          step.text.trim() &&
          step.text.length <= 500
      ) &&
      (s === null ||
        (validRule(s.rule) &&
          validDay(s.cursor) &&
          (s.rule.kind === "after" || s.cursor >= s.rule.start) &&
          (!s.move ||
            (validDay(s.move.day) &&
              typeof s.move.time === "string" &&
              /^([01]\d|2[0-3]):[0-5]\d$/.test(s.move.time)))))
    );
  } catch {
    return false;
  }
}
// A stored row can have been edited through Tasks or Projects. Compare
// with its original slot, before rolling missed occurrences forward.
export function fromStorage(task: Task, now = Date.now()): Task {
  const s = task.series;
  if (!s) return task;
  const { dueAt, dueOn } = task;
  const { zone, time } = s.rule;
  const expected = s.move ?? { day: s.cursor, time };
  if (!s.move?.external && !dueOn && dueAt === instant(expected.day, expected.time, zone))
    return task;

  const cal = calendar(zone);
  const day = dueOn ?? (dueAt === null ? s.cursor : cal.date(dueAt));
  const clock = dueOn || dueAt === null ? time : cal.time(dueAt);
  if (s.move?.external && s.move.day === day && s.move.time === clock) return task;
  // A new backdated edit isn't a missed move. Keep the pending slot and
  // its progress. A previously recorded move can still expire normally.
  if ((dueOn || dueAt !== null) && day < cal.date(now))
    return s.move?.external
      ? { ...task, series: { ...s, move: { day: s.move.day, time: s.move.time } } }
      : task;
  return { ...task, series: { ...s, move: { day, time: clock, external: true } } };
}

export function eventFor(task: Task, now: number): CalendarItem | null {
  if (!task.series) return null;
  if (task.series.move?.external)
    return task.dueAt === null
      ? null
      : {
          id: task.id,
          title: task.title,
          startsAtMs: task.dueAt,
          zone: task.series.rule.zone,
        };
  const { day, time } = current(task.series, now);
  const zone = task.series.rule.zone;
  return { id: task.id, title: task.title, startsAtMs: instant(day, time, zone), zone };
}
export function nextTask(task: Task, now: number, done: boolean): Task {
  if (!task.series)
    return { ...task, status: done ? "done" : "todo", completedAt: done ? now : null };
  return {
    ...task,
    series: advance(task.series, now, done),
    ...(done && task.waitingFor != null ? { waitingFor: null } : {}),
    steps: task.steps.map((step) => ({ ...step, completed: false })),
    status: "todo",
    completedAt: null,
  };
}
// A tick in Today uses the same task. Advance from its recorded completion exactly once.
export function visible(task: Task, now: number): Task {
  if (!task.series) return task;
  let active = task.status === "done" ? nextTask(task, task.completedAt ?? now, true) : task;
  // A missed slot is replaced, including its partial progress. Preserve an
  // explicit move until it is consumed, even when it falls before its slot.
  const s = active.series;
  if (s?.move?.external && (active.dueAt === null || s.move.day >= calendar(s.rule.zone).date(now)))
    return active;
  if (s) {
    const occurrence = current(s, now);
    if (occurrence !== s.move && (s.move || occurrence.day !== s.cursor)) {
      active = {
        ...active,
        series: { rule: s.rule, cursor: occurrence.day },
        status: s.rule.kind === "after" ? active.status : "todo",
        steps:
          s.rule.kind === "after"
            ? active.steps
            : active.steps.map((step) => ({ ...step, completed: false })),
      };
    }
  }
  const dueAt = eventFor(active, now)?.startsAtMs ?? null;
  return { ...active, dueAt, dueOn: null };
}

// The save handler forwards the series but omits project fields. Carry
// waitingFor through that boundary only. SQL consumes it before storing
// the schedule, including on Undo. Omission keeps the existing hold.
export function repeatPayload(change: Change) {
  if (change.op !== "save" || !change.task.series || change.task.waitingFor === undefined)
    return change;
  const { waitingFor, ...task } = change.task;
  return { op: change.op, task: { ...task, series: { ...task.series, waitingFor } } };
}

export function remote(uid: string): Store {
  return async (change) => {
    const response = await fetch("/api/flow/repeat", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify({ ...repeatPayload(change), account: uid }),
    });
    if (!response.ok) throw Error(String(response.status));
    const data = await response.json();
    if (!Array.isArray(data.tasks)) throw Error("load");
    return data.tasks;
  };
}

// The Flow adapter and Projects use separate task writers. Only the live
// assembly plugs these in. A read also catches missed slots and lost replies.
export async function refreshRepeats(uid: string) {
  await remote(uid)({ op: "list" });
}

type Tick = (row: Row<"tasks">) => Promise<void>;
// Board moves have their own versioned writer for ordinary tasks.
export type RepeatTick = Tick & {
  project: (row: Row<"tasks">, ordinary: () => Promise<void>) => Promise<void>;
};
export type RepeatClient = Backend & {
  wrapTick(
    uid: string,
    tick: Tick,
    remember: (item: import("../../insforge/flow/operations").Undo) => void,
    windowMs: number
  ): RepeatTick;
};

export function withRepeats(
  client: Backend,
  refresh = refreshRepeats,
  store = remote
): RepeatClient {
  return {
    ...client,
    wrapTick(uid, tick, remember, windowMs) {
      const send = store(uid);
      const project: RepeatTick["project"] = async (row, ordinary) => {
        if (row.status === "done") return ordinary();
        const before = (await send({ op: "list" })).find((t) => t.id === row._id);
        if (!before?.series) return ordinary();
        if (before.version !== row.updatedAt) fail("stale");
        // Advance in one version-checked write. Undo uses the returned
        // version, so it cannot overwrite a later edit on another device.
        const save = async (task: Task) => {
          try {
            return await send({ op: "save", task });
          } catch (error) {
            if (error instanceof Error && error.message === "409") fail("stale");
            // A lost response may mean the write committed. Reload before
            // offering another tick, and never guess a version for Undo.
            if (error instanceof TypeError || error instanceof SyntaxError) fail("unconfirmed");
            throw error;
          }
        };
        const rows = await save(nextTask(before, Date.now(), true));
        const saved = rows.find((t) => t.id === before.id);
        if (!saved || saved.version <= before.version) fail("unconfirmed");
        remember({
          id: before.id,
          message: "Task completed",
          expiresAt: Date.now() + windowMs,
          restore: () => save({ ...before, version: saved.version }),
        });
      };
      return Object.assign((row: Row<"tasks">) => project(row, () => tick(row)), { project });
    },
    async list(uid, key) {
      if (key === "tasks") await refresh(uid);
      return client.list(uid, key);
    },
    async update(uid, key, id, patch) {
      const result = await client.update(uid, key, id, patch);
      if (key === "tasks" && "status" in patch && patch.status === "done") await refresh(uid);
      return result;
    },
  };
}
