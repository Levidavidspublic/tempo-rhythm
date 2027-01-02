import { bands } from "@/lib/quiet";
import { useQuiet } from "@/lib/quiet-store";
import { shift } from "@/lib/insforge/flow/dates";
import { ChevronsUpDown } from "lucide-react";
import { createPortal, flushSync } from "react-dom";
import { type CSSProperties, Fragment, type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button as LinkButton } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChooseTime } from "@/lib/calendar/overlap";
import { reason } from "@/lib/insforge/flow/contract";
import { type calendar, minutes } from "@/lib/insforge/flow/dates";
import { words } from "@/lib/time/words";
import { PickField } from "@/components/look/PickField";
import { Button, Form, useFlow, value } from "../flow/ui";
import { Fold, Struck } from "./TaskLine";
import { type Part, ruleDay, type RuleItem, type Timed } from "./rule";

type Cal = ReturnType<typeof calendar>;
type Move = (item: RuleItem, startsAtMs: number) => Promise<unknown>;
type Told = "moved" | "stale" | "refused" | "back" | "kept" | null;

const MINUTE = 60000;
const QUARTER = 15 * MINUTE;
const HOUR = 60 * MINUTE;
/** A length of the rule. It grows with the text. */
const long = (n: number) => `calc(var(--rule-unit) * ${n.toFixed(2)})`;
/** "10:00", or "10 AM" where the clock has twelve hours. */
/** An hour, and what a narrow rule with large letters leaves out. */
const hourParts = (name: string) => /^(\d+)(.*)$/.exec(name)?.slice(1) ?? [name, ""];
const lasts = (ms: number) => {
  const all = Math.round(ms / MINUTE);
  const h = Math.floor(all / 60);
  const m = all % 60;
  return [h && `${h} ${h === 1 ? "hour" : "hours"}`, m && `${m} min`].filter(Boolean).join(" ");
};

/** Up to twelve letters a name is always shown whole. A longer one may end earlier. No height comes from this. */
const isLong = (title: string) => Array.from(title.trim()).length > 12;
/** What a card says about itself besides its time. */
const stateOf = (item: { status?: RuleItem["status"]; now?: boolean; over?: boolean }) =>
  item.status === "done" ? "Done" : item.status === "skipped" ? "Skipped" : item.now ? "now" : item.over ? "over" : null;

/** The time as a card writes it, and what it says after it. The card and its hidden copy both take it from here. */
function saysOf(item: RuleItem & { now?: boolean; over?: boolean }, dates: ReturnType<typeof words>, start = item.start) {
  const range = dates.range(start, start + item.end - item.start);
  const today = range.startsWith("today ");
  const source = item.kind === "event" ? "from your calendar" : null;
  return { today, range: today ? range.slice(6) : range, state: stateOf(item), source };
}

