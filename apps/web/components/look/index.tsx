"use client";

// The parts of the new look, in one place. A screen puts parts together and never draws one itself.
// Values: packages/ui/src/theme/look.css. Drawing: look.css beside this file. All states: Bench.tsx.
import { dropSecondTap, secondTap } from "./tap";
import { ArrowUp, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Ellipsis, Square, X } from "lucide-react";
import { Popover as PopoverPart } from "radix-ui";
import {
  type ComponentProps,
  type ElementType,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { Ear, EarLine } from "@/components/ear/Ear";
import { portalHome } from "@/components/ui/portal";
import { Slider } from "@/components/ui/slider";
import { Switch as SwitchPart } from "@/components/ui/switch";
import { portrait } from "../flow/glass/portraits";
import { daysOf, inMonth, readTime, shiftDay, shiftMonth, sayDay, times, today } from "./days";
import { WaveArt } from "./WaveArt";

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** The direction this part stands in, for the packages that want to be told. */
function useDirection(ref: RefObject<HTMLElement | null>) {
  const [dir, set] = useState<"ltr" | "rtl">("ltr");
  // biome-ignore lint/correctness/useExhaustiveDependencies: a page can turn without drawing its parts again, so look each time
  useLayoutEffect(() => {
    if (ref.current) set(getComputedStyle(ref.current).direction === "rtl" ? "rtl" : "ltr");
  });
  return dir;
}

/* ---- Surfaces ---- */

type Surface = ComponentProps<"section"> & { as?: ElementType };
/** What is read. Solid, never see-through. `reach`: open at the foot, to the end of the page. */
export function Paper({ as: Tag = "section", reach, className, ...props }: Surface & { reach?: boolean }) {
  return <Tag className={join("look-paper", className)} data-reach={reach || undefined} {...props} />;
}
/** Only what floats over the print or over other things. */
export function Glass({ as: Tag = "section", className, ...props }: Surface) {
  return <Tag className={join("look-glass", className)} {...props} />;
}
/** A white card on paper, for boards. */
export function CardPaper({ as: Tag = "section", className, ...props }: Surface) {
  return <Tag className={join("look-card", className)} {...props} />;
}

/** One for each screen: the print gradient, real waves at the side, a white title and the lit button. */
export function Hero({ note, title, say, face, children, level = 2, small, className, ...props }: Omit<ComponentProps<"section">, "title"> & {
  /** One short line above the title. */
  note?: ReactNode;
  title: ReactNode;
  /** What the figure says. Needs `face`. */
  say?: ReactNode;
  /** The name of a figure. */
  face?: string;
  level?: 1 | 2 | 3;
  small?: boolean;
  /** The lit button first, then at most two quiet ones. */
  children?: ReactNode;
}) {
  const Title = `h${level}` as "h2";
  return (
    <section className={join("look-hero", className)} data-small={small || undefined} {...props}>
      <WaveArt />
      <div className="look-hero-words">
        {note && <p>{note}</p>}
        <Title className="look-title" dir="auto">{title}</Title>
      </div>
      {face && (
        <div className="look-hero-face">
          {say && <p dir="auto">{say}</p>}
          <Face name={face} size={112} />
        </div>
      )}
      {children && <div className="look-hero-go">{children}</div>}
    </section>
  );
}

/* ---- What is pressed ---- */

type Press = ComponentProps<"button"> & {
  /** Keeps its width, says so to a screen reader and takes no second press. */
  busy?: boolean;
};
function Pressable({ busy, disabled, onClick, children, type = "button", ...props }: Press) {
  return (
    <button
      type={type}
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault();
        else onClick?.(event);
      }}
      {...props}
    >
      {children}
      {busy && <i className="look-busy" aria-hidden="true"><b /><b /><b /></i>}
    </button>
  );
}
/** The one action of a screen. White on the hero, indigo on paper. Never two in sight. */
export function Lit({ className, size, ...props }: Press & { size?: "small" }) {
  return <Pressable className={join("look-lit", className)} data-size={size} {...props} />;
}
/** Everything else that is pressed: words, or an icon with `aria-label`. No box. */
export function Quiet({ className, danger, ...props }: Press & { danger?: boolean }) {
  return <Pressable className={join("look-quiet", className)} data-danger={danger || undefined} {...props} />;
}
/** A small white pill, for a short answer or a choice. With `pressed` it stays chosen. */
export function Choice({ className, pressed, lead, ...props }: Press & { pressed?: boolean; lead?: boolean }) {
  return <Pressable className={join("look-choice", className)} aria-pressed={pressed} data-lead={lead || undefined} {...props} />;
}
/** The round indigo button of a message box: send, or the microphone. */
export function Round({ className, ...props }: Press & { "aria-label": string }) {
  return <Pressable className={join("look-round", className)} {...props} />;
}

