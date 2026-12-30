import { z } from "zod";
import { conversationRoute, emergencyAnswer } from "../../ai/crisis";
import { medicineFree, saysMedicine } from "../../ai/dose";
import { calendar } from "../../insforge/flow/dates";
import { type Listed, todayLists } from "../../today/order";

export type Character = Readonly<{ name: string; character: string; tone: string; sample: string }>;
export type Deck = readonly Character[];
export function seats(day: string, size: number, pick?: number[]) {
  const first = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000) % size;
  const indices = pick ?? [first, (first + 1) % size, (first + 2) % size];
  if (
    size < 3 ||
    size > 12 ||
    indices.length !== 3 ||
    new Set(indices).size !== 3 ||
    indices.some((i) => !Number.isInteger(i) || i < 0 || i >= size)
  )
    throw Error();
  return indices;
}
export const unread = "I couldn’t read today’s plan. We can try again.";
export const empty = "Nothing on today’s list yet.";
export const finished = "Today’s list is finished.";
export type Item = { id: string; title: string; done: boolean; time?: string };
export function emergency(text: string) {
  const fixed = conversationRoute(text, []).own;
  return emergencyAnswer(fixed) ? fixed : undefined;
}
export type Result = {
  help?: string;
  earlier?: boolean;
  names?: string[];
  picks?: number[];
  line?: string;
  started?: boolean;
  revision?: number;
  talk?: import("../tabletalk/talk").Talk;
  step?: { id: string; title: string; fallback: boolean };
};
const task = z.object({
  id: z.uuid(),
  title: z.string().min(1),
  status: z.enum(["todo", "in_progress", "done"]),
  priority: z.enum(["high", "medium", "low"]),
  flexibility: z.enum(["fixed", "elastic"]).nullish(),
  createdAt: z.number(),
  completedAt: z.number().nullable(),
  doOn: z.iso.date().nullable(),
  dueAt: z.number().nullable(),
  dueOn: z.iso.date().nullish(),
  description: z.string().nullish(),
  checklist: z.unknown(),
});
const plan = z.object({
  plan: z.object({
    date: z.iso.date(),
    topTaskIds: z.array(z.uuid()).nullable(),
    mode: z.string(),
  }),
  tasks: z.array(z.object({ id: z.uuid() })),
  blocks: z.array(
    z.object({
      taskId: z.uuid().nullable(),
      startsAtMs: z.number(),
      status: z.string(),
      title: z.string(),
      firstStep: z.string().nullish(),
    })
  ),
});

export function today(raw: unknown, all: unknown, day: string, zone: string, now = Date.now()) {
  const cal = calendar(zone);
  const data = plan.parse(raw);
  if (data.plan.date !== day || cal.date(now) !== day) throw Error();
  const rows = z.array(task).parse(all);
  const tasks = rows.map((t) => ({
    ...t,
    _id: t.id,
    dueAt: t.dueOn ? cal.startOfDay(t.dueOn) : t.dueAt,
  })) satisfies Listed[];
  const lists = todayLists({ tasks, top: data.plan.topTaskIds ?? [], day, cal, opened: now });
  const ordered = [...lists.three, ...lists.fresh, ...lists.rest].filter(
    (t) => t.status !== "done"
  );
  const blocked = new Set(
    data.blocks.filter((b) => !medicineFree([b]).length).map((b) => b.taskId)
  );
  const visible =
    data.plan.mode === "small" ? ordered.filter((t) => t.id === data.tasks[0]?.id) : ordered;
  const items: Item[] = medicineFree([...visible, ...lists.finished])
    .filter(
      (t) => !blocked.has(t.id) && !saysMedicine(t.title) && !conversationRoute(t.title, []).own
    )
    .map((t) => {
      const block = data.blocks.find(
        (b) => b.taskId === t.id && b.status !== "skipped" && cal.date(b.startsAtMs) === day
      );
      const ms = block?.startsAtMs ?? (!t.dueOn ? t.dueAt : null);
      return {
        id: t.id,
        title: t.title,
        done: t.status === "done",
        time: ms != null && cal.date(ms) === day ? cal.time(ms) : undefined,
      };
    });
  return {
    items,
    open: items.filter((t) => !t.done),
    line: ordered.length
      ? "Nothing to discuss right now."
      : lists.finished.length
        ? finished
        : empty,
  };
}
export function firstStep(open: Item[], id?: string) {
  const match = open.find((t) => t.id === id);
  const task = match ?? open[0];
  return task && { id: task.id, title: task.title, fallback: !match };
}
