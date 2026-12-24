import { useRef, useState, type PointerEvent } from "react";
import { type Item, type Clock, duration, minute } from "@/lib/calendar/schedule";
import type { Row } from "@/lib/insforge/flow/contract";
import { scale } from "./Timeline";

type Source = { item: Item; resize?: boolean } | { task: Row<"tasks"> };
type Pointer = PointerEvent<HTMLButtonElement>;
export function useDrag(
  cal: Clock,
  move: (item: Item, at: number, length: number) => void,
  plan: (task: Row<"tasks">, date: string, at?: number) => void
) {
  const origin = useRef<{ x: number; y: number } | null>(null);
  const [preview, show] = useState("");
  const suppress = useRef(false);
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
          label: point ? cal.time(point) : "Find a place",
          apply: () => plan(source.task, date, point),
        };
      const { item, resize } = source;
      const start = item.startsAtMs;
      if (start == null) return;
      const length = duration(item) + (resize ? delta : 0);
      if (length < 5 || (item.localDate && length > 720)) return;
      let at = start;
      if (!resize) {
        const old = cal.date(start);
        if (old !== date) {
          try {
            at = cal.at(date, cal.time(start));
          } catch {
            return;
          }
        }
        if (column || old === date) at += delta * minute;
      }
      return { label: cal.time(at) + " · " + length + " min", apply: () => move(item, at, length) };
    }
    return {
      onClick: (e: React.MouseEvent) => {
        if (!e.detail || !suppress.current) click();
      },
      onPointerDown: (e: Pointer) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        origin.current = { x: e.clientX, y: e.clientY };
        suppress.current = false;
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