/* ---- Rows ---- */

export function Rows({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={join("look-rows", className)} {...props} />;
}
export type MenuItem = { label: ReactNode; icon?: ReactNode; onSelect: () => void; danger?: boolean; off?: boolean };
/** One line: a circle to tick, the words, a short note, and the rest behind three dots. */
export function Row({ title, name, done, onDone, onOpen, note, more, off, busy, children, className, ...props }: Omit<ComponentProps<"li">, "title"> & {
  title: ReactNode;
  /** The title as plain words, for a screen reader. Needed when `title` is not a string. */
  name?: string;
  done?: boolean;
  /** Without it there is no circle. */
  onDone?: (done: boolean) => void;
  onOpen?: () => void;
  note?: ReactNode;
  more?: MenuItem[];
  off?: boolean;
  busy?: boolean;
}) {
  const words = name ?? (typeof title === "string" ? title : "this");
  return (
    <li className={join("look-row", className)} data-done={done || undefined} aria-busy={busy || undefined} {...props}>
      {onDone && (
        // biome-ignore lint/a11y/useSemanticElements: a native box cannot be drawn as a ring with its own press area
        <button type="button" role="checkbox" aria-checked={!!done} aria-label={"Done: " + words} className="look-tick"
          disabled={off} aria-disabled={busy || undefined} onClick={(event) => { if (!secondTap(event) && !busy) onDone(!done); }}>
          <i>{done && <Check aria-hidden="true" size={15} strokeWidth={3} />}</i>
        </button>
      )}
      {onOpen ? (
        <button type="button" className="look-row-words" disabled={off} onClick={onOpen}><bdi>{title}</bdi></button>
      ) : <span className="look-row-words"><bdi>{title}</bdi></span>}
      {note && <span className="look-row-note">{note}</span>}
      {!!more?.length && <Menu label={"More for " + words} items={more} off={off} />}
      {children}
    </li>
  );
}

/* ---- Fields ---- */

type Named = {
  label: string;
  /** Read out, but not drawn. */
  hideLabel?: boolean;
  hint?: ReactNode;
  /** What is wrong, in one sentence. */
  error?: ReactNode;
};
function Frame({ id, label, hideLabel, hint, error, children }: Named & { id: string; children: ReactNode }) {
  return (
    <div className="look-field" data-wrong={error ? true : undefined}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : undefined}>{label}</label>
      {children}
      {(error || hint) && <p id={id + "-note"} role={error ? "alert" : undefined}>{error || hint}</p>}
    </div>
  );
}
const noted = (id: string, { hint, error }: Named) => ({
  "aria-describedby": hint || error ? id + "-note" : undefined,
  "aria-invalid": error ? true : undefined,
});
export function TextField({ label, hideLabel, hint, error, className, ...props }: Named & ComponentProps<"input">) {
  const own = useId();
  const id = props.id ?? own;
  const named = { label, hideLabel, hint, error };
  return (
    <Frame id={id} {...named}>
      <WritingInput dir="auto" autoComplete="off" {...noted(id, named)} {...props} id={id} className={join("look-input", className)} />
    </Frame>
  );
}
export function AreaField({ label, hideLabel, hint, error, className, ...props }: Named & ComponentProps<"textarea">) {
  const own = useId();
  const id = props.id ?? own;
  const named = { label, hideLabel, hint, error };
  return (
    <Frame id={id} {...named}>
      <WritingArea dir="auto" {...noted(id, named)} {...props} id={id} className={join("look-input", className)} />
    </Frame>
  );
}

