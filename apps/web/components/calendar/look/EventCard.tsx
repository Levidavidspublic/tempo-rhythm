import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Clock3, MapPin, Minus, Plus } from "lucide-react";
import { Choice, Lit, Notice, Quiet } from "@/components/look";
import { duration, minute, type Clock, type Item } from "@/lib/calendar/schedule";
import { type Kind, kinds, kindWords } from "@/lib/calendar/kinds";
import { splitPlace } from "@/lib/calendar/sentence";
import { shift } from "@/lib/insforge/flow/dates";
import { words } from "@/lib/time/words";
import { Sheet } from "../../flow/ui";
import { signs } from "./Chip";
import { nextDay } from "./useShift";

const day = (date: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(date));
export function sayWhen(item: Item, cal: Clock) {
  const clock = words(cal.timeZone);
  if (item.startsAtMs == null) {
    const last = item.endDate ? shift(item.endDate, -1) : item.startDate!;
    return day(item.startDate!) + (last > item.startDate! ? " to " + day(last) : "") + ", all day";
  }
  const until = item.startsAtMs + duration(item) * minute;
  const [from, to] = [cal.date(item.startsAtMs), cal.date(until)];
  return day(from) + ", " + clock.time(item.startsAtMs) + " to " + (from === to ? "" : day(to) + ", ") + clock.time(until);
}

/** One event, opened. Small steps are one press each and can be taken back. */
export function EventCard({ item, cal, kind, source, busy, message, undo, move, pickKind, exact, edit, remove, plan, close }: {
  item: Item;
  cal: Clock;
  kind?: Kind;
  /** The name of a calendar that can only be read. */
  source?: string;
  busy: boolean;
  message: string;
  undo?: () => void;
  move: (item: Item, at: number, length: number) => void;
  pickKind: (kind: Kind | "none") => void;
  exact: () => void;
  edit?: () => void;
  remove?: () => void;
  plan?: () => void;
  close: () => void;
}) {
  const { name, place } = splitPlace(item.title);
  const start = item.startsAtMs;
  const length = duration(item);
  const step = (label: string, Sign: typeof ArrowUp, at: number | undefined, next = length) => (
    <Choice aria-label={label} disabled={at === undefined || next < (item.localDate ? 5 : 15) || (!!item.localDate && next > 720)} onClick={() => at !== undefined && move(item, at, next)}><Sign aria-hidden="true" size={17} /><bdi>{label}</bdi></Choice>
  );
  return (
    <Sheet close={close} label="Event">
      <div className="cal-card" data-kind={kind}>
        <h3 className="look-title" dir="auto">{name}</h3>
        <p><Clock3 aria-hidden="true" size={19} /><bdi>{sayWhen(item, cal)}</bdi></p>
        {place && <p><MapPin aria-hidden="true" size={19} /><bdi>{place}</bdi></p>}
        {source ? <p className="cal-note">From <bdi>{source}</bdi>. Tempo can only read it, so it can be changed there and not here.</p> : (
          <>
            {item.localDate && <p className="cal-note">This is time you kept in your day plan.</p>}
            {start != null && (
              <div className="cal-nudge">
                <h4>Move it</h4>
                <div className="look-choices">
                  {step("15 min earlier", ArrowUp, start - 15 * minute)}{step("15 min later", ArrowDown, start + 15 * minute)}
                  {step("Day before", ArrowLeft, nextDay(cal, start, -1))}{step("Day after", ArrowRight, nextDay(cal, start, 1))}
                </div>
                <h4><bdi>How long: {length < 60 ? length + " min" : Math.floor(length / 60) + " h" + (length % 60 ? " " + (length % 60) + " min" : "")}</bdi></h4>
                <div className="look-choices">{step("15 min shorter", Minus, start, length - 15)}{step("15 min longer", Plus, start, length + 15)}<Quiet onClick={exact}>Choose a day and time</Quiet></div>
              </div>
            )}
            <div className="cal-kinds">
              <h4>What is it about</h4>
              <div className="look-choices">
                {kinds.map((one) => { const Sign = signs[one]; return <Choice key={one} pressed={kind === one} onClick={() => pickKind(kind === one ? "none" : one)}><Sign aria-hidden="true" size={17} />{kindWords[one]}</Choice>; })}
              </div>
            </div>
          </>
        )}
        {/* Always the same height, so no button moves away under a finger when the notice comes. */}
        {!source && <div className="cal-step-told">{message ? <Notice undo={undo} busy={busy}>{message}</Notice> : <p className="cal-note">Every step can be taken back.</p>}</div>}
        {!source && (
          <div className="cal-do">
            {edit && <Lit size="small" onClick={edit}>Change</Lit>}
            {plan && <Lit size="small" onClick={plan}>Open in Plan</Lit>}
            {remove && <Quiet danger busy={busy} onClick={remove}>Remove</Quiet>}
          </div>
        )}
      </div>
    </Sheet>
  );
}
