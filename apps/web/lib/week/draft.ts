import { calendar, shift, validDay } from "../insforge/flow/dates";
import type { Draft, Source } from "./plan";

export type FormTime = { adding: boolean; title: string; day: string; from: string; to: string };
export const emptyTime: FormTime = { adding: false, title: "", day: "", from: "09:00", to: "10:00" };
export type Pause = {
  first: string;
  zone: string;
  previous?: string;
  step: number;
  draft: Draft;
  cursor: number;
  editing: boolean;
  form: FormTime;
  order: string[];
};

// Store decisions and typed fields only. Always read task and event data from the approved session.
export function readPause(body?: string): Pause | undefined {
  if (!body) return;
  try {
    const p: Pause = JSON.parse(body);
    if (!validDay(p.first) || shift(p.first, 6) <= calendar(p.zone).date() ||
        !Number.isInteger(p.step) || p.step < 0 || p.step > 4 ||
        !Number.isInteger(p.cursor) || p.cursor < 0 || !Array.isArray(p.order) ||
        !Array.isArray(p.draft.keep) || !Array.isArray(p.draft.drop) ||
        !Array.isArray(p.draft.extra) || !p.draft.extra.every(e => typeof e.title === "string" &&
          Number.isSafeInteger(e.start) && Number.isSafeInteger(e.end)) ||
        !p.draft.moves || !["light", "normal", "full"].includes(p.draft.pace) ||
        ![p.form.title, p.form.day, p.form.from, p.form.to].every(v => typeof v === "string")) return;
    return p;
  } catch {
    return;
  }
}

export function reconcile(p: Pause, data: Source) {
  const available = new Set(data.tasks.map(t => t.id));
  const keep = p.draft.keep.filter(id => available.has(id));
  const drop = p.draft.drop.filter(id => available.has(id));
  const moves = Object.fromEntries(Object.entries(p.draft.moves).filter(([id]) => keep.includes(id)));
  const seen = new Set(p.order.slice(0, p.cursor));
  const order = p.order.filter(id => available.delete(id)).concat([...available]);
  return { ...p, order, cursor: order.filter(id => seen.has(id)).length, draft: { ...p.draft, keep, drop, moves } };
}

// Postgres may reorder object keys. Compare the decisions, not their serialized key order.
export function sameChanges(a: NonNullable<Source["saved"]>["plan"], b: typeof a) {
  const changes = (plan: typeof a) => JSON.stringify([
    plan.blocks.map(t => [t.id, t.start, t.end, t.title]),
    plan.extra.map(t => [t.title, t.start, t.end]),
    plan.priorities.map(t => t.id), plan.later, plan.released,
  ]);
  return changes(a) === changes(b);
}
