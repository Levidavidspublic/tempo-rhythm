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
/** `saved` names other zones this person's days may have been saved in. Only `onlyDay` uses them. */
export function calendar(timeZone: string, saved: readonly string[] = []) {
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
  function intersects(e: Row<"calendar_events">, day: string, end = shift(day, 1)) {
    if (e.startDate && e.endDate) return e.startDate < end && e.endDate > day;
    return (
      e.startsAtMs != null &&
      e.startsAtMs < startOfDay(end) &&
      (e.endsAtMs != null ? e.endsAtMs > startOfDay(day) : e.startsAtMs >= startOfDay(day))
    );
  }
  return { timeZone, saved, date, time, at, startOfDay, intersects };
}
const calendars = new Map<string, ReturnType<typeof calendar> | null>();
function known(zone: string) {
  if (!calendars.has(zone)) {
    try {
      calendars.set(zone, calendar(zone));
    } catch {
      // An older browser may not know a zone that the database does.
      calendars.set(zone, null);
    }
  }
  return calendars.get(zone);
}
/**
 * The day of a task that has a day and no hour, else undefined. Such a day is saved as the first moment of it, on the
 * clock the person had then. The row does not keep that zone, so every zone that is known of the person is tried.
 */
export function onlyDay(ms: number, zones: readonly string[]) {
  for (const zone of new Set(zones)) {
    const cal = known(zone);
    if (!cal) continue;
    const day = cal.date(ms);
    if (cal.startOfDay(day) === ms) return day;
  }
}
/** The zones to try for a person's day, the one in use first. `plans` adds those of saved plans that a screen read itself. */
export const zonesOf = (cal: Pick<ReturnType<typeof calendar>, "timeZone" | "saved">, plans: readonly { timezone?: string | null }[] = []) =>
  [cal.timeZone, ...cal.saved, ...plans.flatMap((p) => p.timezone ?? [])];
