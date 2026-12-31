import { z } from "zod";
import { conversationRoute, emergencyAnswer } from "../../ai/crisis";
import {
  emergencyDose,
  isMedicineTask,
  isStrong,
  isTaking,
  medicineFree,
  saysMedicine,
  tookTooMuch,
  withoutMedicine,
  withoutMedicineIn,
} from "../../ai/dose";
import { withoutRows } from "../../ai/dose-rows";
import { medicineSentences } from "../../ai/dose-sentences";
import { BOX } from "../../ai/dose-words";
import { stuckRoute, stuckTask } from "../../ai/stuck-dose";
import { normalizeText } from "../../ai/text-normalization";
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
const task = z.looseObject({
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
const details = z.array(z.looseObject({ id: z.string() })).optional();
const plan = z.object({
  projects: details,
  lists: details,
  repeats: details,
  later: details,
  plan: z.object({
    date: z.iso.date(),
    topTaskIds: z.array(z.uuid()).nullable(),
    mode: z.string(),
  }),
  tasks: z.array(z.looseObject({ id: z.uuid() })),
  blocks: z.array(
    z.looseObject({
      taskId: z.uuid().nullable(),
      startsAtMs: z.number(),
      status: z.string(),
      title: z.string(),
      firstStep: z.string().nullish(),
    })
  ),
});

// Keep every reading local. Only the projected items below can enter a prompt.
function clearReading(text: string) {
  return (
    text.toLowerCase().search(BOX) === -1 &&
    !isTaking(text) &&
    !isStrong(text) &&
    !saysMedicine(text) &&
    !isMedicineTask(text) &&
    !tookTooMuch(text) &&
    !emergencyDose(text) &&
    !conversationRoute(text, []).own &&
    !stuckRoute(text, null).own &&
    !medicineSentences(text).length &&
    withoutMedicine(text) === text &&
    withoutRows(text) === text.trim() &&
    withoutMedicineIn([{ role: "user", content: text }])[0]?.content === text
  );
}

export function clearWords(text: string) {
  try {
    const normalized = normalizeText(text)
      .toLowerCase()
      .replace(/[\p{M}\p{Cf}]/gu, "");
    const letters = normalized.replace(/[^\p{L}\p{N}]+/gu, "");
    const joined = normalized.replace(/(?<!\p{L})(?:\p{L}[^\p{L}\p{N}]+)+\p{L}(?!\p{L})/gu, (run) =>
      run.replace(/[^\p{L}\p{N}]+/gu, "")
    );
    return [...new Set([text, joined, letters])].every(clearReading);
  } catch {
    return false;
  }
}

// A missing row is different from a row explicitly reporting no links.
const label = z.string().refine((s) => s.trim().length > 0);
const relation = z
  .object({
    id: z.uuid(),
    parentTaskId: z.uuid().nullable(),
    parentTitle: label.nullable(),
    repeatCfgId: z.uuid().nullable(),
    // An empty series is valid for its first task. A missing reading is not.
    repeatTitles: z.array(label).nullable(),
    sharedWithId: z.uuid().nullish(),
    related: z.array(
      z.union([
        z.strictObject({ title: label, titleOnly: z.literal(true) }),
        z.object({
          title: label,
          description: z.string().nullable(),
          checklist: z.unknown(),
          projectName: label.nullable(),
          projectTitle: label.nullable(),
          listName: label.nullable(),
        }),
      ])
    ),
    projectId: label.nullable(),
    projectName: label.nullable(),
    projectTitle: label.nullable(),
    listName: label.nullable(),
  })
  .refine(
    (r) =>
      (!r.parentTaskId || r.parentTitle) &&
      (!r.repeatCfgId || r.repeatTitles) &&
      (!r.projectId || r.projectTitle)
  );

type Detail = Record<string, unknown>;
function exclusions(rows: Detail[], data: z.infer<typeof plan>, held: Set<string>) {
  const links = new Map<string, Set<string>>();
  const readings = new Map<string, boolean>();
  function link(a: string, b: unknown) {
    if (typeof b !== "string") return;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      if (!links.has(from)) links.set(from, new Set());
      links.get(from)?.add(to);
    }
  }
  function clear(value: unknown): boolean {
    if (typeof value === "string") {
      if (!readings.has(value)) readings.set(value, clearWords(value));
      return readings.get(value) === true;
    }
    if (!value || typeof value !== "object") return true;
    return Object.entries(value).every(([key, part]) => {
      if (key === "id" || key.endsWith("Id") || key.endsWith("Ids") || key.endsWith("_id"))
        return true;
      if (
        (key === "description" || key === "note") &&
        typeof part === "string" &&
        !stuckTask({ title: "", description: part })
      )
        return false;
      return clear(part);
    });
  }
  function inspect(id: string, row: Detail) {
    try {
      if (
        !clear(row) ||
        !medicineFree([row]).length ||
        (typeof row.title === "string" &&
          stuckRoute("", {
            title: row.title,
            description: typeof row.description === "string" ? row.description : null,
            checklist: row.checklist,
          }).own)
      )
        held.add(id);
    } catch {
      held.add(id);
    }
  }
  const projects = new Map(data.projects?.map((r) => [r.id, r]));
  const lists = new Map(data.lists?.map((r) => [r.id, r]));
  const repeats = new Map(data.repeats?.map((r) => [r.id, r]));
  for (const row of rows) {
    const id = String(row.id);
    inspect(id, row);
    for (const detail of [
      projects.get(String(row.projectId)),
      lists.get(String(row.listId)),
      repeats.get(String(row.repeatCfgId ?? row.repeatId)),
    ]) {
      if (detail) inspect(id, detail);
    }
    for (const other of [
      row.parentTaskId,
      row.parentId,
      row.parent_task_id,
      row.repeatOf,
      row.repeatOfId,
      row.repeatTaskId,
      row.repeatCfgId,
      row.repeat_cfg_id,
      row.repeatId,
      row.seriesId,
      row.parent,
      row.parentTask,
      row.repeats,
      row.repeat,
      row.repeatCfg,
      row.parts,
      row.partTaskIds,
      row.partIds,
      row.children,
      row.childTaskIds,
    ]) {
      for (const part of Array.isArray(other) ? other : [other])
        link(id, part && typeof part === "object" ? part.id : part);
    }
  }
  for (const block of data.blocks)
    if (typeof block.taskId === "string") inspect(block.taskId, block);
  // Set iteration visits newly reached parents, siblings and repeats, even in cycles.
  for (const id of held) for (const next of links.get(id) ?? []) held.add(next);
  return held;
}

export function today(
  raw: unknown,
  all: unknown,
  day: string,
  zone: string,
  now = Date.now(),
  relations?: unknown[]
) {
  const cal = calendar(zone);
  const data = plan.parse(raw);
  if (data.plan.date !== day || cal.date(now) !== day) throw Error();
  const rows = z.array(task).parse(all);
  const allRows = [...rows, ...data.tasks, ...(data.later ?? [])];
  const missing = new Set<string>();
  if (relations) {
    for (const row of rows) missing.add(row.id);
    const histories = new Map<string, string>();
    const references: z.infer<typeof relation>[] = [];
    // Resolve conflicting copies before accepting any history or shared reference.
    const unique = new Map<string, unknown>();
    for (const raw of relations) {
      if (
        !raw ||
        typeof raw !== "object" ||
        !("id" in raw) ||
        typeof raw.id !== "string" ||
        !missing.has(raw.id)
      )
        continue;
      const previous = unique.get(raw.id);
      if (previous === undefined) unique.set(raw.id, raw);
      else if (previous !== null && JSON.stringify(previous) !== JSON.stringify(raw))
        unique.set(raw.id, null);
    }
    for (const raw of unique.values()) {
      const link = relation.safeParse(raw);
      if (!link.success || !missing.delete(link.data.id)) continue;
      const row = link.data;
      allRows.push(row);
      if (row.sharedWithId) references.push(row);
      else if (row.repeatCfgId && row.related.length) histories.set(row.id, row.repeatCfgId);
    }
    // The existing repeat edges carry the result to every member of a series.
    // A missing or unrelated history must never look like a first repeat.
    for (const row of references) {
      if (!row.repeatCfgId || histories.get(row.sharedWithId ?? "") !== row.repeatCfgId)
        missing.add(row.id);
    }
  }
  const blocked = exclusions(allRows, data, missing);
  const omitted = allRows.filter((t) => blocked.has(t.id));
  // Match quoted titles as words, so a short title cannot erase part of an unrelated word.
  const phrase = (s: string) =>
    ` ${s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()} `;
  const titles = new Set(
    omitted.flatMap((t) => (typeof t.title === "string" ? [phrase(t.title)] : []))
  );
  titles.delete("  ");
  const tasks = rows
    .filter((t) => !blocked.has(t.id))
    .map((t) => ({
      ...t,
      _id: t.id,
      dueAt: t.dueOn ? cal.startOfDay(t.dueOn) : t.dueAt,
    })) satisfies Listed[];
  const lists = todayLists({
    tasks,
    top: data.plan.topTaskIds?.filter((id) => !blocked.has(id)) ?? [],
    day,
    cal,
    opened: now,
  });
  const ordered = [...lists.three, ...lists.fresh, ...lists.rest].filter(
    (t) => t.status !== "done"
  );
  const first = data.tasks.find((t) => !blocked.has(t.id));
  const visible = data.plan.mode === "small" ? ordered.filter((t) => t.id === first?.id) : ordered;
  const items: Item[] = [...visible, ...lists.finished].map((t) => {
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
    line: lists.finished.length ? finished : empty,
    mentionsHeld(text: string) {
      const lower = text.toLowerCase();
      const words = phrase(text);
      return (
        omitted.some((t) => lower.includes(t.id)) ||
        [...titles].some((title) => words.includes(title))
      );
    },
  };
}
export function firstStep(open: Item[], id?: string) {
  const match = open.find((t) => t.id === id);
  const task = match ?? open[0];
  return task && { id: task.id, title: task.title, fallback: !match };
}
