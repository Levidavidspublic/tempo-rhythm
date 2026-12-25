import type { Row } from "@/lib/insforge/flow/contract";
import { shift, week, type calendar } from "@/lib/insforge/flow/dates";

type Task = Row<"tasks">;
type Cal = ReturnType<typeof calendar>;

export const VIEWS = ["next", "list", "board", "dates"] as const;
export type ViewName = (typeof VIEWS)[number];
export const COLUMNS = {
  todo: "To do",
  doing: "Doing now",
  waiting: "Waiting for",
  done: "Done",
} as const;
export type Column = keyof typeof COLUMNS;

export type Extra = { doOn?: string | null; waitingFor?: string | null };
export type Extras = Record<string, Extra>;

const KEY = "tempo.projects.view.";
const open = (task: Task) => task.status === "todo" || task.status === "in_progress";

export function nextStep(tasks: Task[], extras: Extras) {
  const ready = tasks.filter((task) => open(task) && !extras[task._id]?.waitingFor);
  return ready.find((task) => task.status === "in_progress") ?? ready[0];
}

export function boardColumn(task: Task, extra: Extra = {}): Column | "cancelled" {
  if (task.status === "cancelled") return "cancelled";
  if (task.status === "done") return "done";
  if (extra.waitingFor) return "waiting";
  if (task.status === "in_progress") return "doing";
  return "todo";
}

export function progressWords(done: number, all: number) {
  return `${done} of ${all} steps`;
}

export function planPatch(kind: "do" | "due", day: string) {
  return kind === "do" ? { doOn: day } : { dueAt: day };
}

export function leftover(
  task: { status: string; doOn?: string | null; dueAt?: number | null },
  today: string,
  cal: Cal
) {
  if (task.status === "done" || task.status === "cancelled") return false;
  if (task.dueAt != null && cal.date(task.dueAt) < today) return false;
  return !!(task.doOn && task.doOn < today);
}

export function dateWords({
  doOn,
  dueAt,
  today,
  cal,
  open: unfinished = true,
}: {
  doOn?: string | null;
  dueAt?: number | null;
  today: string;
  cal: Cal;
  open?: boolean;
}) {
  const weekday = (date: string) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date(date));
  const said: string[] = [];
  if (doOn) {
    const name = weekday(doOn);
    if (unfinished && doOn < today) said.push(`was planned for ${name}`, "left over");
    else said.push(`planned for ${name}`);
  }
  if (dueAt != null) {
    const on = cal.date(dueAt);
    const name = weekday(on);
    if (unfinished && on < today) said.push(`the date was ${name}`);
    else said.push(`must be done by ${name}`);
  }
  if (unfinished && leftover({ status: "todo", doOn, dueAt }, today, cal) && !said.includes("left over"))
    said.push("left over");
  return said.join(". ");
}

export function weekGroups(
  rows: { id: string; doOn: string | null; dueAt: number | null }[],
  today: string,
  start = 1,
  cal?: Cal
) {
  const stamp = (row: (typeof rows)[number]) =>
    row.doOn ?? (row.dueAt != null && cal ? cal.date(row.dueAt) : row.dueAt != null ? new Date(row.dueAt).toISOString().slice(0, 10) : null);
  const dated = rows.filter((row) => stamp(row));
  const weeks = [...new Set(dated.map((row) => week(stamp(row)!, start)))].sort();
  const groups = weeks.map((key) => ({
    week: key,
    ids: dated.filter((row) => week(stamp(row)!, start) === key).map((row) => row.id),
  }));
  const loose = rows.filter((row) => !stamp(row)).map((row) => row.id);
  return loose.length ? [...groups, { week: "none", ids: loose }] : groups;
}

/** Column keys move a card only when the card itself has the focus. */
export function cardHasFocus(target: unknown, card: unknown) {
  return target === card;
}

export function samePointer(started: number | null, now: number | null) {
  return started != null && now != null && started === now;
}

export function dragEnded(event: { type: string; overColumn?: boolean }) {
  if (event.type === "pointercancel" || event.type === "scroll") return true;
  if (event.type === "pointerup") return !event.overColumn;
  return false;
}

export function readView(id: string, store: Pick<Storage, "getItem"> | null = typeof localStorage === "undefined" ? null : localStorage): ViewName {
  const value = store?.getItem(KEY + id);
  return VIEWS.includes(value as ViewName) ? (value as ViewName) : "next";
}

export function rememberView(
  id: string,
  view: ViewName,
  store: Pick<Storage, "setItem" | "getItem"> | null = typeof localStorage === "undefined" ? null : localStorage
) {
  if (!VIEWS.includes(view) || !store) return;
  store.setItem(KEY + id, view);
}

export function weekLabel(monday: string, today: string) {
  if (monday === "none") return "No day yet";
  if (monday === week(today)) return "This week";
  if (monday === week(shift(today, -7))) return "Last week";
  if (monday === week(shift(today, 7))) return "Next week";
  return `Week of ${monday}`;
}
