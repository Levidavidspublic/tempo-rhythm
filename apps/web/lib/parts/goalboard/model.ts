import { validId } from "../../insforge/flow/contract";
import { validDay } from "../../insforge/flow/dates";
import {
  type Day,
  type Item,
  MAX_COUNT,
  MAX_ITEMS,
  MAX_MEANS,
  MAX_PARTS,
  MAX_STEPS,
  MAX_TITLE,
  MAX_YES,
  type Progress,
} from "./types";

/** An item as the database takes it. `medicine` is ours, never read from a request. */
export type ItemRow = {
  title: string;
  kind: "tick" | "count" | "steps";
  medicine: boolean;
  done: number | null;
  total: number | null;
  steps: { title: string; done: boolean }[] | null;
  task: string | null;
};
export type PartRow = { title: string; items: ItemRow[] };

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
/** Postgres cannot keep a zero byte or half of a letter pair. */
const storable = (value: unknown): value is string =>
  typeof value === "string" && !/\0|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(value);

/** A title without the space around it, or null when it cannot be one. Never cuts words. */
export function cleanTitle(value: unknown): string | null {
  if (!storable(value)) return null;
  const title = value.trim();
  return title && title.length <= MAX_TITLE ? title : null;
}
export const cleanMeans = (value: unknown): string | null =>
  storable(value) && value.length <= MAX_MEANS ? value : null;
export const cleanDay = (value: unknown): value is Day | null =>
  value === null || (typeof value === "string" && /^[12]\d{3}-\d\d-\d\d$/.test(value) && validDay(value));

/** Null is not known, and stays null. */
export function validCount(have: unknown, total: unknown) {
  const whole = (value: unknown, least: number) =>
    value === null || (Number.isSafeInteger(value) && Number(value) >= least && Number(value) <= MAX_COUNT);
  return whole(have, 0) && whole(total, 1) && (have === null || total === null || Number(have) <= Number(total));
}

function row(value: unknown, medicine: (title: string) => boolean): ItemRow | null {
  if (!object(value)) return null;
  const title = cleanTitle(value.title);
  const { done, count, steps, task } = value;
  const given = [count, steps, task].filter((one) => one !== undefined).length;
  if (!title || given > 1 || (done !== undefined && typeof done !== "boolean")) return null;
  const base = { title, medicine: medicine(title), steps: null, task: null };
  if (count !== undefined) {
    if (!object(count) || done !== undefined || !validCount(count.have, count.total)) return null;
    return { ...base, kind: "count", done: count.have as number | null, total: count.total as number | null };
  }
  if (steps !== undefined) {
    // A medicine is never split.
    if (!Array.isArray(steps) || !steps.length || steps.length > MAX_STEPS || done !== undefined || base.medicine) return null;
    const titles = steps.map(cleanTitle);
    if (!titles.every((one) => one !== null)) return null;
    return { ...base, kind: "steps", done: 0, total: titles.length, steps: titles.map((one) => ({ title: one, done: false })) };
  }
  if (task !== undefined && (typeof task !== "string" || !validId(task))) return null;
  return { ...base, kind: "tick", done: done ? 1 : 0, total: 1, task: task ?? null };
}

/** The parts of a proposal, checked and ready to save, or null. All or nothing. */
export function cleanParts(value: unknown, medicine: (title: string) => boolean): PartRow[] | null {
  if (!Array.isArray(value) || value.length > MAX_PARTS) return null;
  const parts: PartRow[] = [];
  let left = MAX_YES;
  for (const part of value) {
    if (!object(part) || !Array.isArray(part.items) || part.items.length > left) return null;
    const title = cleanTitle(part.title);
    if (!title) return null;
    left -= part.items.length;
    const items: ItemRow[] = [];
    for (const item of part.items) {
      const clean = row(item, medicine);
      if (!clean) return null;
      items.push(clean);
    }
    parts.push({ title, items });
  }
  return parts;
}

/** Every word of the parts, one line each. */
export const wordsOf = (parts: PartRow[]) =>
  parts.flatMap((part) => [
    part.title,
    ...part.items.flatMap((item) => [item.title, ...(item.steps ?? []).map((step) => step.title)]),
  ]);

/** How much of the bar is full, 0 to 1. Null: there is no bar, because something is not known. */
export function filled({ done, total }: Progress): number | null {
  return done === null || !total ? null : done / total;
}

export type Candidate = Item & { taskTitle?: string | null };
/** The first open item that is no medicine, by its own title and by its task's. */
export function nextStep(open: Candidate[], medicine: (title: string) => boolean): Item | null {
  for (const { taskTitle, ...item } of open)
    if (!item.medicine && !medicine(item.title) && !(taskTitle && medicine(taskTitle))) return item as Item;
  return null;
}

/** Room for this many more items in the goal. */
export const roomFor = (items: number) => Math.max(0, Math.min(MAX_YES, MAX_ITEMS - items));
