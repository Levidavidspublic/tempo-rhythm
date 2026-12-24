import { calendar, shift } from "../insforge/flow/dates";

/** Use the workspace zone for day boundaries, and the browser for the clock convention. */
export function words(zone: string, now = Date.now(), locale?: string) {
  const cal = calendar(zone);
  const today = cal.date(now);
  const clock = new Intl.DateTimeFormat(locale, {
    timeZone: zone, hour: "numeric", minute: "2-digit",
  });
  const time = (ms: number) => clock.format(ms).replace(/^0(?=\d:)/, "").replace(/\s/g, " ");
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
  // Workspace task dates without a time are stored at the local start of day.
  const due = (ms: number) =>
    "by " + (ms === cal.startOfDay(cal.date(ms)) ? day(cal.date(ms)) : when(ms));
  return { day, time, when, range, due };
}

export function zoneLabel(text: string, zone: string, preference: string) {
  return zone === preference ? text : `${text} (${zone})`;
}
