"use client";

// The calendar in the new look. It draws and asks; every read and every write is the planner's (../Planner.tsx).
import { CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, GripVertical, ListTodo, Moon, Plus, SquarePlus, Rows3, CalendarRange } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Choice, DayPicker, Lit, Menu, Notice, Quiet, Segment } from "@/components/look";
import { clash as findClash } from "@/lib/calendar/advice";
import { keepKind, type Kind, kindOf, kinds, kindWords, readKinds } from "@/lib/calendar/kinds";
import { gaps, itemsOn, minute, type Clock, type Item, type Mode } from "@/lib/calendar/schedule";
import type { Understood } from "@/lib/calendar/sentence";
import type { Row } from "@/lib/insforge/flow/contract";
import { shortDay } from "@/components/today/PlanRow";
import { Manage } from "../../flow/Quiet";
import { Sheet } from "../../flow/ui";
import { signs } from "./Chip";
import { DayList, MonthDays } from "./Days";
import { EventCard } from "./EventCard";
import { Grid } from "./Grid";
import { Talk } from "./Talk";
import { useShift } from "./useShift";
import "./calendar-look.css";

const say = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(new Date(day));
/** What stands on the print: the days that are shown, in words. */
export function titleOf(mode: Mode, dates: string[], day: string, today: string) {
  const year = { ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" as const }) };
  const last = dates[dates.length - 1];
  if (mode === "Day") return say(day, { weekday: "long", day: "numeric", month: "long", ...year }).replace(",", "");
  if (mode === "Month") return say(day, { month: "long", ...year });
  if (mode === "3 days" && dates[0] === today) return "Next 3 days";
  if (mode === "Week" && dates.includes(today)) return "This week";
  if (mode === "List" && dates[0] === today) return "Next 7 days";
  const same = dates[0].slice(0, 7) === last.slice(0, 7);
  return say(dates[0], { day: "numeric", ...(!same && { month: "long" }) }) + " to " + say(last, { day: "numeric", month: "long", ...year });
}
const count = (n: number, one: string, many: string) => (n === 1 ? "1 " + one : n + " " + many);

export type LookProps = {
  uid: string;
  cal: Clock;
  mode: Mode;
  phone: boolean;
  day: string;
  today: string;
  now: number;
  dates: string[];
  first: 0 | 1 | 6;
  items: Item[];
  quiet: Item[];
  /** The days were read in this view. Without it what is known is shown. */
  ready: boolean;
  tasks?: Row<"tasks">[];
  busy: boolean;
  message: string;
  undo?: () => void;
  hush: () => void;
  failed: boolean;
  outsideFailed: boolean;
  retry: () => void;
  earlier: string;
  dismissEarlier: () => void;
  choose: (day: string) => void;
  view: (mode: Mode) => void;
  step: (by: number) => void;
  event: (row: Item | null, day?: string, at?: number, draft?: { what: Understood; title: string }) => void;
  block: (day: string) => void;
  exact: (item: Item) => void;
  plan: (task: Row<"tasks">, day: string, at?: number) => void;
  openPlan: (item: Item) => void;
  move: (item: Item, at: number, length: number, done?: () => void) => void;
  put: (what: Understood, title: string, done: () => void) => void;
  remove: (item: Item, done: () => void) => void;
  sourceOf: (item: Item) => string | undefined;
  /** The calendars from elsewhere, opened. Absent when that part is off. */
  others?: () => ReactNode;
  /** A form is open. The card then steps aside. */
  editing: boolean;
  /** The forms of the planner. */
  children: ReactNode;
};

export default function Look(p: LookProps) {
  const { cal, mode, phone, day, today, now, dates, items, busy } = p;
  const root = useRef<HTMLDivElement>(null);
  const [opened, openCard] = useState<string>();
  const [panel, show] = useState<"others" | "tasks" | "quiet">();
  const [chosen, choose] = useState(() => readKinds(p.uid));
  const [answered, answer] = useState<ReadonlySet<string>>(new Set());
  const kind = (item: Item): Kind | undefined => (item.id.startsWith("feed:") ? undefined : kindOf(item.title, chosen[item.id]));
  const entries = new Map(dates.map((date) => [date, itemsOn(cal, date, items)]));
  // The hours grow with the letters, so an event always has room for its name.
  const [letters, measure] = useState(1);
  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    const read = () => {
      // Without a place in the document there are no letters to measure. They are measured when it has one.
      const size = Number.parseFloat(getComputedStyle(box).fontSize) / 17;
      if (size > 0) measure(Math.min(2.2, Math.max(1, Math.round(size * 20) / 20)));
    };
    read();
    const size = new ResizeObserver(read);
    size.observe(box);
    return () => size.disconnect();
  }, []);
  const scale = 1.2 * letters;
  const list = mode === "List" || (mode === "Week" && phone);
  const drag = useShift({ cal, scale, root, move: (item, at, length) => p.move(item, at, length), place: p.plan });
  const clash = mode === "Month" ? undefined : findClash(cal, dates, items, now, answered);
  const card = opened ? items.find((item) => item.id === opened) : undefined;

  const things = [...entries.values()].reduce((sum, all) => sum + all.length, 0);
  // Free hours between eight in the morning and ten at night, from now on.
  const free = mode !== "Day" ? 0 : gaps(cal, day, (entries.get(day) ?? []).filter((item) => !item.startDate)).reduce((sum, gap) => {
    let from: number, to: number;
    try { from = Math.max(gap.start, cal.at(day, "08:00"), now); to = Math.min(gap.end, cal.at(day, "22:00")); } catch { return sum; }
    return sum + Math.max(0, to - from);
  }, 0) / 60 / minute;
  const hours = Math.floor(free);
  const spoken = mode === "Month" ? count([...entries.entries()].filter(([date, all]) => date.startsWith(day.slice(0, 7)) && date >= today && !all.length).length, "free day is left this month.", "free days are left this month.")
    : things === 0 ? (mode === "Day" ? "Nothing planned. That is fine too." : "Nothing planned here yet.")
    : mode === "Day" && hours > 0 ? count(hours, "free hour", "free hours") + (day === today ? " left today." : " on this day.")
    : "Nothing overlaps. Tell me what is on, and I put it in.";
  const summary = mode === "Month" || things === 0 ? "" : count(things, "thing", "things") + (hours > 0 ? ", " + count(hours, "free hour", "free hours") : "");
  const title = titleOf(mode, dates, day, today);
  const went = mode === "Month" ? day.slice(0, 7) !== today.slice(0, 7) : !dates.includes(today);
  const shownMode = mode === "List" ? undefined : mode;
  const openDay = (date: string) => { p.choose(date); p.view("Day"); };
  const open = (item: Item) => openCard(item.id);
  const add = (date: string, at?: number) => p.event(null, date, at);
  const tasks = p.tasks ?? [];
  const empty = things === 0 && !p.failed && p.ready;
  const taskList = (
    <>
      {tasks.length > 0 ? (
        <>
          <ul className="cal-loose">{tasks.map((task) => (
            <li key={task._id}><button type="button" {...drag.bind({ task }, () => { show(undefined); p.plan(task, day < today ? today : day); })} aria-label={"Find a place for " + task.title}>
              <GripVertical aria-hidden="true" size={17} /><bdi>{task.title}</bdi>{p.cal.dueDay(task) ? <small><bdi>{shortDay(task, today, p.cal)}</bdi></small> : task.timeEstimate ? <small><bdi>{task.timeEstimate} min</bdi></small> : null}
            </button></li>
          ))}</ul>
          <p className="cal-note">{phone ? "Press one to find a free time for it." : "Drag one into the day, or press it to find a free time."}</p>
        </>
      ) : <p className="cal-note">{p.tasks ? "Nothing is waiting here." : "Your tasks are on their way."}</p>}
    </>
  );
  return (
    <div ref={root} className="cal-new" data-view={mode} data-phone={phone || undefined} data-moving={!!drag.ghost || undefined} aria-busy={busy || undefined}>
      <p id="cal-how" hidden>Press to open. Shift and the arrow keys move it, Alt with up or down makes it shorter or longer.</p>
      <div className="cal-top">
        <h2 className="look-title"><DayPicker label="Go to a day" value={day} now={today} weekStart={p.first} onChange={p.choose}>
          <button type="button" className="cal-title" aria-label={title + ". Choose another day"}><span>{title}</span><ChevronDown aria-hidden="true" size={22} /></button>
        </DayPicker></h2>
        <div className="cal-steps">
          <button type="button" aria-label={mode === "Month" ? "Month before" : mode === "Day" ? "Day before" : "Earlier days"} onClick={() => p.step(-1)}><ChevronLeft aria-hidden="true" size={22} /></button>
          <button type="button" aria-label={mode === "Month" ? "Month after" : mode === "Day" ? "Day after" : "Later days"} onClick={() => p.step(1)}><ChevronRight aria-hidden="true" size={22} /></button>
          {went && <button type="button" onClick={() => p.choose(today)}>Today</button>}
        </div>
        <Segment glass label="Calendar view" value={shownMode ?? ("" as Mode)} onChange={p.view} options={[["Day", "Day"], ["3 days", "3 days"], ["Week", "Week"], ["Month", "Month"]] as const} />
      </div>
      <Talk cal={cal} now={now} shown={day} items={items} calm={spoken} clash={clash} busy={busy} put={p.put} move={p.move}
        change={(what, title) => p.event(null, what.day, what.startsAtMs ?? undefined, { what, title })} answer={(key) => answer((all) => new Set(all).add(key))} />
      <section className="cal-sheet" aria-label={title}>
        <div className="cal-line">
          {summary && <p className="cal-sum"><bdi>{summary}</bdi></p>}
          <ul className="cal-key" aria-label="Colours">{kinds.map((one) => { const Sign = signs[one]; return <li key={one} data-kind={one}><Sign aria-hidden="true" size={15} />{kindWords[one]}</li>; })}</ul>
          <div className="cal-tools cal-acts">
            {p.others && <Quiet onClick={() => show("others")}>My other calendars</Quiet>}
            {!phone && mode !== "Day" && <Quiet onClick={() => show("tasks")}><bdi>Not planned yet{tasks.length ? " · " + tasks.length : ""}</bdi></Quiet>}
          </div>
          <Menu label="More for the calendar" items={[
            ...(phone ? [{ label: "Not planned yet" + (tasks.length ? " · " + tasks.length : ""), icon: <ListTodo />, onSelect: () => show("tasks") }] : []),
            mode === "List" ? { label: "Show as hours", icon: <CalendarRange />, onSelect: () => p.view("Day") } : { label: "Show 7 days as a list", icon: <Rows3 />, onSelect: () => p.view("List") },
            { label: "Keep time for yourself", icon: <SquarePlus />, onSelect: () => p.block(day) },
            { label: "Quiet times", icon: <Moon />, onSelect: () => show("quiet") },
          ]} />
          <Lit size="small" className="cal-add" aria-label="New event" disabled={busy} onClick={() => add(mode === "Day" || mode === "Month" || !dates.includes(today) ? day : today)}><Plus aria-hidden="true" size={19} />New</Lit>
        </div>
        {(p.failed || p.outsideFailed || p.earlier) && <div className="cal-trouble" role="alert">
          {p.failed ? <><span>I couldn’t check for changes. This is what I know so far.</span><Choice onClick={p.retry}>Try again</Choice></>
            : p.earlier ? <><span>An earlier change did not work: {p.earlier}</span><Choice onClick={p.dismissEarlier}>All right</Choice></>
            : <><span>Your other calendars did not answer. Your own events are all here.</span><Choice onClick={p.retry}>Try again</Choice></>}
        </div>}
        {!p.ready && !p.failed && <output className="cal-wait">Checking for changes…</output>}
        <div className="cal-body">
          {list ? <DayList {...{ dates, entries, cal, today, kind, open }} pick={openDay} add={(date) => add(date)} />
            : mode === "Month" ? <MonthDays {...{ dates, entries, cal, today, kind, open, day, drag, phone }} pick={openDay} go={p.choose} />
            : <Grid key={mode + dates[0]} {...{ dates, entries, cal, phone, scale, letters, today, now, busy, ready: p.ready, drag, kind, open, add }} quiet={p.quiet} most={mode === "Day" ? (phone ? 3 : 4) : mode === "3 days" && !phone ? 3 : 2} pick={openDay} more={(date) => { p.choose(date); p.view(mode === "Day" ? "List" : "Day"); }} />}
          {empty && mode === "Day" && (
            <div className="cal-empty"><h3 className="look-title">An open day</h3><p>Nothing has to be here.</p><Choice lead onClick={() => add(day)}><CalendarPlus aria-hidden="true" size={18} />Put something in</Choice></div>
          )}
          {mode === "Day" && !phone && <aside className="cal-aside"><h3 className="look-title">Loose things</h3>{taskList}</aside>}
        </div>
        {p.message && !card && !p.editing && <Notice className="cal-told" undo={p.undo} busy={busy} close={p.hush}>{p.message}</Notice>}
      </section>
      {card && !p.editing && (
        <EventCard item={card} cal={cal} kind={kind(card)} source={card.id.startsWith("feed:") ? p.sourceOf(card) ?? "another calendar" : undefined} busy={busy} message={p.message} undo={p.undo}
          move={(item, at, length) => p.move(item, at, length)} pickKind={(next) => choose(keepKind(p.uid, card.id, next))} exact={() => p.exact(card)}
          edit={card.localDate ? undefined : () => { openCard(undefined); p.event(card); }} plan={card.localDate ? () => p.openPlan(card) : undefined}
          remove={card.localDate ? undefined : () => p.remove(card, () => openCard(undefined))} close={() => { openCard(undefined); p.hush(); }} />
      )}
      {panel === "others" && p.others && <Sheet label="My other calendars" close={() => show(undefined)}><div className="cal-others">{p.others()}</div></Sheet>}
      {panel === "tasks" && <Sheet label="Not planned yet" close={() => show(undefined)}>{taskList}</Sheet>}
      {panel === "quiet" && <Manage close={() => show(undefined)} />}
      {p.children}
    </div>
  );
}
