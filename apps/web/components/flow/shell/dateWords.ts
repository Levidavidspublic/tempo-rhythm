import { type calendar, shift } from "@/lib/insforge/flow/dates";

/** Calendar dates stay local. Instants include the account's wall time. */
export function dateWords(
  cal: ReturnType<typeof calendar>,
  value: string | number,
  now = Date.now(),
  prefix: "by" | "" = ""
) {
  const today = cal.date(now);
  const day = typeof value === "number" ? cal.date(value) : value;
  const nearby = day > today && day < shift(today, 7);
  const words =
    day === today
      ? "today"
      : new Intl.DateTimeFormat("en-GB", {
          timeZone: "UTC",
          ...(nearby
            ? { weekday: "long" }
            : {
                day: "numeric",
                month: "long",
                year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
              }),
        }).format(new Date(day));
  return [prefix, words, typeof value === "number" && cal.time(value)].filter(Boolean).join(" ");
}