type Picker = Named & {
  value: string;
  onChange: (value: string) => void;
  /** Also puts the value in the form it stands in. */
  name?: string;
  disabled?: boolean;
  /** "he" turns the words and the week. */
  locale?: string;
};
/** Floats beside its field, and under it on a phone. Escape closes it and gives the focus back. */
function Float({ children, label, ...props }: ComponentProps<typeof PopoverPart.Content> & { label: string }) {
  return (
    <PopoverPart.Portal container={portalHome()}>
      <PopoverPart.Content align="start" sideOffset={8} collisionPadding={12} aria-label={label} className="look-float" {...props}>
        {children}
      </PopoverPart.Content>
    </PopoverPart.Portal>
  );
}
/** A day, as "2027-01-03" in and out. Our own picker, never the browser's. */
export function DateField({ value, onChange, name, disabled, locale = "en-GB", min, max, weekStart = 0, pill, clear, now, ...named }: Picker & {
  min?: string;
  max?: string;
  weekStart?: 0 | 1 | 6;
  /** Short words in a small white pill instead of a field, such as "Today". For a line with other small choices. */
  pill?: string;
  /** Words for taking the day away again, such as "No day". Without them a day stays. */
  clear?: string;
  /** Today where the person's clock is, when that is not the clock of this device. */
  now?: string;
}) {
  const id = useId();
  const [open, set] = useState(false);
  return (
    <Frame id={id} {...named} hideLabel={named.hideLabel || !!pill}>
      <Popover open={open} onOpenChange={set}>
        <PopoverTrigger asChild>
          <button type="button" id={id} disabled={disabled} className={pill ? "look-choice look-pick-pill" : "look-input look-picker"} {...noted(id, named)}
            aria-label={named.label + ": " + (value ? sayDay(value, locale) : "Choose a day")}>
            <CalendarDays aria-hidden="true" size={pill ? 17 : 19} />
            <span data-empty={!value || undefined}>{pill ?? (value ? sayDay(value, locale) : "Choose a day")}</span>
          </button>
        </PopoverTrigger>
        <Float label={named.label}>
          <Month value={value} locale={locale} min={min} max={max} weekStart={weekStart} now={now} clear={value ? clear : undefined} choose={(day) => {
            set(false);
            onChange(day);
          }} />
        </Float>
      </Popover>
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
    </Frame>
  );
}
/** The same month behind a button of your own, for going to a day. `children` is the button. */
export function DayPicker({ label, value, onChange, children, locale = "en-GB", weekStart = 0, now }: {
  label: string; value: string; onChange: (day: string) => void; children: ReactNode; locale?: string; weekStart?: 0 | 1 | 6; now?: string;
}) {
  const [open, set] = useState(false);
  return (
    <Popover open={open} onOpenChange={set}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <Float label={label}>
        <Month value={value} locale={locale} weekStart={weekStart} now={now} choose={(day) => { set(false); onChange(day); }} />
      </Float>
    </Popover>
  );
}
/** The days of one month, for a picker or a window of its own. An empty string is "no day". */
export function Month({ value, choose, locale = "en-GB", min, max, weekStart = 0, clear, now = today() }: {
  value: string; choose: (day: string) => void; locale?: string; min?: string; max?: string; weekStart?: 0 | 1 | 6; clear?: string; now?: string;
}) {
  const [at, move] = useState(value || now);
  const grid = useRef<HTMLTableElement>(null);
  const focus = useRef(true);
  const right = locale.startsWith("he");
  const off = (day: string) => (!!min && day < min) || (!!max && day > max);
  // The day under the keyboard is the one that has the focus, also after the month has changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the day under the keyboard changes
  useLayoutEffect(() => {
    if (focus.current) grid.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus();
    focus.current = false;
  }, [at]);
  const go = (day: string) => { focus.current = true; move(day); };
  function keys(event: KeyboardEvent) {
    const side = right ? -1 : 1;
    const steps: Record<string, string> = {
      ArrowLeft: shiftDay(at, -side), ArrowRight: shiftDay(at, side), ArrowUp: shiftDay(at, -7), ArrowDown: shiftDay(at, 7),
      PageUp: shiftMonth(at, -1), PageDown: shiftMonth(at, 1),
    };
    const next = steps[event.key];
    if (!next) return;
    event.preventDefault();
    go(next);
  }
  const weeks = daysOf(at, weekStart);
  const title = new Date(at + "T12:00").toLocaleDateString(locale, { month: "long", year: "numeric" });
  return (
    <div className="look-month" dir={right ? "rtl" : "ltr"}>
      <div className="look-month-head">
        <Quiet aria-label="Month before" onClick={() => move(shiftMonth(at, -1))}><ChevronLeft aria-hidden="true" size={20} /></Quiet>
        <strong className="look-title" aria-live="polite">{title}</strong>
        <Quiet aria-label="Month after" onClick={() => move(shiftMonth(at, 1))}><ChevronRight aria-hidden="true" size={20} /></Quiet>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a month is a grid of days */}
      {/* biome-ignore lint/a11y/useSemanticElements: it is a table already, and the arrow keys move in it */}
      <table ref={grid} role="grid" aria-label={title} onKeyDown={keys}>
        <thead>
          <tr>{weeks[0].map((day) => (
            <th key={day} scope="col" abbr={new Date(day + "T12:00").toLocaleDateString(locale, { weekday: "long" })}>
              <span className="look-weekday">{new Date(day + "T12:00").toLocaleDateString(locale, { weekday: right ? "narrow" : "short" })}</span>
              <span className="look-weekday-narrow" aria-hidden="true">{new Date(day + "T12:00").toLocaleDateString(locale, { weekday: "narrow" })}</span>
            </th>
          ))}</tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>{week.map((day) => (
              <td key={day}>
                <button type="button" tabIndex={day === at ? 0 : -1} disabled={off(day)}
                  aria-pressed={day === value} aria-current={day === now ? "date" : undefined}
                  aria-label={sayDay(day, locale)} data-other={!inMonth(day, at) || undefined} onClick={() => choose(day)}>
                  {Number(day.slice(8))}
                </button>
              </td>
            ))}</tr>
          ))}
        </tbody>
      </table>
      <div className="look-month-foot"><Choice disabled={off(now)} onClick={() => choose(now)}>Today</Choice>{clear && <Choice onClick={() => choose("")}>{clear}</Choice>}</div>
    </div>
  );
}
/** A time, as "09:30" in and out. Pick a quarter of an hour, or type any time. */
export function TimeField({ value, onChange, name, disabled, locale = "en-GB", pill, clear, ...named }: Picker & {
  /** A small white pill instead of a field, for a line with other small choices. Without a time it is only the clock. */
  pill?: boolean;
  /** Words for taking the time away again, such as "No time". Without them a time stays. */
  clear?: string;
}) {
  const id = useId();
  const [open, set] = useState(false);
  const [typed, type] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const exact = readTime(typed);
  const near = value ? value.slice(0, 3) + String(Math.floor(Number(value.slice(3)) / 15) * 15).padStart(2, "0") : "09:00";
  const say = (time: string) => new Date("2027-01-03T" + time).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const choose = (time: string) => { set(false); type(""); onChange(time); };
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const all = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1, PageDown: at + 4, PageUp: at - 4 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, to))].focus();
  }
  return (
    <Frame id={id} {...named} hideLabel={named.hideLabel || pill}>
      <Popover open={open} onOpenChange={set}>
        <PopoverTrigger asChild>
          <button type="button" id={id} disabled={disabled} className={pill ? "look-choice look-pick-pill" : "look-input look-picker"} {...noted(id, named)}
            aria-label={named.label + ": " + (value ? say(value) : "Choose a time")}>
            <Clock aria-hidden="true" size={pill ? 17 : 19} />
            {(!pill || value) && <span data-empty={!value || undefined}>{value ? say(value) : "Choose a time"}</span>}
          </button>
        </PopoverTrigger>
        <Float label={named.label} onOpenAutoFocus={(event) => {
          event.preventDefault();
          const here = list.current?.querySelector<HTMLElement>("[data-near]");
          // Only the list moves. The page behind it stays where it is.
          if (list.current && here) list.current.scrollTop = here.offsetTop - list.current.clientHeight / 2 + here.offsetHeight / 2;
          here?.focus({ preventScroll: true });
        }}>
          <div className="look-times">
            <div className="look-times-type">
              <WritingInput aria-label={named.label + ", type a time"} placeholder="Or type 9:40" inputMode="text" className="look-input" value={typed}
                onChange={(event) => type(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  if (exact) choose(exact);
                }} />
              {clear && value && !typed && <Choice onClick={() => choose("")}>{clear}</Choice>}
              {typed && <Choice lead disabled={!exact} onClick={() => exact && choose(exact)}>{exact ? "Set " + say(exact) : "Not a time yet"}</Choice>}
            </div>
            {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would take the styles and the lock of a form */}
            <div ref={list} role="group" aria-label="Quarter hours" className="look-times-list" onKeyDown={keys}>
              {times.map((time) => (
                <button key={time} type="button" tabIndex={time === near ? 0 : -1} data-near={time === near || undefined}
                  aria-pressed={time === value} onClick={() => choose(time)}>{say(time)}</button>
              ))}
            </div>
          </div>
        </Float>
      </Popover>
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
    </Frame>
  );
}

