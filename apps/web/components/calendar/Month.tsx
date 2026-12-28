import FullCalendar from "@fullcalendar/react";
import dayGrid from "@fullcalendar/react/daygrid";
import { Button } from "../flow/ui";
import type { Item } from "@/lib/calendar/schedule";

const full = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const plugins = [dayGrid];

export function MonthCell({
  date,
  selected,
  today,
  items,
  choose,
}: {
  date: string;
  selected: boolean;
  today: boolean;
  items: Item[];
  choose: (date: string) => void;
}) {
  return (
    <Button
      className="quiet-button cal-date"
      data-drop={date}
      aria-label={
        new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" }).format(new Date(date)) +
        ", " +
        full.format(new Date(date)) +
        " · " +
        items.length
      }
      aria-current={today ? "date" : undefined}
      aria-pressed={selected}
      onClick={() => choose(date)}
    >
      <span>{Number(date.slice(-2))}</span>
      {items.slice(0, 2).map((i) => (
        <bdi key={i.id} data-kind={i.localDate ? "block" : "event"}>
          {i.localDate ? "• " : "◦ "}
          {i.title}
        </bdi>
      ))}
      {items.length > 2 && <small>+{items.length - 2}</small>}
    </Button>
  );
}
export function Month({
  day,
  today,
  first,
  entries,
  choose,
}: {
  day: string;
  today: string;
  first: number;
  entries: Map<string, Item[]>;
  choose: (day: string) => void;
}) {
  return (
    <div className="grid7 cal-month">
      <FullCalendar
        key={day.slice(0, 7) + first}
        plugins={plugins}
        initialView="dayGridMonth"
        timeZone="UTC"
        initialDate={day}
        firstDay={first}
        fixedWeekCount
        headerToolbar={false}
        height="auto"
        dayCellTopInnerClass="cal-inner"
        dayCellDidMount={({ el }) => {
          // DayGrid hides the decorative number from screen readers. Here
          // that slot contains the interactive date and its accessible name.
          el.querySelector(".cal-inner")?.removeAttribute("aria-hidden");
        }}
        dayHeaderContent={({ date }) =>
          new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(date)
        }
        dayCellTopContent={({ date }) => {
          const d = date.toISOString().slice(0, 10);
          return (
            <MonthCell
              date={d}
              selected={day === d}
              today={d === today}
              items={entries.get(d) ?? []}
              choose={choose}
            />
          );
        }}
      />
    </div>
  );
}
