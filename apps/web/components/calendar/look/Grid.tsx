import { useLayoutEffect, useRef } from "react";
import { bounds, duration, gaps, minute, opening, type Clock, type Item } from "@/lib/calendar/schedule";
import { beside } from "@/lib/calendar/side";
import { type Kind, kindWords } from "@/lib/calendar/kinds";
import { splitPlace } from "@/lib/calendar/sentence";
import { words } from "@/lib/time/words";
import { Chip, KindSign } from "./Chip";
import type { useShift } from "./useShift";

const short = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** The hours of one to seven days. Each day is as long as its clock makes it. */
export function Grid({ dates, entries, quiet, cal, phone, scale, letters, most, today, now, ready, busy, drag, kind, open, pick, add, more }: {
  dates: string[];
  entries: Map<string, Item[]>;
  quiet: Item[];
  cal: Clock;
  phone: boolean;
  scale: number;
  /** How big the letters are, 1 is as designed. */
  letters: number;
  /** How many events fit beside each other. */
  most: number;
  today: string;
  now: number;
  /** The day has been read. Before that only what is known already is shown. */
  ready: boolean;
  busy: boolean;
  drag: ReturnType<typeof useShift>;
  kind: (item: Item) => Kind | undefined;
  open: (item: Item) => void;
  pick: (day: string) => void;
  add: (day: string, at: number) => void;
  more: (day: string) => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const clock = words(cal.timeZone);
  const single = dates.length === 1;
  const first = bounds(cal, dates[0]);
  // The hours open where the day begins. That is set again when the day has been read and when the page gets its height:
  // a page can be made before it is in the document, and then it cannot scroll yet. Whoever has moved it stays there.
  const moved = useRef(false);
  const begin = Math.max(0, opening(cal, dates, entries, today, now) * scale - 14);
  const place = useRef(begin);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new event or the passing of time must not move the page
  useLayoutEffect(() => { place.current = begin; }, [ready, scale]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useLayoutEffect(() => {
    const box = scroll.current;
    if (!box) return;
    const put = () => { if (!moved.current && box.clientHeight) box.scrollTop = place.current; };
    const own = () => { moved.current = true; };
    put();
    const size = new ResizeObserver(put);
    size.observe(box);
    const ways = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const way of ways) box.addEventListener(way, own, { passive: true });
    return () => {
      size.disconnect();
      for (const way of ways) box.removeEventListener(way, own);
    };
  }, [ready, scale]);
  const allDay = dates.some((date) => entries.get(date)?.some((item) => item.startDate));
  const { ghost } = drag;
  return (
    <div className="cal-grid" data-days={dates.length} style={{ "--days": dates.length } as React.CSSProperties}>
      <div className="cal-heads">
        {!single && dates.map((date) => (
          <div key={date} className="cal-dayhead" data-drop={date} data-aim={(drag.target?.day === date && drag.target.at === undefined) || undefined}>
            <button type="button" onClick={() => pick(date)} aria-current={date === today ? "date" : undefined} aria-label={long.format(new Date(date)) + (date === today ? ", today" : "")}>
              <span>{short.format(new Date(date))}</span><b>{Number(date.slice(8))}</b>
            </button>
          </div>
        ))}
        {allDay && dates.map((date, index) => (
          <div key={date} className="cal-allday" style={{ gridColumn: index + 2 }}>
            {(entries.get(date) ?? []).filter((item) => item.startDate).map((item) => (
              <Chip key={item.id} item={item} kind={kind(item)} note="All day" onClick={() => open(item)} />
            ))}
          </div>
        ))}
        {allDay && <span className="cal-allday-word" aria-hidden="true">All day</span>}
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the hours scroll, so the keyboard must reach them */}
      {/* biome-ignore lint/a11y/useSemanticElements: a section here takes the old paper styles */}
      <div ref={scroll} className="cal-hours" data-scroll="" tabIndex={0} role="region" aria-label="Hours of the day">
        <div className="cal-hour-names" aria-hidden="true" style={{ height: first.minutes * scale }}>
          {Array.from({ length: Math.ceil(first.minutes / 60) }, (_, hour) => hour > 0 && (
            <span key={hour} style={{ top: hour * 60 * scale }}>{clock.hour(first.start + hour * 60 * minute)}</span>
          ))}
        </div>
        {dates.map((date) => {
          const { start, end, minutes } = bounds(cal, date);
          const items = entries.get(date) ?? [];
          const { pieces, rest } = beside(items, start, end, { scale, least: 26 * letters, most });
          const ownClock = minutes !== first.minutes;
          const line = date === today && now >= start && now < end ? ((now - start) / minute) * scale : undefined;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a fieldset would take the styles and the lock of a form
            <div key={date} className="cal-dayhours" role="group" aria-label={long.format(new Date(date))} data-drop={date} data-column={start} data-today={date === today || undefined} style={{ height: minutes * scale }}>
              {Array.from({ length: Math.ceil(minutes / 60) }, (_, hour) => (
                <i key={hour} className="cal-hour-line" style={{ top: hour * 60 * scale }}>
                  {ownClock && hour > 0 && <small>{clock.hour(start + hour * 60 * minute)}</small>}
                </i>
              ))}
              {quiet.filter((span) => span.startsAtMs! < end && span.endsAtMs! > start).map((span) => {
                const from = Math.max(start, span.startsAtMs!);
                return (
                  <div key={span.id} className="cal-quiet" style={{ top: ((from - start) / minute) * scale, height: ((Math.min(end, span.endsAtMs!) - from) / minute) * scale }}>
                    <span>Quiet · <bdi>{span.title}</bdi></span>
                  </div>
                );
              })}
              {gaps(cal, date, items.filter((item) => !item.startDate)).map((gap) => {
                const fallback = gap.start <= start + 9 * 60 * minute && gap.end > start + 9 * 60 * minute ? start + 9 * 60 * minute : gap.start;
                return (
                  <button key={gap.start} type="button" className="cal-room" disabled={busy} tabIndex={-1} aria-label={"New event, free from " + clock.time(gap.start) + " to " + clock.time(gap.end)}
                    style={{ top: ((gap.start - start) / minute) * scale, height: ((gap.end - gap.start) / minute) * scale }}
                    onPointerMove={(event) => {
                      const y = event.clientY - event.currentTarget.getBoundingClientRect().top;
                      event.currentTarget.style.setProperty("--at", Math.max(0, Math.floor(y / scale / 30) * 30 * scale) + "px");
                    }}
                    onClick={(event) => {
                      const y = event.clientY - event.currentTarget.getBoundingClientRect().top;
                      const at = event.detail ? gap.start + Math.floor(y / scale / 30) * 30 * minute : fallback;
                      add(date, Math.max(gap.start, Math.min(gap.end - minute, at)));
                    }}><span aria-hidden="true">+</span></button>
                );
              })}
              {pieces.map(({ item, top, height: tall, lane, lanes, before, after }) => {
                const height = tall / letters;
                const { name, place } = splitPlace(item.title);
                const sort = kind(item);
                const fixed = item.id.startsWith("feed:");
                const from = item.startsAtMs!;
                const time = clock.time(from) + " to " + clock.time(from + duration(item) * minute);
                const wide = single ? lanes < (phone ? 2 : 3) : !phone && dates.length <= 3 && lanes < 2;
                return (
                  <div key={item.id} className="cal-slot" data-piece="" data-kind={sort} data-fixed={fixed || undefined} data-done={item.status === "done" || item.status === "skipped" || undefined}
                    data-size={height < 40 ? "line" : height < 62 ? "short" : undefined} data-wide={wide || undefined} data-narrow={(!wide && dates.length > 1 && lanes > 1 && (dates.length > 3 || phone)) || undefined} data-held={ghost?.id === item.id || undefined} data-before={before || undefined} data-after={after || undefined}
                    style={{ top, height: tall, insetInlineStart: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 5px)` }}>
                    <button type="button" className="cal-event" dir="auto" data-event={item.id} aria-describedby={fixed ? undefined : "cal-how"}
                      aria-keyshortcuts={fixed ? undefined : "Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight Alt+ArrowUp Alt+ArrowDown"}
                      aria-label={[name, time, place, sort && kindWords[sort], item.localDate && "in your plan", item.status === "done" && "done", item.status === "skipped" && "skipped", fixed && "read only"].filter(Boolean).join(", ")}
                      {...(fixed ? { onClick: () => open(item) } : { ...drag.bind({ item }, () => open(item)), onKeyDown: drag.keys(item) })}>
                      <span className="cal-name"><b>{name}</b><KindSign kind={sort} item={item} /></span>
                      <span className="cal-when"><bdi dir="ltr">{before && "… "}{height < 62 || !wide ? clock.time(from) : time}{after && " …"}</bdi></span>
                      {place && <small><bdi>{place}</bdi></small>}
                    </button>
                    {!fixed && !after && height >= 40 && <span className="cal-edge" aria-hidden="true" {...drag.bind({ item, stretch: true }, () => open(item))} />}
                  </div>
                );
              })}
              {rest.map(({ top, items: hidden }) => (
                <button key={top} type="button" className="cal-plus" style={{ top, width: `calc(${100 / most}% - 5px)` }} onClick={() => more(date)}
                  aria-label={hidden.length + " more at " + clock.time(hidden[0].startsAtMs!)}>+{hidden.length}</button>
              ))}
              {ghost && ghost.at < end && ghost.at + ghost.length * minute > start && (
                <div className="cal-ghost" aria-hidden="true" style={{ top: ((Math.max(ghost.at, start) - start) / minute) * scale, height: Math.max(26, ((Math.min(end, ghost.at + ghost.length * minute) - Math.max(ghost.at, start)) / minute) * scale) }}>
                  <b dir="auto">{splitPlace(ghost.title).name}</b><span>{clock.time(ghost.at)} to {clock.time(ghost.at + ghost.length * minute)}</span>
                </div>
              )}
              {line !== undefined && <div className="cal-rednow" style={{ top: line }}><span className="sr-only">Now, {clock.time(now)}</span></div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
