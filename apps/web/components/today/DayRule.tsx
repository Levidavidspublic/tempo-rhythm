import { ChevronsUpDown } from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { reason } from "@/lib/insforge/flow/contract";
import { type calendar } from "@/lib/insforge/flow/dates";
import { words } from "@/lib/time/words";
import { Button, Field, Form, useFlow, value } from "../flow/ui";
import { Fold, Struck } from "./TaskLine";
import { type Part, ruleDay, type RuleItem } from "./rule";

type Cal = ReturnType<typeof calendar>;
type Move = (item: RuleItem, startsAtMs: number) => Promise<unknown>;

const MINUTE = 60000;
/** A length of the rule. It grows with the text. */
const long = (n: number) => `calc(var(--rule-unit) * ${n.toFixed(2)})`;
/** "10:00", or "10 AM" where the clock has twelve hours. */
const hourName = (time: string) => time.replace(/:00(?= ?[AP]M)/i, "");
const lasts = (ms: number) => {
  const all = Math.round(ms / MINUTE);
  const h = Math.floor(all / 60);
  const m = all % 60;
  return [h && `${h} ${h === 1 ? "hour" : "hours"}`, m && `${m} min`].filter(Boolean).join(" ");
};

function useClock() {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const narrow = "(max-width: 1179px)";
const watch = (change: () => void) => {
  const media = matchMedia(narrow);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
};
/** One column: a phone, a tablet, or a small window. */
export const useOneColumn = () =>
  useSyncExternalStore(watch, () => matchMedia(narrow).matches, () => false);

/** Gives the focus back to the handle, also when a save has it switched off, or it moved to another part of the day. */
function backTo(id: string) {
  const go = () => {
    const now = document.activeElement;
    if (now && now !== document.body && !now.matches(":disabled")) return true;
    const handle = document.querySelector<HTMLElement>(`[data-move-id="${id}"] .rule-handle`);
    if (!handle || handle.matches(":disabled")) return false;
    handle.focus();
    return true;
  };
  const fields = document.querySelector(".tf .content > fieldset");
  if (go() || !fields) return;
  const watch = new MutationObserver(() => go() && watch.disconnect());
  watch.observe(fields, { attributeFilter: ["disabled"] });
}

/** Moves one thing: drag by quarter hours, or press it (or Enter) and type the time. */
function MoveHandle({ item, cal, move, lift, done, failed }: {
  item: RuleItem;
  cal: Cal;
  move: Move;
  lift: (minutes: number) => void;
  done: () => void;
  failed: (stale: boolean) => void;
}) {
  const { run } = useFlow();
  const handle = useRef<HTMLButtonElement>(null);
  const origin = useRef<number | null>(null);
  const [editing, edit] = useState(false);
  function minutesOf(y: number) {
    const part = handle.current?.closest<HTMLElement>("[data-rule]");
    if (origin.current === null) return 0;
    // Outside the drawn rule, for example in "Earlier today", an hour is 72 pixels long.
    const hour = part ? (part.offsetHeight / Number(part.dataset.long)) * Number(part.dataset.hour) : 72;
    return Math.round(((y - origin.current) / hour) * 4) * 15;
  }
  const send = (start: number) =>
    move(item, start).catch((error) => {
      lift(0);
      failed(reason(error) === "stale");
      throw error;
    });
  function finish() {
    edit(false);
    done();
  }
  function cancel() {
    origin.current = null;
    lift(0);
  }
  return (
    <Popover open={editing} onOpenChange={edit}>
      <PopoverAnchor asChild>
        <Button
          ref={handle}
          aria-label={"Move " + item.title}
          aria-expanded={editing}
          className="quiet-button day-handle rule-handle"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            origin.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (origin.current !== null && e.isPrimary) lift(minutesOf(e.clientY));
          }}
          onPointerCancel={cancel}
          onKeyDown={(e) => {
            if (e.key === "Escape" && origin.current !== null) cancel();
          }}
          onPointerUp={(e) => {
            if (origin.current === null || !e.isPrimary) return;
            const minutes = minutesOf(e.clientY);
            origin.current = null;
            if (minutes) run(() => send(item.start + minutes * MINUTE), finish);
            else {
              lift(0);
              edit(!editing);
            }
          }}
          onClick={(e) => {
            if (!e.detail) edit(!editing);
          }}
        >
          <ChevronsUpDown size={17} aria-hidden="true" />
        </Button>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        aria-label={"Move " + item.title}
        // Pressing the handle again closes it by itself.
        onInteractOutside={(e) => {
          if (handle.current?.contains(e.target as Node)) e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          backTo(item.id);
        }}
      >
        <Form
          label="Move time"
          after={finish}
          submit={async (data) => send(cal.at(cal.date(item.start), value(data, "start")))}
        >
          <Field type="time" name="start" required label="New start" defaultValue={cal.time(item.start)} />
        </Form>
      </PopoverContent>
    </Popover>
  );
}

