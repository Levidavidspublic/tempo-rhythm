// What stands on Today, and in which order. The Today screen draws from this, and the Coach reads it out
// (lib/ai/coach-day.ts), so the two can never name another first thing.
import type { Row } from "../insforge/flow/contract";
import type { calendar } from "../insforge/flow/dates";
import { dayLists } from "../projects/board";
import { threeThings } from "../../components/today/three";

type Task = Row<"tasks">;
/** What the order looks at. */
export type Listed = Pick<Task, "_id" | "status" | "flexibility" | "priority" | "createdAt" | "completedAt" | "doOn" | "dueAt">;

const weight = { high: 0, medium: 1, low: 2 };
export function ordered(a: Listed, b: Listed) {
  return (
    Number(b.flexibility === "fixed") - Number(a.flexibility === "fixed") ||
    weight[a.priority] - weight[b.priority] ||
    a.createdAt - b.createdAt ||
    a._id.localeCompare(b._id)
  );
}
export const open = (task: Pick<Task, "status">) => task.status === "todo" || task.status === "in_progress";

/** What was added this short ago stays in sight. */
export const ADDED = 10 * 60000;

export function todayLists<T extends Listed>({ tasks, top, day, cal, opened, focus, kept = [] }: {
  tasks: T[];
  /** The three that the person chose on their plan. */
  top: string[];
  day: string;
  cal: ReturnType<typeof calendar>;
  /** When the screen was opened. */
  opened: number;
  /** The task of a timer that runs. */
  focus?: string | null;
  /** The three that the screen already shows. */
  kept?: string[];
}) {
  const active = tasks.slice().sort(ordered).filter(open);
  const { current, earlier } = dayLists(active, day, cal);
  const finished = tasks
    .filter((r) => r.status === "done" && r.completedAt != null && cal.date(r.completedAt) === day)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const working = current.find((t) => t._id === focus) ?? current.find((t) => t.status === "in_progress");
  const three = threeThings({ open: current, done: finished, top, current: working?._id, kept });
  const others = current.filter((t) => !three.includes(t));
  // What was added a moment ago stays in sight, so it is never lost among the rest.
  const fresh = others.filter((t) => t.createdAt > opened - ADDED);
  const rest = others.filter((t) => !fresh.includes(t));
  return { active, current, earlier, finished, working, three, fresh, rest };
}
