import { calendar, minutes, shift, week } from "../insforge/flow/dates";
import { fail, type Row } from "../insforge/flow/contract";

export const views = ["Day", "3 days", "Week", "Month", "List"] as const;
export type Mode = (typeof views)[number];
export type Clock = ReturnType<typeof calendar>;
export type Item = {
  id: string;
  title: string;
  version: number;
  startsAtMs?: number | null;
  endsAtMs?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  localDate?: string;
  taskId?: string | null;
  bufferMinutes?: number;
  status?: string;
};
export type Range = { blocks: Item[]; events: Item[] };
export type Span = { start: number; end: number };
export const minute = 60000;

export function datesFor(day: string, mode: Mode, first = 1) {
  const month = day.slice(0, 7) + "-01";
  const from = mode === "Month" ? week(month, first) : mode === "Week" ? week(day, first) : day;
  const length = { Day: 1, "3 days": 3, Week: 7, Month: 42, List: 7 }[mode];
  return Array.from({ length }, (_, i) => shift(from, i));
}
export function bounds(cal: Clock, day: string) {
  const start = cal.startOfDay(day),
    end = cal.startOfDay(shift(day, 1));
  return { start, end, minutes: (end - start) / minute };
}
/** The minute of the day at which the hours open: at the first thing, and today at the hour before the present one when
    that comes first. A day without anything opens at eight. */
export function opening(cal: Clock, dates: string[], entries: Map<string, Item[]>, today: string, now: number) {
  const at = dates.flatMap((date) => {
    const { start } = bounds(cal, date);
    const things = (entries.get(date) ?? []).map((item) => ((item.startsAtMs ?? 0) - start) / minute).filter((from) => from >= 0);
    return date === today ? [...things, Math.max(0, Math.floor((now - start) / minute / 60) * 60 - 60)] : things;
  });
  return at.length ? Math.min(...at) : 8 * 60;
}
export function itemsOn(cal: Clock, day: string, items: Item[]) {
  const { start, end } = bounds(cal, day);
  return items
    .filter((i) =>
      i.startDate
        ? i.startDate <= day && !!i.endDate && day < i.endDate
        : i.startsAtMs != null && i.startsAtMs < end && (i.endsAtMs ?? i.startsAtMs + 1) > start
    )
    .sort((a, b) => (a.startsAtMs ?? 0) - (b.startsAtMs ?? 0));
}
export function duration(i: Item) {
  return i.endsAtMs != null && i.startsAtMs != null ? (i.endsAtMs - i.startsAtMs) / minute : 30;
}
export function moveInput(item: Item, startsAtMs: number, length: number) {
  if (
    !Number.isFinite(startsAtMs) ||
    !Number.isFinite(length) ||
    length <= 0 ||
    (item.localDate && (length < 5 || length > 720 || !Number.isInteger(length)))
  )
    return fail("validation");
  return {
    id: item.id,
    kind: item.localDate ? "block" : "event",
    version: item.version,
    startsAtMs,
    endsAtMs: startsAtMs + length * minute,
  };
}
export function unplanned<T extends { _id: string; status: string }>(
  tasks: T[],
  blocks: Pick<Item, "status" | "taskId">[]
) {
  const taken = new Set(blocks.filter((i) => i.status !== "skipped").map((i) => i.taskId));
  return tasks.filter((t) => ["todo", "in_progress"].includes(t.status) && !taken.has(t._id));
}
export function gaps(cal: Clock, day: string, items: Item[]) {
  const { start, end } = bounds(cal, day);
  let cursor = start;
  const free: Span[] = [];
  for (const item of itemsOn(cal, day, items)) {
    if (item.status === "skipped") continue;
    if (item.startsAtMs == null) return [];
    if (item.startsAtMs > cursor) free.push({ start: cursor, end: item.startsAtMs });
    cursor = Math.max(
      cursor,
      item.startsAtMs + (duration(item) + (item.bufferMinutes ?? 0)) * minute
    );
  }
  if (cursor < end) free.push({ start: cursor, end });
  return free;
}
// block_from_task accepts a wall minute only. Never propose the first occurrence
// of a repeated minute when SQL would save the second one.
export function placement(cal: Clock, day: string, free: Span[], length: number, after: number) {
  const extra = bounds(cal, day).minutes - 1440;
  for (const gap of free) {
    let at = Math.ceil(Math.max(after, gap.start) / minute) * minute;
    while (at + length * minute <= gap.end) {
      // Some zones change by half an hour. Derive the repeated interval from
      // the length of this local day rather than assuming a one-hour change.
      if (cal.date(at) === day && (extra <= 0 || cal.time(at + extra * minute) !== cal.time(at)))
        return at;
      at += minute;
    }
  }
}

// A plan's wall time only describes an instant when the date sent to SQL
// also selects that plan. Try the displayed date first, then its local date.
export function planTime(
  cal: Clock,
  at: number,
  plans: Pick<Row<"day_plans">, "localDate" | "timezone">[]
) {
  const local = (day: string) =>
    calendar(plans.find((p) => p.localDate === day)?.timezone ?? cal.timeZone);
  const day = cal.date(at);
  const first = local(day);
  const date = first.date(at);
  const zone = date === day ? first : local(date);
  if (zone.date(at) !== date) return { conflict: first.timeZone };
  // SQL resolves a repeated wall minute to its later occurrence in the plan zone.
  const extra = bounds(zone, date).minutes - 1440;
  if (extra > 0 && zone.time(at + extra * minute) === zone.time(at))
    return { conflict: zone.timeZone };
  return { date, zone, startMinute: minutes(zone.time(at)) };
}
