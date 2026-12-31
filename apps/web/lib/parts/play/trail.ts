import type { Row } from "../../insforge/flow/contract";
import { open, ordered } from "../../today/order";
import { crisis } from "../../ai/crisis";
import { isMedicineTask } from "../../ai/dose";
import type { Book, Stamp } from "./book";

// The only inputs from Tasks, Tracking and Habits. Never copy their words into the book.
export interface Life {
  tasks: Row<"tasks">[];
  habits: Row<"habits">[];
  checks: Row<"habit_check_ins">[];
  focus: Row<"focus_blocks">[];
  date: (ms: number) => string;
  day: string;
}
export const example: Life = {
  day: "2026-12-29",
  date: (ms) => new Date(ms).toISOString().slice(0, 10),
  habits: [],
  checks: [],
  focus: [],
  tasks: [
    {
      _id: "example",
      title: "Water the basil",
      createdAt: 1,
      updatedAt: 1,
      priority: "medium",
      status: "todo",
    },
  ],
};

const privateTopic =
  /[₪$€£]|\b(mood|feel\w*|happy|sad|anxi\w*|depress\w*|sleep\w*|nap|bedtime|weigh\w*|kg|lbs?|diet|food|eat\w*|meals?|breakfast|lunch|dinner|calories?|snack\w*|med\w*|pills?|doses?|tablets?|prescription\w*|vitamins?|money|cash|financ\w*|pay\w*|bills?|bank\w*|buy\w*|budget\w*|debt\w*|rent|crisis|emergency|therapy)\b|מצב רוח|מרגיש|חרדה|עצוב|שינה|לישון|משקל|אוכל|לאכול|ארוח|תרופ|כדור|כסף|לשלם|משבר/iu;
export function eligible(text: string) {
  return !privateTopic.test(text) && !isMedicineTask(text) && !crisis(text);
}
export const active = (b: Book) => b.stamps.filter((s) => !s.hidden);
export const elapsed = (day: string, start = day) =>
  (Date.parse(day) - Date.parse(start)) / 86400000;
export function trail(b: Book, day: string) {
  const all = active(b);
  const today = all.filter((s) => s.day === day);
  const stop = today.length >= b.settings.stop || b.rest === day;
  const away = !b.settings.on || b.quiet === day;
  const position = Math.min(30, Math.max(0, all.length - b.start));
  return { all, today, stop, away, position, review: !b.asked && elapsed(day, b.started) >= 21 };
}

export function award(b: Book, fact: Stamp): Book {
  const { away, stop } = trail(b, fact.day);
  if (
    away ||
    (stop && !(fact.kind === "rest" && b.rest === fact.day)) ||
    !b.settings.count.includes(fact.kind) ||
    b.stamps.some((s) => s.id === fact.id)
  )
    return b;
  if (active(b).filter((s) => s.day === fact.day).length >= b.settings.stop) return b;
  return { ...b, stamps: [...b.stamps, fact] };
}

const safeTask = (task: Row<"tasks">) =>
  eligible(
    [
      task.title,
      task.description,
      task.projectName,
      ...(task.checklist?.map((s) => s.text) ?? []),
    ].join("\n")
  );
export const quests = (life: Life) =>
  life.tasks.filter((t) => open(t) && safeTask(t)).sort(ordered);

// A repeat read, a longer focus block or an untick followed by a tick cannot earn another stamp.
export function reconcile(book: Book, life: Life) {
  const { day, date, tasks, checks, habits, focus } = life;
  if (trail(book, day).away) return book;
  const live = new Map<string, boolean>();
  const fresh: Stamp[] = [];
  const known = new Set(book.stamps.map((s) => s.id));
  // Topic filters govern new awards. Editing a title cannot undo a saved fact.
  function fact(id: string, kind: Stamp["kind"], present: boolean, ms: number, safe: boolean) {
    live.set(id, present);
    if (
      safe &&
      present &&
      !known.has(id) &&
      ms >= (book.since ?? Date.parse(day)) &&
      date(ms) <= day
    )
      fresh.push({ id, kind, day: date(ms) });
  }
  for (const task of tasks) {
    const safe = safeTask(task);
    fact(
      "done:" + task._id,
      "done",
      task.status === "done",
      task.completedAt ?? task.updatedAt,
      safe
    );
    if (task.status === "in_progress") fact("step:" + task._id, "step", true, task.updatedAt, safe);
  }
  for (const c of checks) {
    const habit = habits.find((h) => h._id === c.habitId);
    if (!habit) continue;
    fact(
      "habit:" + c.habitId + ":" + c.localDate,
      "habit",
      true,
      c.checkedAt,
      eligible(habit.name + " " + (c.note ?? ""))
    );
  }
  for (const f of focus) {
    const t = tasks.find((t) => t._id === f.taskId);
    fact(
      "focus:" + f._id,
      "focus",
      true,
      f.startedAtMs,
      f.durationMs >= 60000 && eligible(f.label ?? "") && (!f.taskId || (!!t && safeTask(t)))
    );
  }
  let changed = false;
  const stamps = book.stamps.map((s) => {
    // A missing check means untick only while its parent habit still exists.
    const unticked =
      s.kind === "habit" && habits.some((h) => s.id.startsWith("habit:" + h._id + ":"));
    const present = live.get(s.id) ?? (!unticked && !s.hidden);
    if (present === !s.hidden) return s;
    changed = true;
    if (!present) return { ...s, hidden: true };
    const { hidden: _hidden, ...restored } = s;
    return restored;
  });
  let b = changed ? { ...book, stamps } : book;
  if (b.rest && b.rest <= day) b = award(b, { kind: "rest", id: "rest:" + b.rest, day: b.rest });
  for (const s of fresh.sort((a, b) => a.day.localeCompare(b.day))) b = award(b, s);
  return b;
}
