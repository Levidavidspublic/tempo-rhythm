import { calendar, iso, shift, validDay } from "../../insforge/flow/dates";

export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export type Rule = {
  kind: "daily" | "weekly" | "interval" | "monthly" | "after";
  days: number[];
  every: number;
  start: string;
  time: string;
  zone: string;
};
export type Series = {
  rule: Rule;
  cursor: string;
  move?: { day: string; time: string };
};
const validTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
export function validRule(r: Rule) {
  try {
    return (
      ["daily", "weekly", "interval", "monthly", "after"].includes(r.kind) &&
      Number.isInteger(r.every) &&
      r.every >= 1 &&
      r.every <= 365 &&
      Array.isArray(r.days) &&
      r.days.length <= 7 &&
      (r.kind !== "weekly" || r.days.length > 0) &&
      r.days.every((n) => Number.isInteger(n) && n >= 0 && n <= 6) &&
      typeof r.zone === "string" &&
      r.zone.length <= 80 &&
      !!calendar(r.zone) &&
      validDay(r.start) &&
      typeof r.time === "string" &&
      validTime(r.time)
    );
  } catch {
    return false;
  }
}

const monthDay = (month: string, n: number) => {
  const d = new Date(month + "-01T00:00Z");
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  d.setUTCDate(Math.min(n, d.getUTCDate()));
  return iso(d);
};
/** First slot on or after the boundary. All arithmetic here is civil, including across DST. */
export function slot(rule: Rule, boundary: string) {
  const day = boundary < rule.start ? rule.start : boundary;
  switch (rule.kind) {
    case "weekly": {
      const current = new Date(day).getUTCDay();
      return shift(day, Math.min(...rule.days.map((n) => (n - current + 7) % 7)));
    }
    case "monthly": {
      const n = Number(rule.start.slice(8));
      const date = monthDay(day.slice(0, 7), n);
      return date >= day ? date : monthDay(shift(day.slice(0, 7) + "-28", 4).slice(0, 7), n);
    }
    case "interval": {
      const count = (Date.parse(day) - Date.parse(rule.start)) / 86400000;
      return shift(rule.start, Math.ceil(count / rule.every) * rule.every);
    }
    default:
      return day;
  }
}

// Try both offsets surrounding a transition. Choose the earlier fold, or carry the
// minutes across a gap (02:30 becomes 03:30 on a one-hour spring transition).
export function instant(day: string, time: string, zone: string) {
  const cal = calendar(zone);
  const local = (ms: number) => Date.parse(cal.date(ms) + "T" + cal.time(ms) + "Z");
  const target = Date.parse(day + "T" + time + "Z");
  const options = [-1, 1].map((n) => {
    const probe = target + n * 86400000;
    return target + (probe - local(probe));
  });
  return Math.min(...options.filter((ms) => local(ms) >= target));
}

export function current(series: Series, now: number) {
  const { rule, cursor, move } = series;
  const today = calendar(rule.zone).date(now);
  if (move && move.day >= today) return move;
  // A completion-based task remains pending until it is actually finished.
  if (rule.kind === "after")
    return { day: move || cursor < today ? today : cursor, time: rule.time };
  const from = move ? shift([cursor, move.day].sort()[1], 1) : cursor;
  const day = slot(rule, from > today ? from : today);
  return { day, time: rule.time };
}
export function advance(series: Series, now: number, done: boolean): Series {
  const { rule, cursor } = series;
  const today = calendar(rule.zone).date(now);
  const last = [cursor, current(series, now).day, today].sort()[2];
  return {
    rule,
    cursor:
      rule.kind === "after" ? shift(done ? today : last, rule.every) : slot(rule, shift(last, 1)),
  };
}
export function words(r: Rule) {
  switch (r.kind) {
    case "weekly":
      return "Every " + r.days.map((n) => weekdays[n]).join(", ");
    case "monthly":
      return "Monthly on day " + Number(r.start.slice(8));
    case "interval":
      return "Every " + r.every + " days";
    case "after":
      return r.every + (r.every === 1 ? " day" : " days") + " after I finish";
    default:
      return "Every day";
  }
}

/** Only strip a fully understood suffix. The editor always shows the result before saving. */
export function quick(line: string, base: Rule) {
  const original = { title: line, rule: base };
  const match =
    /^(.+?)\s+(every\s+.+?|daily|monthly|\d+ days? after I (?:finish|did it last))(?:\s+(?:at )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?$/i.exec(
      line.trim()
    );
  if (!match) return original;
  const [, title, suffix, h, m, period] = match;
  const rule = { ...base };
  if (h) {
    if (period && (+h < 1 || +h > 12)) return original;
    const hour = period ? (+h % 12) + (period.toLowerCase() === "pm" ? 12 : 0) : +h;
    rule.time = String(hour).padStart(2, "0") + ":" + (m ?? "00");
  }
  const pattern = suffix.toLowerCase().replace(/^every\s+/, "");
  if (["daily", "day"].includes(pattern)) rule.kind = "daily";
  else if (["month", "monthly"].includes(pattern)) rule.kind = "monthly";
  else if (/^\d+ days?( after i (finish|did it last))?$/.test(pattern)) {
    rule.kind = pattern.includes("after") ? "after" : "interval";
    rule.every = Number.parseInt(pattern, 10);
  } else {
    rule.kind = "weekly";
    rule.days =
      pattern === "weekday" || pattern === "weekdays"
        ? [1, 2, 3, 4, 5]
        : pattern.split(/,\s*| and /).map((d) => weekdays.findIndex((w) => w.toLowerCase() === d));
  }
  return validRule(rule) ? { title, rule } : original;
}

export type CalendarItem = { id: string; title: string; startsAtMs: number; zone: string };
export interface RepeatCalendar {
  next(item: CalendarItem): void;
}
export function exampleCalendar(): RepeatCalendar & { items: Map<string, CalendarItem> } {
  const items = new Map<string, CalendarItem>();
  return {
    items,
    next: (item) => {
      items.set(item.id, item);
    },
  };
}
