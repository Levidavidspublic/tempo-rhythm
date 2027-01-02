import { useRef, useState, type PointerEvent } from "react";
import { type Item, type Clock, duration, minute } from "@/lib/calendar/schedule";
import { shift } from "@/lib/insforge/flow/dates";
import { words } from "@/lib/time/words";
import type { Row } from "@/lib/insforge/flow/contract";
import { scale } from "./Timeline";

type Source = { item: Item; resize?: boolean; handle?: boolean } | { task: Row<"tasks"> };
type Pointer = PointerEvent<HTMLButtonElement>;
export function useDrag(
  cal: Clock,
  move: (item: Item, at: number, length: number, drag: true) => void,
  plan: (task: Row<"tasks">, date: string, at?: number) => void
) {
  const origin = useRef<{ x: number; y: number; date?: string } | null>(null);
  const [preview, show] = useState("");
  const suppress = useRef(false);
  const clock = words(cal.timeZone);
  function handlers(source: Source, click: () => void) {
    function target(e: Pointer) {
      const down = origin.current;
      if (!down) return;
      const delta = Math.round((e.clientY - down.y) / scale / 15) * 15;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) return;
      suppress.current = true;
      const hit = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>("[data-drop]");
      const date = hit?.dataset.drop;
      if (!hit || !date) return;
      const column = hit.dataset.column;
      const point = column
        ? Number(column) +
          Math.floor((e.clientY - hit.getBoundingClientRect().top) / scale / 15) * 15 * minute
        : undefined;
      if ("task" in source)
        return {
          label: clock.day(date) + " · " + (point ? clock.time(point) : "Find a place"),
          apply: () => plan(source.task, date, point),
        };
      const { item, resize } = source;
      const start = item.startsAtMs;
      if (start == null) return;
      // In narrow three-day columns one grip moves by touch and resizes by mouse.
      const stretch = resize && column && !(source.handle && e.pointerType === "touch");
      const length = duration(item) + (stretch ? delta : 0);
      if (length < (item.localDate ? 5 : 1) || (item.localDate && length > 720)) return;
      let at = start;
      if (!stretch) {
        const days = (Date.parse(date) - Date.parse(down.date ?? date)) / 86400000;
        if (days) {
          try {
            at = cal.at(shift(cal.date(start), days), cal.time(start));
          } catch {
            return;
          }
        }
        if (column) at += delta * minute;
      }
      if (at === start && length === duration(item)) return;
      return {
        label:
          clock.day(cal.date(at)) + " · " + clock.time(at) + " · " + length + " min",
        apply: () => move(item, at, length, true),
      };
    }
    return {
      onClick: (e: React.MouseEvent) => {
        if (!e.detail || !suppress.current) click();
      },
      onPointerDown: (e: Pointer) => {
        if (!e.isPrimary || e.button !== 0) return;
        suppress.current = false;
        if (e.pointerType === "touch" && !("item" in source && (source.resize || source.handle)))
          return;
        e.currentTarget.setPointerCapture(e.pointerId);
        origin.current = {
          x: e.clientX,
          y: e.clientY,
          date: e.currentTarget.closest<HTMLElement>("[data-drop]")?.dataset.drop,
        };
      },
      onPointerMove: (e: Pointer) => {
        if (origin.current && e.isPrimary) show(target(e)?.label ?? "");
      },
      onPointerCancel: () => {
        origin.current = null;
        show("");
      },
      onPointerUp: (e: Pointer) => {
        if (!origin.current || !e.isPrimary) return;
        const next = target(e);
        origin.current = null;
        show("");
        next?.apply();
      },
    };
  }
  return { handlers, preview };
}