/** On or off, at once. The whole line can be pressed. */
export function Switch({ label, note, checked, onChange, disabled, busy }: {
  label: string; note?: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; busy?: boolean;
}) {
  const id = useId();
  return (
    <div className="look-switch" aria-busy={busy || undefined}>
      <label htmlFor={id}><span>{label}</span>{note && <small id={id + "-note"}>{note}</small>}</label>
      <SwitchPart id={id} checked={checked} disabled={disabled} aria-describedby={note ? id + "-note" : undefined}
        aria-disabled={busy || undefined} onCheckedChange={(on) => { if (!busy) onChange(on); }} />
    </div>
  );
}
/** More or less of something. The value stands beside the name, in words. */
export function Knob({ label, value, onChange, min = 0, max = 100, step = 1, say = String, disabled }: {
  label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number;
  say?: (value: number) => string; disabled?: boolean;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const dir = useDirection(box);
  return (
    <div ref={box} className="look-knob">
      <p><span id={id}>{label}</span><output><bdi>{say(value)}</bdi></output></p>
      <Slider dir={dir} aria-labelledby={id} value={[value]} min={min} max={max} step={step} disabled={disabled}
        onValueChange={([next]) => onChange(next)} />
    </div>
  );
}

/* ---- Talking ---- */

/** Where somebody writes to Tempo. The only thing that glows, so one for each screen. Nothing is sent without Send. */
export function MessageBox({ editor, sendDisabled, value, onChange, onSend, onStop, label, placeholder, busy, disabled, glass, tools, children, className, ...props }:
  Omit<ComponentProps<"form">, "onChange" | "onSubmit"> & {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Keep an existing writing field with its own selection and composition handling. */
  editor?: ReactNode;
  sendDisabled?: boolean;
  /** While busy the round button stops the answer instead. */
  onStop?: () => void;
  label: string;
  placeholder?: string;
  busy?: boolean;
  disabled?: boolean;
  /** For a board: one line of glass, without the glow. */
  glass?: boolean;
  /** Small buttons before Send. The microphone is always there when its part is on. */
  tools?: ReactNode;
  /** Small choices under the words. */
  children?: ReactNode;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  // As high as its words, up to a third of the window. Browsers without field-sizing need it said.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the words
  useLayoutEffect(() => {
    const area = box.current;
    if (!area || CSS.supports("field-sizing", "content")) return;
    area.style.height = "auto";
    area.style.height = area.scrollHeight + "px";
  }, [value]);
  const empty = !value.trim();
  return (
    <form className={join("look-message", glass && "look-glass", className)} data-glass={glass || undefined} aria-busy={busy || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !disabled && !sendDisabled && !empty) onSend();
      }} {...props}>
      {editor ?? <WritingArea ref={box} dir="auto" rows={1} aria-label={label} placeholder={placeholder ?? label} value={value} disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) event.currentTarget.form?.requestSubmit();
        }} />}
      <EarLine />
      <div className="look-message-foot">
        {children && <div className="look-choices">{children}</div>}
        <div className="look-message-go">
          {tools}
          <Ear off={disabled || busy} />
          {busy && onStop ? <Round key="stop" aria-label="Stop" onClick={event => { event.preventDefault(); onStop(); }}><Square aria-hidden="true" size={15} fill="currentColor" /></Round>
            : <Round key="send" type="submit" aria-label="Send" busy={busy} disabled={disabled || sendDisabled || empty}>{!busy && <ArrowUp aria-hidden="true" size={20} />}</Round>}
        </div>
      </div>
    </form>
  );
}
/** The face of a figure. Decoration: its name stands beside it in words. */
export function Face({ name, size = 76 }: { name: string; size?: number }) {
  // The address comes from the style sheet, so it is only known on the page. Until then the circle is empty, never a broken picture.
  const [src, show] = useState<string>();
  useLayoutEffect(() => show(portrait(name)), [name]);
  return <img className="look-face" src={src} alt="" width={size} height={size} style={{ width: size, height: size }} />;
}
/** What a figure says, with at most two answers. */
export function Bubble({ name, face = true, children, answers, mine, className, ...props }: ComponentProps<"div"> & {
  name: string;
  face?: boolean;
  /** One `<Choice lead>` and one plain `<Choice>`. */
  answers?: ReactNode;
  /** Words of the person, on the other side. */
  mine?: boolean;
}) {
  return (
    <div className={join("look-bubble", className)} data-mine={mine || undefined} {...props}>
      {face && !mine && <Face name={name} />}
      <div>
        <span className="sr-only">{name}: </span>
        <p dir="auto">{children}</p>
        {answers && <div className="look-choices">{answers}</div>}
      </div>
    </div>
  );
}

