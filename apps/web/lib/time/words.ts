import { calendar, shift } from "../insforge/flow/dates";

/** Use the workspace zone for day boundaries, and the browser for the clock convention. */
export function words(zone: string, now = Date.now(), locale?: string) {
  const cal = calendar(zone);
  const today = cal.date(now);
  const clockIn = (timeZone: string) => {
    const clock = new Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit" });
    return (ms: number) => clock.format(ms).replace(/^0(?=\d:)/, "").replace(/\s/g, " ");
  };
  const time = clockIn(zone);
  /** A whole hour beside a ruler: "6 AM", or "6:00" where the day has 24 hours. */
  const hour = (ms: number) => time(ms).replace(/:00(?= ?[AP]M)/i, "");
  /** A time as a form keeps it, "09:00". Anything else stays as it is. */
  const wall = (text: string) =>
    /^\d\d:\d\d$/.test(text) ? clockIn("UTC")(Date.parse(`1970-01-01T${text}Z`)) : text;
  function day(date: string) {
    if (date === today) return "today";
    if (date === shift(today, 1)) return "tomorrow";
    if (date === shift(today, -1)) return "yesterday";
    const soon = date > today && date < shift(today, 7);
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC", weekday: "long",
      ...(!soon && { day: "numeric", month: "long" }),
      ...(date.slice(0, 4) !== today.slice(0, 4) && !soon && { year: "numeric" }),
    }).format(new Date(date));
  }
  const when = (ms: number) => day(cal.date(ms)) + " " + time(ms);
  const range = (start: number, end: number) =>
    when(start) + " – " + (cal.date(start) === cal.date(end) ? time(end) : when(end));
  // A stored day has no hour. Without one, the local start of a day is read as only a day.
  const due = (ms: number, on?: string | null) =>
    "by " + (on ? day(on) : ms === cal.startOfDay(cal.date(ms)) ? day(cal.date(ms)) : when(ms));
  return { day, time, hour, wall, when, range, due };
}

export function zoneLabel(text: string, zone: string, preference: string) {
  return zone === preference ? text : `${text} (${zone})`;
}
