import { z } from "zod";
import { validDay } from "../../insforge/flow/dates";

const words = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => !!s.trim() && !s.includes("\0"));
const id = z.string().uuid();
const station = z.strictObject({
  title: words(240),
  step: words(500),
  done: z.boolean(),
  day: z
    .string()
    .refine(
      (day) => !day || (/^\d{4}-\d\d-\d\d$/.test(day) && !day.startsWith("0000") && validDay(day))
    ),
});
export const path = z.strictObject({
  start: words(500),
  goal: words(240),
  stations: z.array(station).min(1).max(20),
  /** Kept as it is: what "Start something new" keeps beside its path. */
  hobby: z.unknown().optional(),
});
export type Path = z.infer<typeof path>;
export type Station = z.infer<typeof station>;
const save = { op: z.literal("save"), uid: id, id };
export const requestData = z.union([
  z.strictObject({ op: z.literal("mine") }),
  z.strictObject({ op: z.literal("pages"), uid: id }),
  z.strictObject({ op: z.literal("page"), uid: id, id }),
  z.strictObject({ ...save, kind: z.literal("path"), revision: id.optional(), content: path }),
  z.strictObject({
    ...save,
    kind: z.literal("wish"),
    content: z.strictObject({ words: words(1000) }),
  }),
  z.strictObject({ op: z.literal("remove"), uid: id, id, revision: id }),
]);
export type Command = z.infer<typeof requestData>;
export type Entry = { id: string; revision: string } & (
  | { kind: "path"; content: Path }
  | { kind: "wish"; content: { words: string }; state: FeedbackState }
);
export type PageRef = { id: string; title: string };
export type Snapshot = { uid: string; items: Entry[] };

// State vocabulary shared with crew-k/feedback. Wishes carry no diagnostics.
export type FeedbackState = "new" | "looking" | "repaired";
export const wishLabel: Record<FeedbackState, string> = {
  new: "Received",
  looking: "Being considered",
  repaired: "Available",
};
export type Sources = {
  coach: (goal: string, start: string) => Station[];
  mindMap: (text: string) => { topic: string; branches: string[] };
};
export function blank(title = "", step = ""): Station {
  return { title, step, day: "", done: false };
}
export const examples: Sources = {
  coach: (goal, start) => [
    blank("Take stock", "Name one thing I already have for this goal."),
    blank("Try a small part", "Spend five minutes on the easiest part."),
    blank(
      goal,
      start.length <= 400
        ? "Compare what changed with where I started: " + start
        : "Compare what changed with where I started."
    ),
  ],
  mindMap(text) {
    const [topic, ...branches] = text.split(/\r?\n/).filter((s) => s.trim());
    return { topic: topic ?? "", branches };
  },
};
export function fromPage(title: string, body: string): Path {
  const { topic, branches } = examples.mindMap(body);
  const lines = [topic, ...branches].filter(Boolean);
  return {
    start: "",
    goal: title,
    stations: lines.length ? lines.map((step, i) => blank("Station " + (i + 1), step)) : [blank()],
  };
}
export function phrases(p: Path) {
  return [p.start, p.goal, ...p.stations.flatMap((s) => [s.title, s.step])];
}
export function move<T>(rows: T[], index: number, delta: 1 | -1) {
  const to = index + delta;
  if (index < 0 || index >= rows.length || to < 0 || to >= rows.length) return rows;
  const copy = rows.slice();
  [copy[to], copy[index]] = [copy[index], copy[to]];
  return copy;
}
export function agenda(rows: Station[]) {
  return rows
    .map((s, i) => ({ ...s, i }))
    .sort((a, b) => (a.day || "z").localeCompare(b.day || "z"));
}