/* ---- Choosing and being told ---- */

/** One of a few views. Arrow keys move, as in every group of choices. */
export function Segment<T extends string>({ label, options, value, onChange, glass, disabled }: {
  label: string;
  options: readonly (readonly [value: T, words: string])[];
  value: T;
  onChange: (value: T) => void;
  /** On the print. Without it, on paper. */
  glass?: boolean;
  disabled?: boolean;
}) {
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const right = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
    const by = { ArrowRight: right, ArrowLeft: -right, ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by || disabled) return;
    event.preventDefault();
    const at = (options.findIndex(([key]) => key === value) + by + options.length) % options.length;
    event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")[at]?.focus();
    onChange(options[at][0]);
  }
  return (
    <div role="radiogroup" aria-label={label} className={join("look-segment", glass && "look-glass")} onKeyDown={keys}>
      {options.map(([key, words]) => (
        // biome-ignore lint/a11y/useSemanticElements: a native radio cannot carry the pill and its press area
        <button key={key} type="button" role="radio" aria-checked={key === value} tabIndex={key === value ? 0 : -1}
          disabled={disabled} onClick={() => onChange(key)}><bdi>{words}</bdi></button>
      ))}
    </div>
  );
}
/** Further actions. Three dots, or your own words. */
export function Menu({ label, items, children, off, align = "end" }: {
  label: string; items: MenuItem[]; children?: ReactNode; off?: boolean; align?: "start" | "end";
}) {
  const button = useRef<HTMLButtonElement>(null);
  const dir = useDirection(button);
  // Drawn again when it opens, so its place on the page is looked up then. Looked up later, an open menu would be put down anew and close.
  const [open, set] = useState(false);
  const finger = useRef<{ x: number; y: number }>(undefined);
  useLayoutEffect(() => {
    if (!open) return;
    finger.current = undefined;
    const down = (event: PointerEvent) => { finger.current = { x: event.clientX, y: event.clientY }; };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [open]);
  return (
    <DropdownMenu modal={false} dir={dir} open={open} onOpenChange={set}>
      <DropdownMenuTrigger asChild>
        <button ref={button} type="button" className="look-quiet look-more" aria-label={children ? undefined : label} disabled={off}>
          {children ?? <Ellipsis aria-hidden="true" size={20} />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} sideOffset={6} collisionPadding={12} className="look-menu" aria-label={label}>
        {items.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the items of one menu do not move
          <DropdownMenuItem key={i} disabled={item.off} variant={item.danger ? "destructive" : "default"} onSelect={() => { dropSecondTap(finger.current); item.onSelect(); }}>
            {item.icon}<span>{item.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
/** One short sentence about what just happened. With `undo` it can be taken back. It never covers a phone number. */
export function Notice({ children, undo, undoWords = "Undo", close, busy, className, ...props }: ComponentProps<"div"> & {
  undo?: () => void; undoWords?: string; close?: () => void; busy?: boolean;
}) {
  return (
    <div className={join("look-notice", className)} {...props}>
      <output>{children}</output>
      {undo && <Quiet busy={busy} onClick={undo}>{undoWords}</Quiet>}
      {close && <Quiet aria-label="Close this notice" onClick={close}><X aria-hidden="true" size={18} /></Quiet>}
    </div>
  );
}
export { WaveArt };
