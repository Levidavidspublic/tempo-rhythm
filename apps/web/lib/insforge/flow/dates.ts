import { fail, type Row } from "./contract";
export const iso = (date: Date) => date.toISOString().slice(0, 10);
export function validDay(day: string) {
  const stamp = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(stamp) && iso(new Date(stamp)) === day;
}
export function shift(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}
export function week(day: string, start = 1) {
  return shift(day, -((new Date(day).getUTCDay() - start + 7) % 7));
}
export function isoMonday(key: string) {
  if (!/^\d{4}-W\d{2}$/.test(key)) return null;
  const year = key.slice(0, 4),
    n = Number(key.slice(6));
  const monday = shift(week(`${year}-01-04`), (n - 1) * 7);
  return n >= 1 && n <= 53 && shift(monday, 3).startsWith(year) ? monday : null;
}
export const clock = (minute: number) =>
  [Math.floor(minute / 60), minute % 60].map((v) => String(v).padStart(2, "0")).join(":");
export const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export function calendar(timeZone: string) {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = (ms: number) => fmt.format(ms);
  function wallTime(day: string, time: string) {
    if (!validDay(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return fail("validation");
    const target = Date.parse(`${day}T${time}Z`);
    let value = target;
    // Solve for the zone offset at the requested wall time, including DST changes.
    for (let i = 0; i < 4; i++) {
      const local = Date.parse(`${parts(value).replace(" ", "T")}Z`);
      if (local === target) return value;
      value += target - local;
    }
    return undefined;
  }
  function at(day: string, time = "00:00") {
    return wallTime(day, time) ?? fail("validation");
  }
  const date = (ms = Date.now()) => parts(ms).slice(0, 10);
  const time = (ms: number) => parts(ms).slice(-5);
  function startOfDay(day: string) {
    const midnight = wallTime(day, "00:00");
    if (midnight !== undefined) return midnight;
    // A clock change can skip midnight. Find the date boundary without assuming a one-hour gap.
    const utc = Date.parse(day + "T00:00Z");
    let low = utc - 86400000;
    let high = utc + 86400000;
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (date(middle) < day) low = middle;
      else high = middle;
    }
    return high;
  }
  /** What to save when the person chose only a day. dueAt stays for everything that reads a moment. */
  const onlyDay = (day: string) => ({ dueAt: startOfDay(day), dueOn: day });
  /** The day a task must be done by. A stored day is that day in every time zone. */
  const dueDay = (task: { dueAt?: number | null; dueOn?: string | null }) =>
    task.dueOn ?? (task.dueAt == null ? null : date(task.dueAt));
  /** For the model: when a task is due, seen from the day that is planned. Null: it has no date. */
  const dueWord = (task: { dueAt?: number | null; dueOn?: string | null }, today: string) => {
    const day = dueDay(task);
    return day && (day === today ? "today" : day < today ? "earlier" : "later");
  };
  /** For a form that only has a day: what to save, and nothing when the person left it as it was shown. */
  const dueChange = (task: { dueAt?: number | null; dueOn?: string | null }, day: string) =>
    day === (dueDay(task) ?? "") ? {} : day ? onlyDay(day) : { dueAt: null, dueOn: null };
  function intersects(e: Row<"calendar_events">, day: string, end = shift(day, 1)) {
    if (e.startDate && e.endDate) return e.startDate < end && e.endDate > day;
    return (
      e.startsAtMs != null &&
      e.startsAtMs < startOfDay(end) &&
      (e.endsAtMs != null ? e.endsAtMs > startOfDay(day) : e.startsAtMs >= startOfDay(day))
    );
  }
  return { timeZone, date, time, at, startOfDay, onlyDay, dueDay, dueWord, dueChange, intersects };
}
