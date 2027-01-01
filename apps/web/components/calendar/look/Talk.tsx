import { useEffect, useRef, useState } from "react";
import { Bubble, Choice, Face, MessageBox } from "@/components/look";
import { useHelpGate } from "@/components/coach-crisis/Help";
import type { Clash } from "@/lib/calendar/advice";
import { itemsOn, minute, duration, type Clock, type Item } from "@/lib/calendar/schedule";
import { splitPlace, type Understood, understand, withPlace } from "@/lib/calendar/sentence";
import { shift } from "@/lib/insforge/flow/dates";
import { words } from "@/lib/time/words";
import { HelpFirst } from "../../flow/HelpFirst";
import { usePlannerText } from "../../flow/Pages";

const figure = "Tavi";
const day = (date: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(date));
/** The event somebody means by "the dentist": the next one whose name holds these words. */
export function named(items: Item[], words: string, now: number) {
  const wanted = words.toLowerCase();
  const all = items.filter((item) => item.startsAtMs != null && !/^(?:feed|quiet):/.test(item.id) && item.title.toLowerCase().includes(wanted)).sort((a, b) => a.startsAtMs! - b.startsAtMs!);
  return wanted ? all.find((item) => item.startsAtMs! >= now) ?? all.at(-1) : undefined;
}

/** What the figure says, and the one box in which a sentence becomes an event. Nothing is written before a yes. */
export function Talk({ cal, now, shown, items, calm, clash, busy, put, move, change, answer }: {
  cal: Clock;
  now: number;
  /** The day on the screen. */
  shown: string;
  items: Item[];
  /** One true sentence about the days on the screen. */
  calm: string;
  clash?: Clash;
  busy: boolean;
  put: (what: Understood, title: string, done: () => void) => void;
  move: (item: Item, at: number, length: number, done?: () => void) => void;
  change: (what: Understood, title: string) => void;
  answer: (key: string) => void;
}) {
  const text = usePlannerText("calendar-sentence");
  const gate = useHelpGate();
  const [asked, ask] = useState(false);
  const yes = useRef<HTMLDivElement>(null);
  const said = text.title.value;
  const clock = words(cal.timeZone);
  // Words of danger are never read as an appointment. Help stands there instead.
  const danger = said.trim() ? gate.read("", [said], said) : null;
  const what = said.trim() && !danger ? understand(said, cal, now, shown) : undefined;
  const clear = () => { text.clear(); ask(false); };
  // Only the words that were written are taken away, never what somebody typed in the meantime.
  const sent = useRef("");
  const latest = useRef(said);
  useEffect(() => { latest.current = said; });
  const done = () => { if (latest.current === sent.current) clear(); };
  useEffect(() => {
    if (asked) yes.current?.querySelector<HTMLElement>("button")?.focus();
  }, [asked]);

  let line: React.ReactNode;
  let answers: React.ReactNode;
  const target = what?.move ? named(items, what.move, now) : undefined;
  if (what?.move && target && !what.skipped && (what.said.day || what.said.time)) {
    // Without a day it stays on its day, without an hour it keeps its hour.
    let at: number | undefined;
    try {
      const from = target.startsAtMs!;
      at = cal.at(what.said.day ? what.day : cal.date(from), what.startsAtMs == null ? cal.time(from) : cal.time(what.startsAtMs));
    } catch { /* That clock time does not exist on that day. */ }
    const length = what.said.length && what.endsAtMs != null && what.startsAtMs != null ? (what.endsAtMs - what.startsAtMs) / minute : duration(target);
    line = at === undefined ? "That time does not exist on this day. Try another one." : <>Move <bdi>{splitPlace(target.title).name}</bdi> to {day(cal.date(at))}, {clock.time(at)}?</>;
    const to = at;
    answers = to !== undefined && <><Choice lead busy={busy} onClick={() => { sent.current = said; move(target, to, length, done); }}>Yes, move it</Choice><Choice onClick={clear}>No</Choice></>;
  } else if (what?.move) {
    line = target ? "Where should it go? Say a day or a time." : <>I can’t see “<bdi>{what.move}</bdi>” here. Is it on another day?</>;
  } else if (what) {
    const title = withPlace(what.title, what.place);
    const when = what.startsAtMs == null
      ? day(what.day) + (what.days > 1 ? " to " + day(shift(what.day, what.days - 1)) : "") + ", all day"
      : day(what.day) + ", " + clock.time(what.startsAtMs) + " to " + clock.time(what.endsAtMs!) + (cal.date(what.endsAtMs!) > what.day ? " the next day" : "");
    const beside = what.startsAtMs == null ? undefined : itemsOn(cal, what.day, items).find((item) => item.startsAtMs != null && !item.id.startsWith("quiet:") && item.status !== "skipped" && item.startsAtMs < what.endsAtMs! && item.startsAtMs + duration(item) * minute > what.startsAtMs!);
    if (what.skipped) line = "That time does not exist on this day. Try another one.";
    // Nothing is put on a whole day when somebody meant an hour.
    else if (what.unsure) {
      line = <><b dir="auto"><bdi>{what.title || "That"}</bdi></b>, {day(what.day)}. What time? Write it behind the words, like “at 6 pm”.</>;
      answers = <Choice onClick={() => change(what, title)}>Choose a time</Choice>;
    }
    else if (!what.title) line = <><b>{when}.</b> What is it called?</>;
    else {
      line = <><b dir="auto"><bdi>{what.title}</bdi></b>{what.place && <>, <bdi>{what.place}</bdi></>}. {when}.{beside && <> <bdi>{splitPlace(beside.title).name}</bdi> is there too.</>}</>;
      answers = <><Choice lead busy={busy} onClick={() => { sent.current = said; put(what, title, done); }}>Yes, put it in</Choice><Choice onClick={() => change(what, title)}>Change</Choice></>;
    }
  } else if (!danger && !said.trim() && clash) {
    const { move: item, other, to, key } = clash;
    const [a, b] = [splitPlace(other.title).name, splitPlace(item.title).name];
    line = to === undefined ? <><bdi>{a}</bdi> and <bdi>{b}</bdi> are at the same time.</> : <><bdi>{b}</bdi> overlaps <bdi>{a}</bdi>. Move it to {clock.time(to)}?</>;
    answers = to === undefined ? <Choice onClick={() => answer(key)}>That’s fine</Choice>
      : <><Choice lead busy={busy} onClick={() => move(item, to, duration(item))}>Yes, move it</Choice><Choice onClick={() => answer(key)}>No</Choice></>;
  }
  return (
    <div className="cal-talk" data-calm={!line || undefined}>
      <Face name={figure} size={64} />
      {/* biome-ignore lint/a11y/useSemanticElements: an output cannot hold the two answers */}
      <div className="cal-says" ref={yes} role="status" aria-live="polite">
        {!danger && <Bubble name={figure} face={false} answers={answers || undefined}>{line ?? calm}</Bubble>}
      </div>
      <HelpFirst as="div" className="cal-say" goal={said}>
        <MessageBox glass label="Tell Tempo what is on" placeholder="Dentist Tuesday at 3" value={said} busy={busy}
          onChange={(next) => { ask(false); text.write(next.replace(/\n/g, " "), ""); }} onSend={() => ask(true)}
          onKeyDownCapture={(event) => {
            // One sentence: Enter asks, and the answer is one press away.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !(event.target instanceof HTMLTextAreaElement)) return;
            event.preventDefault();
            event.currentTarget.requestSubmit();
          }} />
      </HelpFirst>
    </div>
  );
}
