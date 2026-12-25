export const parts = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", any: "Any time" };
export type Habit = {
  id: string;
  version: number;
  name: string;
  cadence: "daily" | "weekly";
  amount: number | null;
  unit: string | null;
  part: keyof typeof parts | null;
  days: number | null;
  after: string | null;
  history: Record<string, { count: number; done: boolean; seen?: string }>;
};
export type Block = { id: string; title: string };
export type Journal = {
  day: string;
  items: Habit[];
  removed: {id:string; name:string; version:number; remaining:number}[];
  keep: string | null;
  seen: string | null;
  mood: number | null;
  blocks: Block[];
};
export const isSmall = (mood: number | null) => mood === 1 || mood === 2;
/** A small day shows one habit: the one just made or touched, else the day's choice, else the first. */
export function visible(items: Habit[], mood: number | null, keep: string | null, recent: string | null = null) {
  const touched = isSmall(mood) && items.find(h => h.id === recent);
  if (touched) return [touched];
  const chosen = items.find(h => h.id === keep);
  if (chosen) return [chosen];
  return isSmall(mood) ? items.slice(0, 1) : items;
}
export function anchor(id: string, text: string, blocks: Block[]) {
  return id ? blocks.find(block => block.id === id)?.title ?? null : text.trim() || null;
}
export function needsCheck(h: Habit, day: string) {
  const entry = h.history[day];
  return !entry?.done && (entry?.count ?? 0) >= (h.amount ?? 1);
}
/** Open, or done before the goal was made larger. */
export function canGoOn(h: Habit, day: string) {
  const entry = h.history[day];
  return !entry?.done || entry.count < (h.amount ?? 1);
}
/** Saving this amount takes the day's tick: it goes down, and under the goal. Going up never does. */
export function opensAgain(h: Habit, day: string, count: number) {
  const entry = h.history[day];
  return !!entry?.done && count < entry.count && count < (h.amount ?? 1);
}
export function action(h: Habit) {
  if (h.unit === "minutes") return "Start";
  return (h.amount ?? 1) > 1 || (h.unit && h.unit !== "times") ? "+ 1" : "Did it";
}
export function goal(h: Habit) {
  return h.days ?? (h.cadence === "weekly" ? 1 : 7);
}
export function unitLabel(unit: string | null, n: number) {
  if (n === 1) {
    if (unit === "glasses") return "glass";
    if (unit === "minutes") return "minute";
    if (!unit || unit === "times") return "time";
  }
  return unit || "times";
}
export function countLabel(h: Habit, day: string) {
  const entry = h.history[day];
  if (action(h) === "Did it") return entry?.done ? "Done" : goal(h) === 7 ? "Daily" : `${goal(h)} ${goal(h) === 1 ? "day" : "days"} a week`;
  if (entry?.done && canGoOn(h, day))
    return `Done · ${entry.count} ${unitLabel(h.unit, entry.count)} · The goal is now ${h.amount}`;
  return `${entry?.count ?? 0} of ${h.amount ?? 1} ${unitLabel(h.unit,h.amount ?? 1)}${entry?.done ? " · Done" : ""}`;
}
