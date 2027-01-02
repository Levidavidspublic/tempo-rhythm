import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";
import { duration, minute, type Clock, type Item } from "@/lib/calendar/schedule";
import { shift } from "@/lib/insforge/flow/dates";
import type { Row } from "@/lib/insforge/flow/contract";

export type Ghost = { id: string; title: string; at: number; length: number; stretch: boolean };
type Source = { item: Item; stretch?: boolean } | { task: Row<"tasks"> };
type Press = PointerEvent<HTMLElement>;
const quarter = 15 * minute;
const fits = (item: Item, length: number) => (item.localDate ? length >= 5 && length <= 720 : length >= 1);

/** One wall day further, at the same time. Nothing on a day whose clock has no such time. */
export function nextDay(cal: Clock, at: number, days: number) {
  try {
    return cal.at(shift(cal.date(at), days), cal.time(at));
  } catch {
    return;
  }
}
/**
 * Moving and lengthening by hand. A mouse starts at once; a finger holds for a moment, so that scrolling stays
 * scrolling. Shift and the arrows move, Alt with up and down changes the length. Escape lets go without a change.
 */
export function useShift({ cal, scale, root, move, place }: {
  cal: Clock;
  /** Pixels for one minute in the columns. */
  scale: number;
  root: RefObject<HTMLElement | null>;
  move: (item: Item, at: number, length: number) => void;
  place: (task: Row<"tasks">, day: string, at?: number) => void;
}) {
  const [ghost, show] = useState<Ghost>();
  const [target, aim] = useState<{ day: string; at?: number }>();
  const held = useRef<{ source: Source; x: number; y: number; grab: number; day?: string; on: boolean; edge?: number; timer?: ReturnType<typeof setTimeout>; drop?: () => void } | undefined>(undefined);
  const skip = useRef(false);

  function stop() {
    clearTimeout(held.current?.timer);
    held.current = undefined;
    show(undefined);
    aim(undefined);
  }
  const latest = useRef(stop);
  useEffect(() => { latest.current = stop; });
  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || !held.current?.on) return;
      event.preventDefault();
      event.stopPropagation();
      skip.current = true;
      latest.current();
    };
    // While a finger holds an event, the page under it stays where it is.
    const still = (event: TouchEvent) => { if (held.current?.on && event.cancelable) event.preventDefault(); };
    window.addEventListener("keydown", key, true);
    document.addEventListener("touchmove", still, { passive: false });
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("touchmove", still);
      clearTimeout(held.current?.timer);
    };
  }, []);

  function follow(event: { clientX: number; clientY: number }) {
    const from = held.current;
    if (!from) return;
    const scroller = root.current?.querySelector<HTMLElement>("[data-scroll]");
    if (scroller) {
      const box = scroller.getBoundingClientRect();
      const way = event.clientY > box.bottom - 36 ? 14 : event.clientY < box.top + 36 && event.clientY > box.top - 60 ? -14 : 0;
      // Only who stays at the edge wants to go further. Passing it or letting go there moves nothing by itself.
      from.edge = way ? from.edge ?? performance.now() : undefined;
      if (from.edge !== undefined && performance.now() - from.edge > 250) scroller.scrollTop += way;
    }
    const hit = document.elementsFromPoint(event.clientX, event.clientY).map((one) => one.closest<HTMLElement>("[data-drop]")).find(Boolean);
    const day = hit?.dataset.drop;
    const column = hit?.dataset.column === undefined ? undefined : Number(hit.dataset.column);
    from.drop = undefined;
    if (!hit || !day) { show(undefined); aim(undefined); return; }
    const y = event.clientY - hit.getBoundingClientRect().top;
    const near = (ms: number) => Math.round(ms / quarter) * quarter;
    const { source } = from;
    if ("task" in source) {
      const at = column === undefined ? undefined : column + Math.max(0, near((y / scale) * minute));
      aim({ day, at });
      if (at !== undefined) show({ id: source.task._id, title: source.task.title, at, length: source.task.timeEstimate || 25, stretch: false });
      from.drop = () => place(source.task, day, at);
      return;
    }
    const { item } = source;
    const start = item.startsAtMs!;
    let at = start;
    let length = duration(item);
    if (source.stretch) {
      if (column === undefined) return;
      length = Math.max(item.localDate ? 5 : 15, Math.round((column + near((y / scale) * minute) - start) / minute));
      if (length < 15) length = 15;
    } else if (column !== undefined) at = column + near(((y - from.grab) / scale) * minute);
    else {
      const next = nextDay(cal, start, Math.round((Date.parse(day) - Date.parse(from.day ?? day)) / 86400000));
      if (next === undefined) return;
      at = next;
    }
    if (!fits(item, length)) return;
    show({ id: item.id, title: item.title, at, length, stretch: !!source.stretch });
    aim({ day, at });
    if (at !== start || length !== duration(item)) from.drop = () => move(item, at, length);
  }

  /** What an event, its lower edge or a task needs to be taken by hand. `click` is what a plain press does. */
  function bind(source: Source, click: () => void) {
    return {
      onClick: () => {
        if (skip.current) { skip.current = false; return; }
        click();
      },
      onContextMenu: (event: { preventDefault: () => void }) => { if (held.current) event.preventDefault(); },
      onPointerDown: (event: Press) => {
        if (!event.isPrimary || event.button !== 0) return;
        skip.current = false;
        event.stopPropagation();
        const element = event.currentTarget;
        const piece = element.closest<HTMLElement>("[data-piece]") ?? element;
        // The part before midnight belongs to the event too.
        const column = piece.closest<HTMLElement>("[data-column]");
        const top = column && "item" in source ? column.getBoundingClientRect().top + ((source.item.startsAtMs! - Number(column.dataset.column)) / minute) * scale : piece.getBoundingClientRect().top;
        held.current = { source, x: event.clientX, y: event.clientY, grab: event.clientY - top, day: piece.closest<HTMLElement>("[data-drop]")?.dataset.drop, on: false };
        const { pointerId, pointerType, clientX, clientY } = event;
        // The lower edge is narrow: without this the first quick move already belongs to what lies below it.
        if (pointerType === "mouse" || ("item" in source && source.stretch)) { element.setPointerCapture(pointerId); return; }
        const begin = () => {
          if (!held.current) return;
          held.current.on = true;
          skip.current = true;
          try { element.setPointerCapture(pointerId); } catch { /* The finger has gone. */ }
          follow({ clientX, clientY });
        };
        held.current.timer = setTimeout(begin, 320);
      },
      onPointerMove: (event: Press) => {
        const from = held.current;
        if (!from || !event.isPrimary) return;
        const far = Math.hypot(event.clientX - from.x, event.clientY - from.y);
        if (!from.on) {
          if (far < 6) return;
          const edge = "item" in from.source && from.source.stretch;
          // A finger that moves before it has held wants to scroll.
          if (event.pointerType !== "mouse" && !edge) return stop();
          from.on = true;
          skip.current = true;
        }
        follow(event);
      },
      onPointerCancel: stop,
      onPointerUp: () => {
        const from = held.current;
        stop();
        from?.drop?.();
      },
    };
  }
  /** The same with the keyboard, for an event that has the focus. */
  function keys(item: Item) {
    return (event: KeyboardEvent<HTMLElement>) => {
      const start = item.startsAtMs;
      if (start == null || event.ctrlKey || event.metaKey) return;
      const right = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
      let at: number | undefined = start;
      let length = duration(item);
      if (event.shiftKey && !event.altKey) {
        if (event.key === "ArrowUp") at -= quarter;
        else if (event.key === "ArrowDown") at += quarter;
        else if (event.key === "ArrowLeft") at = nextDay(cal, start, -right);
        else if (event.key === "ArrowRight") at = nextDay(cal, start, right);
        else return;
      } else if (event.altKey && !event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) length += event.key === "ArrowDown" ? 15 : -15;
      else return;
      event.preventDefault();
      if (at !== undefined && length >= 5 && fits(item, length)) move(item, at, length);
    };
  }
  return { ghost, target, bind, keys };
}
