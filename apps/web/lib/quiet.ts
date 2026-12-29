import { calendar, shift, validDay } from "./insforge/flow/dates";
export const channels = [
  "Reminders",
  "Morning message",
  "Habits",
  "Suggestions",
] as const;
export type Channel = (typeof channels)[number];
export type Rule = {
  name: string;
  zone: string;
  start: string;
  end: string;
  weekly: boolean;
  quiet: Channel[];
  stop: string;
};
export type Settings = { rules: Rule[]; edge: string; version: number };
export const initial: Settings = { rules: [], edge: "00:00", version: 0 };
type Span = { start: number; end: number; names: string[] };
const hour = /^([01]\d|2[0-3]):[0-5]\d$/;
const dayMs = 86400000;
function validStamp(value: string) {
  return (
    typeof value === "string" &&
    value.length === 16 &&
    value[10] === "T" &&
    validDay(value.slice(0, 10)) &&
    hour.test(value.slice(11))
  );
}
export function validSettings(s: Settings) {
  try {
    return (
      typeof s.edge === "string" &&
      hour.test(s.edge) &&
      Number.isSafeInteger(s.version) &&
      s.version >= 0 &&
      Array.isArray(s.rules) &&
      s.rules.length <= 366 &&
      s.rules.every((r) => {
        if (
          typeof r.name !== "string" ||
          !r.name.trim() ||
          r.name.length > 120 ||
          !validStamp(r.start) ||
          !validStamp(r.end) ||
          r.start >= r.end ||
          typeof r.weekly !== "boolean" ||
          typeof r.zone !== "string" ||
          !r.zone ||
          typeof r.stop !== "string" ||
          (r.stop !== "" &&
            (!hour.test(r.stop) || r.stop >= r.start.slice(11))) ||
          !Array.isArray(r.quiet) ||
          !r.quiet.length ||
          !r.quiet.every((c) => channels.includes(c))
        )
          return false;
        const cal = calendar(r.zone);
        return (
          cal.at(r.start.slice(0, 10), r.start.slice(11)) <
            cal.at(r.end.slice(0, 10), r.end.slice(11)) &&
          (!r.weekly ||
            Date.parse(r.end + "Z") - Date.parse(r.start + "Z") < 7 * dayMs)
        );
      })
    );
  } catch {
    return false;
  }
}
// Recurrences use calendar dates in the saved zone. A skipped clock minute moves
// to the first real minute after the jump, without shifting the following week.
function moment(cal: ReturnType<typeof calendar>, day: string, time: string) {
  try {
    return cal.at(day, time);
  } catch {
    let lo = cal.startOfDay(day),
      hi = cal.startOfDay(shift(day, 1));
    while (hi - lo > 60000) {
      const mid = lo + Math.floor((hi - lo) / 120000) * 60000;
      if (cal.time(mid) < time) lo = mid;
      else hi = mid;
    }
    return hi;
  }
}
export function bands(
  rules: Rule[],
  from: number,
  to: number,
  channel?: Channel,
  planning = false,
) {
  const spans: Span[] = [];
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from)
    return spans;
  const clocks = new Map<string, ReturnType<typeof calendar>>();
  for (const r of rules) {
    if (channel && !r.quiet.includes(channel)) continue;
    const cal = clocks.get(r.zone) ?? calendar(r.zone),
      anchor = r.start.slice(0, 10);
    clocks.set(r.zone, cal);
    const offset = (ms: number) =>
      Math.floor((Date.parse(cal.date(ms)) - Date.parse(anchor)) / (7 * dayMs));
    const last = r.weekly ? offset(to) : 0;
    for (let i = r.weekly ? Math.max(0, offset(from) - 1) : 0; i <= last; i++) {
      const start = moment(
        cal,
        shift(anchor, i * 7),
        planning && r.stop ? r.stop : r.start.slice(11),
      );
      const end = moment(
        cal,
        shift(r.end.slice(0, 10), i * 7),
        r.end.slice(11),
      );
      if (start < to && end > from && start < end)
        spans.push({ start, end, names: [r.name] });
    }
  }
  const merged: Span[] = [];
  for (const s of spans.sort((a, b) => a.start - b.start)) {
    const prior = merged.at(-1);
    if (prior && prior.end >= s.start) {
      prior.end = Math.max(s.end, prior.end);
      prior.names = [...new Set([...prior.names, ...s.names])];
    } else merged.push(s);
  }
  return merged;
}
export function workDay(
  cal: ReturnType<typeof calendar>,
  now: number,
  edge: string,
) {
  return shift(cal.date(now), cal.time(now) < edge ? -1 : 0);
}
// A short pause only quiets the controls. A band spanning the day
// boundary also excuses missed days on either side of that boundary.
function excuses(span: Span, start: number, end: number) {
  return span.start < end && span.end > start &&
    (span.start <= start || span.end >= end);
}
export function rests(
  s: Settings,
  day: string,
  cal: ReturnType<typeof calendar>,
) {
  const start = moment(cal, day, s.edge);
  const end = moment(cal, shift(day, 1), s.edge);
  return bands(s.rules, start, end, "Habits").some(span => excuses(span, start, end));
}
export function streak(days: { rest: boolean; done: boolean }[]) {
  let count = 0;
  for (const day of days) {
    if (day.rest) continue;
    if (!day.done) break;
    count++;
  }
  return count;
}
export function restDays(
  s: Settings,
  day: string,
  cal: ReturnType<typeof calendar>,
) {
  const result = new Set<string>();
  if (!s.rules.length) return result;
  const spans = bands(
    s.rules,
    cal.startOfDay(shift(day, -41)),
    cal.startOfDay(shift(day, 8)),
    "Habits",
  );
  for (let i = -41; i <= 6; i++) {
    const date = shift(day, i);
    const start = moment(cal, date, s.edge),
      end = moment(cal, shift(date, 1), s.edge);
    if (spans.some((span) => excuses(span, start, end)))
      result.add(date);
  }
  return result;
}
