import { type Fields, fail, requireValid } from './types';

const two = (n: number) => String(n).padStart(2, '0');
const civil = (day: string) => new Date(day + 'T00:00:00Z');
export function validDay(day: string) {
  return (
    !day.startsWith('0000-') &&
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(+civil(day)) &&
    civil(day).toISOString().slice(0, 10) === day
  );
}
export function shift(day: string, count: number) {
  requireValid(validDay(day));
  const d = civil(day);
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}
export function weekStart(day: string, first = 1) {
  return shift(day, -((civil(day).getUTCDay() + 7 - first) % 7));
}
export function month(day: string, delta = 0) {
  const d = civil(day);
  d.setUTCMonth(d.getUTCMonth() + delta, 1);
  return d.toISOString().slice(0, 10);
}
export function isoWeek(day: string) {
  const monday = weekStart(day);
  const year = shift(monday, 3).slice(0, 4);
  return (
    year +
    '-W' +
    two(1 + (+civil(monday) - +civil(weekStart(year + '-01-04'))) / 604800000)
  );
}
export function mondayOf(week: string) {
  if (
    week.startsWith('0000-') ||
    !/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(week)
  )
    return;
  const day = shift(
    weekStart(week.slice(0, 4) + '-01-04'),
    7 * (Number(week.slice(6)) - 1)
  );
  return isoWeek(day) === week ? day : undefined;
}
export function validZone(zone: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return !!zone && !/^[+-]/.test(zone);
  } catch {
    return false;
  }
}
export function clock(
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  function parts(ms: number) {
    const v = Object.fromEntries(
      fmt.formatToParts(ms).map((p) => [p.type, p.value])
    );
    return {
      day: [v.year, v.month, v.day].join('-'),
      time: v.hour + ':' + v.minute,
    };
  }
  const day = (ms = Date.now()) => parts(ms).day;
  const time = (ms: number) => parts(ms).time;
  // Try both offsets around a transition. A skipped wall time has no matching instant.
  function at(date: string, hhmm = '00:00') {
    requireValid(validDay(date) && /^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm));
    const naive = Date.parse(date + 'T' + hhmm + 'Z');
    for (const sample of [naive - 86400000, naive + 86400000]) {
      const local = parts(sample);
      const ms =
        naive + sample - Date.parse(local.day + 'T' + local.time + 'Z');
      if (day(ms) === date && time(ms) === hhmm) return ms;
    }
    return fail();
  }
  return { day, time, at, timeZone };
}
export type Clock = ReturnType<typeof clock>;
export function intersects(
  e: Fields['calendar_events'],
  start: string,
  end: string,
  c: Clock
) {
  if (e.startDate && e.endDate) return e.startDate < end && e.endDate > start;
  return (
    e.startsAtMs != null &&
    e.startsAtMs < c.at(end) &&
    (e.endsAtMs == null
      ? e.startsAtMs >= c.at(start)
      : e.endsAtMs > c.at(start))
  );
}
export const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const hhmm = (n: number) => two(Math.floor(n / 60)) + ':' + two(n % 60);
