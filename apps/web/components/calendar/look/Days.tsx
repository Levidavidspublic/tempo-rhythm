import { type KeyboardEvent, useRef } from "react";
import { duration, minute, type Clock, type Item } from "@/lib/calendar/schedule";
import { type Kind, kindWords } from "@/lib/calendar/kinds";
import { splitPlace } from "@/lib/calendar/sentence";
import { shift } from "@/lib/insforge/flow/dates";
import { words } from "@/lib/time/words";
import { Quiet } from "@/components/look";
import { shiftMonth } from "@/components/look/days";
import { Chip, KindSign } from "./Chip";
import type { useShift } from "./useShift";

const weekday = (date: string, size: "short" | "long") => new Intl.DateTimeFormat("en-GB", { weekday: size, timeZone: "UTC" }).format(new Date(date));
const full = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
type Shared = {
  dates: string[];
  entries: Map<string, Item[]>;
  cal: Clock;
  today: string;
  kind: (item: Item) => Kind | undefined;
  open: (item: Item) => void;
  pick: (day: string) => void;
};

/** A week as a list: every day with its name, what is in it, and nothing where there is nothing. */
export function DayList({ dates, entries, cal, today, kind, open, pick, add }: Shared & { add: (day: string) => void }) {
  const clock = words(cal.timeZone);
  return (
    <ol className="cal-days" data-scroll="">
      {dates.map((date) => {
        const items = (entries.get(date) ?? []).filter((item) => !item.id.startsWith("quiet:"));
        return (
          <li key={date} data-today={date === today || undefined} data-empty={!items.length || undefined}>
            <button type="button" className="cal-daysign" onClick={() => pick(date)} aria-label={full.format(new Date(date)) + (date === today ? ", today" : "") + (items.length ? "" : ", free")}>
              <span>{weekday(date, "short")}</span><b>{Number(date.slice(8))}</b>
            </button>
            <div>
              {items.map((item) => {
                const { name, place } = splitPlace(item.title);
                const sort = kind(item);
                const fixed = item.id.startsWith("feed:");
                const from = item.startsAtMs;
                const until = from == null ? 0 : from + duration(item) * minute;
                const time = from == null ? "All day" : (cal.date(from) < date ? "until " : clock.time(from) + " to ") + clock.time(until);
                return (
                  <button key={item.id} type="button" className="cal-entry" data-event={item.id} data-kind={sort} data-fixed={fixed || undefined} data-done={item.status === "done" || item.status === "skipped" || undefined} onClick={() => open(item)}>
                    <KindSign kind={sort} item={item} />
                    <b dir="auto">{name}</b>
                    <small><bdi dir="ltr">{time}</bdi>{place && <> · <bdi>{place}</bdi></>}{fixed && " · Read only"}{sort && <span className="sr-only"> · {kindWords[sort]}</span>}</small>
                  </button>
                );
              })}
              {!items.length && <Quiet className="cal-open" onClick={() => add(date)} aria-label={"Free. New event on " + full.format(new Date(date))}>Free</Quiet>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Six weeks. With room there are names, on a phone there are dots, and every day opens. */
export function MonthDays({ dates, entries, cal, today, kind, open, pick, day, go, drag, phone }: Shared & {
  day: string;
  /** The day under the keyboard. */
  go: (day: string) => void;
  drag: ReturnType<typeof useShift>;
  phone: boolean;
}) {
  const grid = useRef<HTMLTableElement>(null);
  const clock = words(cal.timeZone);
  const month = day.slice(0, 7);
  function keys(event: KeyboardEvent) {
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || !(event.target as HTMLElement).matches("[data-day]")) return;
    const side = event.currentTarget instanceof Element && getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
    const next = { ArrowLeft: shift(day, -side), ArrowRight: shift(day, side), ArrowUp: shift(day, -7), ArrowDown: shift(day, 7), PageUp: shiftMonth(day, -1), PageDown: shiftMonth(day, 1) }[event.key];
    if (!next) return;
    event.preventDefault();
    go(next);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus());
  }
  const weeks = Array.from({ length: 6 }, (_, i) => dates.slice(i * 7, i * 7 + 7)).filter((week) => week.some((date) => date.startsWith(month)));
  return (
    // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a month is a grid of days
    // biome-ignore lint/a11y/useSemanticElements: it already is a table
    <table ref={grid} role="grid" className="cal-monthgrid" data-scroll="" onKeyDown={keys} aria-label={new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(day))}>
      <thead><tr>{weeks[0].map((date) => <th key={date} scope="col" abbr={weekday(date, "long")}>{phone ? weekday(date, "short").slice(0, 2) : weekday(date, "short")}</th>)}</tr></thead>
      <tbody>{weeks.map((week) => (
        <tr key={week[0]}>{week.map((date) => {
          const items = (entries.get(date) ?? []).filter((item) => !item.id.startsWith("quiet:"));
          const room = items.length > 3 ? 2 : 3;
          return (
            <td key={date} data-drop={date} data-other={!date.startsWith(month) || undefined} data-today={date === today || undefined} data-aim={drag.target?.day === date || undefined}>
              <button type="button" data-day={date} tabIndex={date === day ? 0 : -1} onClick={() => pick(date)} aria-current={date === today ? "date" : undefined}
                aria-label={full.format(new Date(date)) + ", " + (items.length === 0 ? "free" : items.length === 1 ? "1 thing" : items.length + " things") + ". Open the day."}>
                <b>{Number(date.slice(8))}</b>
                {phone && items.length > 0 && <span className="cal-dots" aria-hidden="true">{items.slice(0, 3).map((item) => <i key={item.id} data-kind={kind(item)} />)}{items.length > 3 && <small>+</small>}</span>}
              </button>
              {!phone && items.slice(0, room).map((item) => {
                const still = item.id.startsWith("feed:") || item.startsAtMs == null;
                return <Chip key={item.id} item={item} kind={kind(item)} note={item.startsAtMs == null ? "All day" : clock.time(item.startsAtMs)} {...(!still && drag.bind({ item }, () => open(item)))} onKeyDown={still ? undefined : drag.keys(item)} onClick={still ? () => open(item) : drag.bind({ item }, () => open(item)).onClick} />;
              })}
              {!phone && items.length > room && <button type="button" className="cal-rest" tabIndex={-1} onClick={() => pick(date)}>{items.length - room} more</button>}
            </td>
          );
        })}</tr>
      ))}</tbody>
    </table>
  );
}
