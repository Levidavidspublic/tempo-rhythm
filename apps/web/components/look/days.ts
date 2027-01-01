// Plain day arithmetic for the pickers. A day is "2027-01-03" and a time is "09:30".
const at = (day: string) => new Date(day + "T12:00");
const write = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const today = () => write(new Date());
export function shiftDay(day: string, by: number) {
  const date = at(day);
  date.setDate(date.getDate() + by);
  return write(date);
}
/** The same day of another month, or its last one: 31 January and one month is 28 February. */
export function shiftMonth(day: string, by: number) {
  const date = at(day);
  const wanted = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + by);
  date.setDate(Math.min(wanted, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return write(date);
}
export const inMonth = (day: string, month: string) => day.slice(0, 7) === month.slice(0, 7);
/** Whole weeks round the month of this day. */
export function daysOf(day: string, weekStart: number) {
  const first = day.slice(0, 8) + "01";
  let next = shiftDay(first, -((at(first).getDay() - weekStart + 7) % 7));
  const weeks: string[][] = [];
  do {
    weeks.push(Array.from({ length: 7 }, (_, i) => shiftDay(next, i)));
    next = shiftDay(next, 7);
  } while (inMonth(next, day));
  return weeks;
}
export function sayDay(day: string, locale: string) {
  return at(day).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "long", year: "numeric" });
}
export const times = Array.from({ length: 96 }, (_, i) =>
  `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);
/** "9", "9:40", "940", "9.40 pm" and "21:40" are times. Anything else is not one yet. */
export function readTime(words: string) {
  const found = words.trim().toLowerCase().match(/^(\d{1,2})(?:[:. ]?(\d{2}))?\s*([ap])?\.?(?:m\.?)?$/);
  if (!found) return;
  let hour = Number(found[1]);
  const minute = Number(found[2] ?? 0);
  if (found[3]) {
    if (hour < 1 || hour > 12) return;
    hour = (hour % 12) + (found[3] === "p" ? 12 : 0);
  }
  if (hour > 23 || minute > 59) return;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
/** A greeting for the hour. */
export function greeting(hour: number, hebrew = false) {
  if (hebrew) return "שלום";
  return hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
/** What somebody is called, or nothing when the account only knows a number or an address. */
export function nameOf(name: string | null | undefined, uid: string) {
  const said = name?.trim();
  return said && said !== uid && !said.includes("@") && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(said) ? said : undefined;
}