function Item({ item, cal, open, move, report, line, brief, style, className = "" }: {
  item: RuleItem & { now?: boolean; over?: boolean; cut?: boolean };
  cal: Cal;
  open: (item: RuleItem) => void;
  move?: Move;
  report: (what: "moved" | "stale" | null) => void;
  /** Room for one line of words only. */
  line: boolean;
  /** No room to say where it comes from: only a screen reader says it. */
  brief?: boolean;
  style?: (minutes: number) => CSSProperties;
  className?: string;
}) {
  // The place under the pointer holds until the saved time arrives, so nothing jumps back in between.
  const [lifted, lift] = useState({ start: item.start, minutes: 0 });
  const minutes = lifted.start === item.start ? lifted.minutes : 0;
  const dates = words(cal.timeZone);
  const start = item.start + minutes * MINUTE;
  const range = dates.range(start, item.end + minutes * MINUTE);
  const state =
    item.status === "done" ? "Done" : item.status === "skipped" ? "Skipped" : item.now ? "now" : item.over ? "over" : null;
  const source = item.kind === "event" ? "from your calendar" : null;
  const seen = brief ? state : [state, source].filter(Boolean).join(" · ");
  const said = [state, source].filter(Boolean).join(" · ") || "Planned";
  const today = range.startsWith("today ");
  return (
    <div
      className={"rule-item " + className}
      data-move-id={item.id}
      data-kind={item.rest ? "rest" : item.kind}
      data-state={state ?? "planned"}
      data-line={line}
      data-cut={item.cut}
      data-lifted={minutes !== 0}
      style={style?.(minutes)}
    >
      <Button className="text rule-open" onClick={() => open(item)}>
        <Struck done={item.status === "done"}><bdi>{item.title}</bdi></Struck>{" "}
        <small>
          {/* The rule shows the time by its place. A screen reader always gets the whole time. */}
          <span className={line && !minutes ? "sr-only" : undefined}>
            {today && <span className="sr-only">today </span>}
            {today ? range.slice(6) : range}
          </span>
          {seen && !line && <span aria-hidden="true"> · {seen}</span>}
          <span className="sr-only"> · {said}</span>
          {line && !minutes && <span aria-hidden="true">{state ?? dates.time(start)}</span>}
        </small>
      </Button>
      {move && (
        <MoveHandle
          item={item}
          cal={cal}
          move={move}
          lift={(m) => {
            if (m) report(null);
            lift({ start: item.start, minutes: m });
          }}
          done={() => report("moved")}
          failed={(stale) => report(stale ? "stale" : null)}
        />
      )}
    </div>
  );
}