function useClock() {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Follows the width of the window. */
const under = (width: string) => {
  const media = `(max-width: ${width})`;
  const watch = (change: () => void) => {
    const list = matchMedia(media);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  };
  return () => useSyncExternalStore(watch, () => matchMedia(media).matches, () => false);
};
const page = () => document.querySelector<HTMLElement>(".tf main");
const watchPage = (change: () => void) => {
  const watch = new ResizeObserver(change);
  const main = page();
  if (main) watch.observe(main);
  return () => watch.disconnect();
};
/** One column: a phone, a tablet, or a page that shares the window with the coach. The same 940 as in today.css. */
export const useOneColumn = () =>
  useSyncExternalStore(watchPage, () => (page()?.clientWidth ?? innerWidth) < 940, () => false);
export const usePhone = under("640px");
/** Here the time form stands at the bottom of the page, not beside the card. */
const useNarrow = under("719px");

/**
 * Something that lies over the visible page, always whole above the bar at the bottom. It is put into the row of the
 * page itself, so nothing has to be measured. It lets presses through.
 */
function Float({ children, top = false, className = "" }: { children: ReactNode; top?: boolean; className?: string }) {
  const home = page();
  return home && createPortal(<div className={"rule-float " + className} data-top={top}>{children}</div>, home);
}

/**
 * Whether a name can be read on a card of half the width: each word whole, and all lines on the card.
 * With `line`: whether it stands whole beside its time on a card of the full width.
 * The numbers are those of .rule-item and .rule-open in today.css.
 */
function useFits(rule: RefObject<HTMLDivElement | null>, cal: Cal, day: string, held: RefObject<boolean>) {
  const [size, set] = useState({
    room: 0, whole: 0, inner: 0, free: 0, unit: 1, font: "", letter: 16, small: "", smallLine: 20, freeFont: "", freeSmall: "", letters: 0, ready: false,
  });
  useLayoutEffect(() => {
    const el = rule.current;
    if (!el) return;
    const measure = () => {
      // While a card is lifted nothing is measured. When it is let go this runs again.
      if (held.current) return;
      const all = getComputedStyle(el);
      const words = getComputedStyle(el.querySelector(".rule-open") ?? el);
      const handle = el.querySelector<HTMLElement>(".rule-handle")?.offsetWidth ?? 0;
      const letter = Number.parseFloat(words.fontSize);
      // The wood says where the gutter ends, so there is one number for it: in today.css.
      const gutter = (el.querySelector<HTMLElement>(".rule-wood")?.offsetLeft ?? 50) + 24;
      const little = getComputedStyle(el.querySelector(".rule-open small") ?? el);
      const font = (style: CSSStyleDeclaration, weight = style.fontWeight) => `${weight} ${style.fontSize} ${style.fontFamily}`;
      const pen = document.createElement("canvas").getContext("2d");
      if (pen) pen.font = font(words);
      const next = {
        whole: Math.floor(el.clientWidth - gutter - 4 - 2 - 16 - 8 - handle - letter * 4.2),
        room: Math.floor((el.clientWidth - gutter) / 2 - 4 - 2 - 16 - handle),
        unit: Number.parseFloat(all.fontSize) / 17,
        letter,
        font: font(words),
        inner: el.clientWidth - gutter - 4 - 2 - 16 - handle - 1,
        free: el.clientWidth - gutter - 4 - 3 - 24 - 1,
        small: font(little),
        smallLine: Number.parseFloat(little.lineHeight) || Number.parseFloat(little.fontSize) * 1.4,
        freeFont: font(all, "400"),
        freeSmall: font(little, "400"),
        // The same font name can get other letters when its file arrives.
        letters: pen?.measureText("Hamburg 0123").width ?? 0,
        // There is a card to copy.
        ready: !!el.querySelector(".rule > .rule-item"),
      };
      set((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    measure();
    let here = true;
    document.fonts?.ready.then(() => here && measure());
    document.fonts?.addEventListener?.("loadingdone", measure);
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => {
      here = false;
      document.fonts?.removeEventListener?.("loadingdone", measure);
      watch.disconnect();
    };
  });
  const width = (text: string, font: string) => {
    const pen = document.createElement("canvas").getContext("2d");
    if (!pen) return 0;
    pen.font = font;
    return pen.measureText(text).width;
  };
  /** How many lines the words take. A word that is too long goes on in the next line. */
  const linesOf = (text: string, font: string, room: number) => {
    const blank = width(" ", font);
    let lines = 1;
    let at = 0;
    for (const word of text.trim().split(/\s+/)) {
      const wide = width(word, font);
      if (at && at + blank + wide > room) {
        lines++;
        at = 0;
      }
      if (at) at += blank;
      if (wide <= room) at += wide;
      else
        for (const sign of word) {
          const one = width(sign, font);
          if (at && at + one > room) {
            lines++;
            at = 0;
          }
          at += one;
        }
    }
    return lines;
  };
  const dates = words(cal.timeZone);
  // The empty space under the words of a card, 5 pixels in today.css, may be used up. One more is for rounding.
  const spare = 6;
  // Measured once for each size of the page and each kind of letters.
  const cache = useRef(new WeakMap<typeof size, Map<string, { name: number; range: number; high: number }>>());
  const known = cache.current.get(size) ?? new Map();
  cache.current.set(size, known);
  /** A real copy of a card, in the same place, width and letters, with these words. It is gone again before anything is drawn. */
  function copy(title: string, text: string, how: "stack" | "whole" | "half" = "stack") {
    const key = [how, title, text].join("\n");
    const card = known.has(key) ? null : rule.current?.querySelector<HTMLElement>(".rule > .rule-item");
    if (card) {
      const twin = card.cloneNode(true) as HTMLElement;
      const name = twin.querySelector<HTMLElement>("bdi");
      const small = twin.querySelector<HTMLElement>(".rule-open small");
      twin.removeAttribute("data-move-id");
      twin.querySelector(".struck svg")?.remove();
      Object.assign(twin.dataset, { stack: String(how === "stack"), longName: String(isLong(title)), line: "false", low: "false", lifted: "false", kind: "block", state: "planned" });
      twin.style.cssText = "top:0;height:auto;visibility:hidden;--lane:0;--lanes:" + (how === "half" ? 2 : 1);
      if (name && small) {
        const words = document.createElement("span");
        words.textContent = text;
        small.replaceChildren(words);
        name.textContent = title;
        card.parentElement?.append(twin);
        const high = twin.offsetHeight + 1;
        // The same words in one line.
        twin.querySelector<HTMLElement>(".rule-open")?.style.setProperty("white-space", "nowrap");
        const wide = (el: HTMLElement) => el.getBoundingClientRect().width;
        known.set(key, { name: wide(name), range: wide(words), high });
        twin.remove();
      }
    }
    return known.get(key);
  }
  function needs(item: Timed, height: number) {
    if (!size.ready || size.inner <= 0) return;
    const { range, state, source } = saysOf(item, dates);
    const stacked = copy(item.title, state ? `${range} · ${state}` : range);
    const time = copy(item.title, range);
    const one = copy(item.title, state ?? dates.time(item.start));
    if (!stacked || !time || !one) return;
    const beside = size.inner - 8 - one.range;
    // Room for the whole time, and for the name. Of a long one the beginning is enough.
    if (time.range <= size.inner && beside >= (isLong(item.title) ? Math.min(one.name, size.letter * 6) : one.name)) {
      // A high card writes everything. It must hold it, else it is written shorter.
      const all = height < 72 ? undefined : copy(item.title, [range, state, source].filter(Boolean).join(" · "), "whole");
      if (!all || all.high <= height * size.unit + spare) return;
    }
    return stacked.high / size.unit;
  }
  function freeNeeds(ms: number) {
    if (!size.freeFont || size.free <= 0) return;
    const text = lasts(ms);
    if (width("Free", size.freeFont) + 8 + width(text, size.freeSmall) <= size.free) return;
    return ((1 + linesOf(text, size.freeSmall, size.free)) * size.unit * 17 * 1.4 + 14) / size.unit;
  }
  const fits = (title: string, height: number, line = false, item?: Timed) => {
    const pen = size.font && (line || size.room >= 60) && document.createElement("canvas").getContext("2d");
    if (!pen) return false;
    pen.font = size.font;
    if (item) {
      const { range, state } = saysOf(item, dates);
      const short = state ?? dates.time(item.start);
      if (width(short, size.small) > size.room) return false;
      const real = copy(title, height < 90 ? short : state ? `${range} · ${state}` : range, "half");
      if (real && real.high > height * size.unit + spare) return false;
    }
    if (line) return pen.measureText(title.trim()).width <= size.whole;
    const blank = pen.measureText(" ").width;
    let lines = 1;
    let at = 0;
    for (const word of title.trim().split(/\s+/)) {
      const wide = pen.measureText(word).width;
      if (wide > size.room) return false;
      if (at && at + blank + wide > size.room) {
        lines++;
        at = 0;
      }
      at += (at && blank) + wide;
    }
    // Under the name there is one line for the time, or two on a tall card.
    const under = (height < 90 ? 1 : 2) * size.letter * 1.26;
    // 8 is the space above the name. The space under the time may be used up.
    return lines * size.letter * 1.25 + under + 8 <= height * size.unit;
  };
  return { fits, needs, freeNeeds };
}

/** Gives the focus back to the handle, also when a save has it switched off, or it moved to another part of the day. */
function backTo(id: string) {
  const go = () => {
    const now = document.activeElement;
    if (now && now !== document.body && !now.matches(":disabled")) return true;
    const handle =
      document.querySelector<HTMLElement>(`[data-move-id="${id}"] .rule-handle`) ??
      document.querySelector<HTMLElement>(`[data-more~="${id}"]`);
    if (!handle || handle.matches(":disabled")) return false;
    handle.focus();
    return true;
  };
  const fields = document.querySelector(".tf .content > fieldset");
  if (go() || !fields) return;
  const watch = new MutationObserver(() => go() && watch.disconnect());
  watch.observe(fields, { attributeFilter: ["disabled"] });
}

type Problem = "stale" | "refused";
/** Why a time was not saved, and the way on. */
function Refusal({ problem, inForm = false }: { problem: Problem; inForm?: boolean }) {
  const { reload } = useFlow();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inForm) box.current?.scrollIntoView({ block: "nearest" });
  }, [inForm]);
  return (
    <div ref={box} role="alert" className="rule-problem">
      <p className="rule-word">
        {problem === "stale" ? "The time changed in another tab. Reload to see the new time." : "Not moved. The new time could not be saved."}
      </p>
      {problem === "stale" && (inForm ? (
        // The page is switched off until it is loaded again, and every button of the form with it. A link is not.
        <LinkButton asChild variant="link" size="touch">
          <a href={location.pathname} onClick={(e) => {
            e.preventDefault();
            reload?.();
          }}>Reload</a>
        </LinkButton>
      ) : <Button onClick={reload}>Reload</Button>)}
    </div>
  );
}

/** A new start, and where its card stands while it is dragged: pixels under the top of its own ruler. */
type Lift = { start: number; y: number } | undefined;

/** Moves one thing: drag by quarter hours, or press it (or Enter) and type the time. In a list it only has the second way. */
function MoveHandle({ item, cal, move, lift, report, holding, listed }: {
  item: RuleItem;
  cal: Cal;
  move: Move;
  /** Draws the card at a new time. `hand` as long as one has it, and whether it is at the bottom of the page. */
  lift: (to: Lift, hand?: "low" | "high") => void;
  report: (what: Told) => void;
  /** While a hand has a card the whole day stands still. */
  holding: (held: boolean) => void;
  listed?: boolean;
}) {
  const { run } = useFlow();
  const handle = useRef<HTMLButtonElement>(null);
  /**
   * The pointer that drags, where it is, how far that is under the top of the card, and how far the card lies under
   * the top of its ruler. `shown` is what the card says on the screen: only that is ever saved.
   */
  const drag = useRef<{ id: number; x: number; y: number; grip: number; rest: number; shown: Lift; stop: () => void } | null>(null);
  useEffect(() => () => {
    if (!drag.current) return;
    drag.current.stop();
    holding(false);
  }, [holding]);
  const [editing, setEditing] = useState(false);
  /** Why the typed time was not saved. The form says it itself, until the next try or until it closes. */
  const [problem, explain] = useState<Problem | null>(null);
  const edit = (on: boolean) => {
    explain(null);
    setEditing(on);
  };
  const narrow = useNarrow();
  // On a phone the form hangs on the lower edge of the visible page, whatever the card looks like. Else on the handle.
  const anchor = useRef({
    getBoundingClientRect() {
      const paper = page()?.querySelector(".content")?.getBoundingClientRect();
      if (paper && matchMedia("(max-width: 719px)").matches) return new DOMRect(paper.left, paper.bottom, paper.width, 0);
      return handle.current?.getBoundingClientRect() ?? new DOMRect();
    },
  });
  /** The rulers as they lie on the screen now, each with the time of both ends. */
  function rulers() {
    const all = handle.current?.closest(".rule-parts")?.querySelectorAll<HTMLElement>("[data-rule]") ?? [];
    return [...all].map((el) => {
      const box = el.getBoundingClientRect();
      const [start, end] = [Number(el.dataset.start), Number(el.dataset.end)];
      const hour = (box.height / Number(el.dataset.long)) * Number(el.dataset.hour);
      const [first, last] = el.dataset.whole?.split(" ").map(Number) ?? [start, end];
      return { el, start, end, first, last, hour, top: box.top, bottom: box.top + ((end - start) / HOUR) * hour };
    });
  }
  const own = () => rulers().find((r) => r.el.contains(handle.current));
  /** The time comes from the ruler under the top of the card, not from the way the hand went. */
  function target(y: number): Lift {
    const home = own();
    if (!drag.current || !home) return;
    const top = y - drag.current.grip;
    if (Math.abs(top - home.top - drag.current.rest) < home.hour / 8) return;
    const away = (r: { top: number; bottom: number }) => Math.max(r.top - top, top - r.bottom, 0);
    const near = rulers().reduce((a, b) => (away(b) < away(a) ? b : a));
    // Free time beside a ruler ("Free until 6 PM") counts on from its edge, up to the end of that part of the day.
    const time = near.start + ((top - near.top) / near.hour) * HOUR;
    const stop = Math.min(near.last, Math.max(near.first, time));
    // Quarter hours from its own time. At a stop it is the stop itself.
    let start = time === stop ? item.start + Math.round((time - item.start) / QUARTER) * QUARTER : stop;
    if (start < near.first || start > near.last) start = stop === time ? item.start + Math.trunc((time - item.start) / QUARTER) * QUARTER : stop;
    // Midnight at the end of the day is already the next day.
    if (cal.date(start) !== cal.date(near.start)) start = start > near.start ? near.last - QUARTER : near.first;
    if (start === item.start) return;
    return { start, y: near.top + ((start - near.start) / HOUR) * near.hour - home.top };
  }
  /** Only where the rule can be seen under the hand something moves: not behind a bar, a sheet or a notice, not past the window. */
  function outside(x: number, y: number) {
    const inside = (box: { left: number; right: number; top: number; bottom: number }) =>
      x >= box.left && x < box.right && y >= box.top && y < box.bottom;
    const rule = handle.current?.closest(".rule-parts");
    if (!rule || !inside(rule.getBoundingClientRect())) return true;
    // What the screen shows is less than the window while it is zoomed or a keyboard is open.
    const view = window.visualViewport;
    if (view && !inside({
      left: view.offsetLeft, right: view.offsetLeft + view.width, top: view.offsetTop, bottom: view.offsetTop + view.height,
    })) return true;
    // This looks at the place itself, so it does not matter that the handle holds the pointer.
    if (!rule.contains(document.elementFromPoint(x, y))) return true;
    // A notice lets presses through, so the look above does not find it.
    return [...document.querySelectorAll(".tf .saved, [data-sonner-toast]")].some((el) => inside(el.getBoundingClientRect()));
  }
  /** The typed time. It stays on the same side of a clock change as the block when both sides have that time. */
  function typed(time: string) {
    const [from, to] = [cal.time(item.start), time].map(minutes);
    const start = item.start + (to - from) * MINUTE - (to === from ? 0 : item.start % MINUTE);
    const day = cal.date(item.start);
    return cal.time(start) === time && cal.date(start) === day ? start : cal.at(day, time);
  }
  const why = (error: unknown): Problem => (reason(error) === "stale" ? "stale" : "refused");
  const send = (start: number) =>
    move(item, start).catch((error) => {
      lift(undefined);
      if (!(error instanceof ChooseTime)) report(why(error));
      throw error;
    });
  async function sendTyped(time: string) {
    explain(null);
    try {
      await move(item, typed(time));
    } catch (error) {
      if (!(error instanceof ChooseTime)) explain(why(error));
      throw error;
    }
  }
  function finish() {
    edit(false);
    report("moved");
  }
  /** Works out the time under the hand and draws it at once. Letting go works nothing out any more. */
  function follow() {
    const held = drag.current;
    if (!held) return;
    held.shown = outside(held.x, held.y) ? undefined : target(held.y);
    const visible = page()?.getBoundingClientRect();
    const letters = Number.parseFloat(getComputedStyle(handle.current?.closest(".rule-parts") ?? document.body).fontSize);
    const low = !!visible && held.y > visible.bottom - 72 - 4 * letters;
    flushSync(() => lift(held.shown, low ? "low" : "high"));
  }
  function release() {
    if (!drag.current) return;
    drag.current.stop();
    drag.current = null;
    holding(false);
  }
  /** The drag was broken off: by Escape, a second finger, a call, another window. Nothing is written. */
  function cancel() {
    if (!drag.current) return;
    release();
    lift(undefined);
    report("kept");
  }
  function hold(id: number, x: number, y: number) {
    release();
    holding(true);
    const listen = new AbortController();
    const options = { capture: true, signal: listen.signal };
    window.addEventListener("pointerdown", (e) => e.pointerId !== id && cancel(), options);
    // Escape counts wherever the focus is, and here it means only this.
    window.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }, options);
    window.addEventListener("blur", (e) => e.target === window && cancel(), options);
    document.addEventListener("visibilitychange", cancel, options);
    // The page can scroll under a hand that stands still, for example by the wheel.
    window.addEventListener("scroll", follow, options);
    // The card as it is drawn, also when it had to move down for the words above it. So it stays under the finger.
    const top = handle.current?.closest(".rule-item")?.getBoundingClientRect().top ?? y;
    drag.current = { id, x, y, grip: y - top, rest: top - (own()?.top ?? top), shown: undefined, stop: () => listen.abort() };
  }
  return (
    <Popover open={editing} onOpenChange={edit}>
      <PopoverAnchor virtualRef={anchor} />
      <Button
        ref={handle}
        aria-label={"Move " + item.title}
        aria-expanded={editing}
        className="quiet-button day-handle rule-handle"
        onPointerDown={(e) => {
          if (listed || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          hold(e.pointerId, e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (drag.current?.id !== e.pointerId) return;
          drag.current.x = e.clientX;
          drag.current.y = e.clientY;
          follow();
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onPointerUp={(e) => {
          if (drag.current?.id !== e.pointerId) return;
          const out = outside(e.clientX, e.clientY);
          const to = out ? undefined : drag.current.shown;
          release();
          if (to) {
            lift(to);
            let sent = false;
            run(() => {
              sent = true;
              return send(to.start);
            }, finish);
            // Something else is being saved, so this did not go out.
            if (!sent) {
              lift(undefined);
              report("kept");
            }
          } else if (out) {
            lift(undefined);
            report("back");
          } else {
            lift(undefined);
            report(null);
            edit(!editing);
          }
        }}
        onClick={(e) => {
          if (listed || !e.detail) edit(!editing);
        }}
      >
        <ChevronsUpDown size={17} aria-hidden="true" />
      </Button>
      <PopoverContent
        className="rule-form"
        // Beside a card it slides along it and stays whole on the page. Where the page is lower than the form, the form scrolls.
        side={narrow ? "top" : "left"}
        align="center"
        sideOffset={narrow ? 12 : 4}
        sticky="always"
        aria-label={"Move " + item.title}
        collisionBoundary={handle.current?.closest(".content")}
        collisionPadding={8}
        // Pressing the handle again closes it by itself.
        onInteractOutside={(e) => {
          if (handle.current?.contains(e.target as Node)) e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          backTo(item.id);
        }}
      >
        <h3><bdi>{item.title}</bdi></h3>
        <Form
          label="Move time"
          after={finish}
          submit={(data) => sendTyped(value(data, "start"))}
        >
          <PickField type="time" name="start" required label="New start" defaultValue={cal.time(item.start)} />
          {problem && <Refusal problem={problem} inForm />}
        </Form>
      </PopoverContent>
    </Popover>
  );
}

function Item({ item, cal, open, move, report, holding, line, low, brief, half, listed, style, className = "" }: {
  item: RuleItem & { now?: boolean; over?: boolean; cut?: boolean; stack?: boolean };
  cal: Cal;
  open: (item: RuleItem) => void;
  move?: Move;
  report: (what: Told) => void;
  holding: (held: boolean) => void;
  /** Room for one line of words only. */
  line: boolean;
  /** Room for one line of the name, with the time under it. */
  low?: boolean;
  /** No room to say where it comes from: only a screen reader says it. */
  brief?: boolean;
  /** Half the width: the name, and only its first moment. */
  half?: boolean;
  /** One of the things behind "+1 more". */
  listed?: boolean;
  style?: (y?: number) => CSSProperties;
  className?: string;
}) {
  const { rows } = useFlow();
  // The place under the pointer holds until the saved times are read again, and not a moment longer.
  // A hand that still has the card also holds it when rows come in from somewhere else.
  const [lifted, lift] = useState<{ rows: typeof rows; to: Lift; hand?: "low" | "high" }>({ rows, to: undefined });
  const to = lifted.hand || lifted.rows === rows ? lifted.to : undefined;
  const dates = words(cal.timeZone);
  const start = to?.start ?? item.start;
  const { today, range, state, source } = saysOf(item, dates, start);
  const seen = brief ? state : [state, source].filter(Boolean).join(" · ");
  const said = [state, source].filter(Boolean).join(" · ") || "Planned";
  const short = line || half;
  if (item.id.startsWith("quiet:"))
    return <div className={"rule-item " + className} data-kind="rest" style={style?.()}>
      <span className="truncate text-[17px]"><bdi>{item.title}</bdi> · {range}</span>
    </div>;
  return (
    <div
      className={"rule-item " + className}
      data-move-id={item.id}
      data-kind={item.rest ? "rest" : item.kind}
      data-state={state ?? "planned"}
      data-line={line}
      data-low={low}
      data-stack={item.stack}
      data-long-name={isLong(item.title)}
      data-cut={item.cut}
      data-lifted={!!to}
      style={style?.(to?.y)}
    >
      <Button className="text rule-open" onClick={() => open(item)}>
        <Struck done={item.status === "done"}><bdi>{item.title}</bdi></Struck>{" "}
        <small>
          {/* The rule shows the time by its place. A screen reader always gets the whole time. */}
          <span className={short && !to ? "sr-only" : undefined}>
            {today && <span className="sr-only">today </span>}
            {range}
          </span>
          {seen && !short && <span aria-hidden="true"> · {seen}</span>}
          <span className="sr-only"> · {said}</span>
          {short && !to && <span aria-hidden="true">{state ?? dates.time(start)}</span>}
        </small>
      </Button>
      {/* The same words as on the card, where they can always be read and never under the hand. The card says them to a screen reader. */}
      {lifted.hand && <Float top={lifted.hand === "low"}><b className="rule-pill" aria-hidden="true">{range}</b></Float>}
      {move && (
        <MoveHandle
          item={item}
          cal={cal}
          move={move}
          lift={(next, hand) => lift({ rows, to: next, hand })}
          report={report}
          holding={holding}
          listed={listed}
        />
      )}
    </div>
  );
}

/** "+1 more": what has no place of its own, with its name, its time and the same actions. */
function More({ row, open, ...shared }: {
  row: Part["more"][number];
  cal: Cal;
  open: (item: RuleItem) => void;
  move?: Move;
  report: (what: Told) => void;
  holding: (held: boolean) => void;
}) {
  const [shown, show] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const left = useRef(false);
  return (
    <Popover open={shown} onOpenChange={show}>
      <PopoverTrigger asChild>
        <Button
          ref={button}
          className="quiet-button rule-more"
          data-more={row.items.map((i) => i.id).join(" ")}
          style={{ top: long(row.top), height: long(row.height), "--lane": row.lane, "--lanes": row.lanes } as CSSProperties}
        >
          +{row.items.length} more<span className="sr-only"> at this time</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Also at this time"
        className="rule-list"
        onCloseAutoFocus={(e) => {
          // The editor has the focus now. It gives it back to this button.
          if (left.current) e.preventDefault();
          left.current = false;
        }}
      >
        {row.items.map((i) => (
          <Item
            key={i.id}
            item={i}
            line={false}
            listed
            open={(item) => {
              left.current = true;
              button.current?.focus();
              show(false);
              open(item);
            }}
            {...shared}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
}

function Hour({ name }: { name: string }) {
  const [hour, rest] = hourParts(name);
  return <b>{hour}<span>{rest}</span></b>;
}

function RulePart({ part, cal, live, now, item, more }: {
  part: Part;
  cal: Cal;
  live: boolean;
  now: number;
  item: (placed: Part["placed"][number]) => ReactNode;
  more: (row: Part["more"][number], place: number) => ReactNode;
}) {
  const dates = words(cal.timeZone);
  const free = (start: number, end: number) => {
    const until = cal.date(end) !== cal.date(start) ? "the end of the day" : dates.time(end);
    const from = dates.time(start);
    const period = from.match(/ [AP]M$/i)?.[0];
    const short = period && until.endsWith(period) ? from.slice(0, -period.length) : from;
    return (
      <div className="rule-free rule-empty">
        {start > now ? `Free from ${short} to ${until}` : `Free until ${until}`}
      </div>
    );
  };
  if (part.name && !part.placed.length) return live ? free(part.start, part.end) : <div className="rule-free rule-empty">Free</div>;
  // The ruler rounds up to the hour. Include overlaps behind "+ more" in the actual finish.
  const finish = part.freeAfter === undefined ? undefined : Math.max(
    ...part.placed.map(p => p.end), ...part.more.flatMap(row => row.items.map(p => p.end)),
  );
  return (
    <>
    {part.freeBefore !== undefined && part.whole && free(part.whole[0], part.freeBefore)}
    <div className="rule" data-rule data-long={part.height} data-hour={part.scale} data-start={part.start} data-end={part.end}
      data-whole={part.whole?.join(" ")} style={{ height: long(part.height) }}>
      <div aria-hidden="true">
        <span className="rule-wood" />
        {part.marks.map((mark) => (
          <span key={mark.at} className="rule-mark" data-hour={mark.hour} style={{ top: long(mark.top) }}>
            {mark.hour && <Hour name={dates.hour(mark.at)} />}
          </span>
        ))}
        {[...part.placed, ...part.more.flatMap((m) => m.items)].map((p) => (
          <span key={p.id} className="rule-inlay" data-strip={p.strip} style={{ top: long(p.from), height: long(Math.max(2, p.long)) }} />
        ))}
      </div>
      {part.free.map((f) => part.freeAfter !== undefined && f.end === part.end ? null : (
        <div key={f.start} className="rule-free" style={{ top: long(f.top), height: long(f.height) }}>
          Free <small>{lasts(f.end - f.start)}</small>
        </div>
      ))}
      {part.placed.map(item)}
      {part.more.map(more)}
      {part.now !== undefined && (
        <div className="rule-now" style={{ top: long(part.now) }}>
          <i aria-hidden="true" />
          <span className="sr-only">This is now</span>
        </div>
      )}
    </div>
    {part.freeAfter !== undefined && finish !== undefined && free(finish, part.freeAfter)}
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
  const quiet = useQuiet(useFlow());
  const start = cal.startOfDay(day);
  const end = cal.startOfDay(shift(day, 1));
  const times = bands(quiet.settings.rules, start, end);
  const schedule = items.concat(times.map((s): RuleItem => ({
    id: "quiet:" + s.start, title: "Quiet · " + s.names.join(" · "), rest: true,
    kind: "block", start: Math.max(s.start, start), end: Math.min(s.end, end),
  })));
  const [since] = useState(Date.now);
  const [said, say] = useState<{ what: Told }>({ what: null });
  const told = said.what;
  useEffect(() => {
    if (!said.what) return;
    const timer = setTimeout(() => {
      // Its Reload button goes with it. A focus on it goes on to the same button at the top.
      if (document.activeElement?.closest(".rule-refused")) document.querySelector<HTMLElement>("#flow-error button")?.focus();
      say({ what: null });
    }, 8000);
    return () => clearTimeout(timer);
  }, [said]);
  const column = useOneColumn();
  const split = inParts ?? column;
  const places = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const { fits, needs, freeNeeds } = useFits(places, cal, day, held);
  // While a card is lifted the day stays as it was drawn: no clock, no new measure, no new row moves anything.
  const [, redraw] = useState(0);
  const holding = useCallback((on: boolean) => {
    held.current = on;
    if (on) say((old) => (old.what === "refused" ? { what: null } : old));
    if (!on) redraw((n) => n + 1);
  }, []);
  const drawn = useRef<ReturnType<typeof ruleDay>>(undefined);
  if (!held.current || !drawn.current) drawn.current = ruleDay({ cal, day, items: schedule, now, since, inParts: split, fits, needs, freeNeeds });
  const { parts, earlier } = drawn.current;
  const live = cal.date(since) === day;
  const shared = { cal, open, move, report: (what: Told) => say({ what }), holding };
  const words =
    told === "moved" && !failure ? "Time moved."
    : told === "back" ? "Not moved. You let go outside the day."
    : told === "kept" ? "Not moved."
    : null;
  const hint = move && items.length > 0 && (
    // What happened to a drag stands in the room of the hint, which is always there. So it lies on nothing and nothing moves.
    <div className="rule-say" data-told={!!words}>
      <small className="rule-hint">
        Drag <ChevronsUpDown size={14} aria-hidden="true" /><span className="sr-only">Move</span> by 15 minutes, or tap it to choose a time.
      </small>
      {words && <output className="rule-told">{words}</output>}
    </div>
  );
  const before = earlier.length > 0 && (
    <Fold label="Earlier today">
      {earlier.map((e) => (
        <Item key={e.id} item={{ ...e, over: true }} line={false} listed className="rule-earlier" {...shared} />
      ))}
    </Fold>
  );
  return (
    <div className="rule-day" data-parts={split}>
      {!split && hint}
      {((told === "stale" && failure === "stale") || told === "refused") && (
        <Float className="rule-refused"><Refusal key={told} problem={told} /></Float>
      )}
      {!split && before}
      <div className="rule-parts" ref={places}>
        {parts.map((part, i) => (
          <Fragment key={part.name ?? "day"}>
          <div className="rule-part">
            {part.name && <h3>{part.name}</h3>}
            <RulePart
              part={part}
              cal={cal}
              live={live}
              now={now}
              // The same button as long as it stands in the same place, also when something else is behind it now. A new
              // one would close the list that somebody has just opened.
              more={(row, place) => <More key={place} row={row} {...shared} />}
              item={(p) => (
                <Item
                  key={p.id}
                  item={p}
                  line={!p.stack && p.lanes === 1 && p.height < 50}
                  low={!p.stack && p.lanes === 1 && p.height >= 50 && p.height < 72}
                  half={p.lanes > 1 && p.height < 90}
                  brief={p.stack || p.height < 72 || p.lanes > 1}
                  style={(y) => ({
                    top: y === undefined ? long(p.top) : y,
                    [y === undefined ? "height" : "minHeight"]: long(p.height),
                    "--lane": p.lane,
                    "--lanes": p.lanes,
                  }) as CSSProperties}
                  {...shared}
                />
              )}
            />
          </div>
          {/* On a phone the day begins at once, and this stands under its first part. */}
          {split && i === 0 && hint}
          </Fragment>
        ))}
      </div>
      {/* In one column the day itself comes first. */}
      {split && before}
    </div>
  );
}
