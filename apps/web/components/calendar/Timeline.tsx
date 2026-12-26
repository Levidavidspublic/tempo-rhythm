import { useEffect, useRef, type ReactNode } from "react";
import { bounds, duration, gaps, minute, type Clock, type Item } from "@/lib/calendar/schedule";
import { words } from "@/lib/time/words";
import { Button } from "../flow/ui";

export const scale = 1.6;
/** The label "Now" is drawn over the rule. An hour this close to it, in pixels, has no number: both would touch. */
const above = 38;
const below = 16;
/** The label stands 13 pixels above its line and is 24 high. At either end of the day it stays inside. */
const badge = (top: number, height: number) => Math.min(Math.max(-13, -2 - top), height - top - 26);
const weekday = new Intl.DateTimeFormat("en", {
  weekday: "short",
  day: "numeric",
  timeZone: "UTC",
});

// Assign lanes only within a cluster of intersecting appointments.
function lanes(items: Item[], start: number, end: number, single: boolean) {
  const result: { item: Item; top: number; height: number; lane: number; group: number[] }[] = [];
  let group: number[] = [];
  for (const item of items) {
    if (item.startsAtMs == null) continue;
    const from = Math.max(start, item.startsAtMs),
      to = Math.min(end, item.startsAtMs + duration(item) * minute);
    if (group.every((t) => t <= from)) group = [];
    let lane = group.findIndex((t) => t <= from);
    if (lane === -1) lane = group.length;
    group[lane] = to;
    result.push({
      item,
      top: ((from - start) / minute) * scale,
      height: ((to - from) / minute) * scale,
      lane,
      group,
    });
  }
  const overflow = new Map<number, number>();
  for (const piece of result) {
    if (piece.lane >= 2) overflow.set(piece.top, (overflow.get(piece.top) ?? 0) + 1);
  }
  let nextMark = 0;
  return result.map((piece) => {
    const hidden = overflow.get(piece.top);
    const shifted = piece.top < nextMark;
    if (piece.lane >= 2 && hidden) {
      overflow.delete(piece.top);
      piece.top = Math.max(nextMark, piece.top);
      nextMark = piece.top + (shifted && !single ? 36 : 24);
    }
    const width =
      piece.group.length > 2
        ? "calc((100% - var(--cal-more-width)) / 2)"
        : 100 / piece.group.length + "%";
    return { ...piece, hidden, width, shifted };
  });
}

export function Timeline({
  entries,
  cal,
  day,
  today,
  now,
  choose,
  more,
  add,
  render,
}: {
  entries: Map<string, Item[]>;
  cal: Clock;
  day: string;
  today: string;
  now: number;
  choose: (date: string) => void;
  more: (date: string) => void;
  add: (date: string, at: number) => void;
  render: (item: Item, compact: boolean) => ReactNode;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const dates = [...entries.keys()];
  const first = dates[0];
  const clock = words(cal.timeZone);
  const initial = entries.get(day)?.find((i) => i.startsAtMs != null)?.startsAtMs;
  const origin = bounds(cal, day).start;
  const offset = initial ?? (day === today ? now : origin + 9 * 60 * minute);
  const focus = Math.max(0, (offset - origin) / minute - 60);
  const position = useRef(focus);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = position.current * scale;
  }, []);
  const single = dates.length === 1;
  return (
    <div
      className="cal-timeline"
      style={{ gridTemplateColumns: "repeat(" + dates.length + ",minmax(0,1fr))" }}
    >
      <div className="cal-head">
        {dates.map((date) => (
          <div key={date}>
            {!single && (
              <Button
                className="quiet-button"
                data-drop={date}
                aria-pressed={day === date}
                aria-current={date === today ? "date" : undefined}
                onClick={() => choose(date)}
              >
                {weekday.format(new Date(date))}
              </Button>
            )}
            {entries
              .get(date)
              ?.filter((i) => i.startDate)
              .map((i) => (
                <div key={i.id}>{render(i, false)}</div>
              ))}
          </div>
        ))}
      </div>
      <div ref={scroll} className="cal-scroll">
        {dates.map((date) => {
          const items = entries.get(date) ?? [];
          const { start, end, minutes } = bounds(cal, date);
          const showClock = first === date || minutes !== bounds(cal, first).minutes;
          return (
            <div
              key={date}
              data-drop={date}
              data-column={start}
              className="cal-column"
              style={{ height: minutes * scale }}
            >
              {Array.from({ length: Math.ceil(minutes / 60) }, (_, h) => {
                const at = start + h * 60 * minute;
                const past = ((now - at) / minute) * scale;
                const covered = date === first && date === today && past > -below && past < above;
                return (
                  <div key={at} className="cal-hour" style={{ top: h * 60 * scale }}>
                    {showClock && <span data-covered={covered}>{clock.hour(at)}</span>}
                  </div>
                );
              })}
              {gaps(cal, date, items).map((g) => {
                const height = ((g.end - g.start) / minute) * scale;
                const marked = single && height >= scale * 60;
                const defaultAt =
                  g.start <= offset && offset < g.end
                    ? Math.floor(offset / (15 * minute)) * 15 * minute
                    : g.start;
                return (
                  <Button
                    key={g.start}
                    className={marked ? "quiet-button cal-free" : "quiet-button cal-gap"}
                    aria-label={"Add block · " + clock.range(g.start, g.end)}
                    style={{ top: ((g.start - start) / minute) * scale, height }}
                    onClick={(e) => {
                      const delta = e.detail
                        ? Math.floor(
                            (e.clientY - e.currentTarget.getBoundingClientRect().top) / scale / 15
                          ) *
                          15 *
                          minute
                        : defaultAt - g.start;
                      add(date, Math.max(g.start, Math.min(g.end - minute, g.start + delta)));
                    }}
                  >
                    {marked && <span>Free</span>}
                  </Button>
                );
              })}
              {date === today && now >= start && now < end && (
                <div className="cal-now" style={{ top: ((now - start) / minute) * scale }}>
                  <span style={{ top: badge(((now - start) / minute) * scale, minutes * scale) }}>Now</span>
                </div>
              )}
              {lanes(items, start, end, single).map(
                ({ item, top, height, lane, group, hidden, width, shifted }) =>
                  lane >= 2 ? (
                    hidden ? (
                      <Button
                        key={item.id}
                        className="cal-more"
                        data-shifted={shifted}
                        title={clock.time(item.startsAtMs!)}
                        style={{ top }}
                        onClick={() => more(date)}
                      >
                        +{hidden}
                        <span className={single && !shifted ? undefined : "sr-only"}> more</span>
                        {shifted && <span>{clock.time(item.startsAtMs!)}</span>}
                      </Button>
                    ) : null
                  ) : (
                    <div
                      key={item.id}
                      className="cal-piece"
                      data-kind={item.localDate ? "block" : "event"}
                      style={{
                        top,
                        height,
                        left: lane ? width : 0,
                        width,
                      }}
                    >
                      {render(item, height < 60 || !single || group.length > 1)}
                    </div>
                  )
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