function RulePart({ part, cal, live, item }: {
  part: Part;
  cal: Cal;
  live: boolean;
  item: (placed: Part["placed"][number]) => ReactNode;
}) {
  const dates = words(cal.timeZone);
  const freeUntil = (ms: number) => (
    <div className="rule-free rule-empty">
      Free until {part.name === "Evening" && ms === part.end ? "the end of the day" : dates.time(ms)}
    </div>
  );
  if (part.name && !part.placed.length) return live ? freeUntil(part.end) : <div className="rule-free rule-empty">Free</div>;
  return (
    <>
    {part.freeBefore !== undefined && freeUntil(part.freeBefore)}
    <div className="rule" data-rule data-long={part.height} data-hour={part.scale} style={{ height: long(part.height) }}>
      <div aria-hidden="true">
        <span className="rule-wood" />
        {part.marks.map((mark) => (
          <span key={mark.at} className="rule-mark" data-hour={mark.hour} style={{ top: long(mark.top) }}>
            {mark.hour && <b>{hourName(dates.time(mark.at))}</b>}
          </span>
        ))}
        {part.placed.map((p) => (
          <span key={p.id} className="rule-inlay" style={{ top: long(p.from), height: long(Math.max(2, p.long)) }} />
        ))}
      </div>
      {part.free.map((f) => (
        <div key={f.start} className="rule-free" style={{ top: long(f.top), height: long(f.height) }}>
          Free <small>{lasts(f.end - f.start)}</small>
        </div>
      ))}
      {part.placed.map(item)}
      {part.now !== undefined && (
        <div className="rule-now" style={{ top: long(part.now) }}>
          <i aria-hidden="true" />
          <span className="sr-only">This is now</span>
        </div>
      )}
    </div>
    {part.freeAfter !== undefined &&
      (part.name === "Evening" ? <div className="rule-free rule-empty">Free until the end of the day</div> : freeUntil(part.freeAfter))}
    </>
  );
}

/**
 * One day on a wooden rule. The length of a block is its time, and the red weight is now.
 * Today uses it, and a day view of the calendar can: give it a day, a clock and what is on that day.
 */
export function DayRule({ day, cal, items, open, move, inParts }: {
  day: string;
  cal: Cal;
  items: RuleItem[];
  open: (item: RuleItem) => void;
  /** Without it nothing can be moved, as in practice. */
  move?: Move;
  /** Morning, afternoon and evening. By default only where there is one column. */
  inParts?: boolean;
}) {
  const { failure } = useFlow();
  const now = useClock();
  const [since] = useState(Date.now);
  const [told, report] = useState<"moved" | "stale" | null>(null);
  const column = useOneColumn();
  const split = inParts ?? column;
  const { parts, earlier } = ruleDay({ cal, day, items, now, since, inParts: split });
  const live = cal.date(since) === day;
  const shared = { cal, open, move, report };
  return (
    <div className="rule-day" data-parts={split}>
      {move && items.length > 0 && (
        <small className="rule-hint">
          Drag <ChevronsUpDown size={14} aria-hidden="true" /><span className="sr-only">Move</span> by 15 minutes, or tap it to choose a time.
        </small>
      )}
      {told === "stale" && failure === "stale" && (
        <p role="alert">The time changed in another tab. Reload to see the new time.</p>
      )}
      {told === "moved" && !failure && <output>Time moved.</output>}
      {earlier.length > 0 && (
        <Fold label="Earlier today">
          {earlier.map((e) => (
            <Item key={e.id} item={{ ...e, over: true }} line={false} className="rule-earlier" {...shared} />
          ))}
        </Fold>
      )}
      <div className="rule-parts">
        {parts.map((part) => (
          <div key={part.name ?? "day"} className="rule-part">
            {part.name && <h3>{part.name}</h3>}
            <RulePart
              part={part}
              cal={cal}
              live={live}
              item={(p) => (
                <Item
                  key={p.id}
                  item={p}
                  line={p.height < 50}
                  brief={p.height < 72 || p.lanes > 1}
                  style={(minutes) => ({
                    top: long(p.top + (minutes / 60) * part.scale),
                    height: long(p.height),
                    "--lane": p.lane,
                    "--lanes": p.lanes,
                  }) as CSSProperties}
                  {...shared}
                />
              )}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
