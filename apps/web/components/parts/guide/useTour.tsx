"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { all, find } from "@/lib/parts/guide/find";
import type { Done, Step, Tour } from "@/lib/parts/guide/tours";
import type { Aim } from "./Figure";

const PATIENCE = 8000;

function reached(done: Done, before: number): boolean {
  if (done.when === "page") return location.pathname === done.path;
  if (done.when === "appears") return all(done.what).length > (done.fresh ? before : 0);
  return false;
}
function target(step: Step): HTMLElement | undefined {
  const first = step.at.map((one) => find(one)).find(Boolean);
  const filled = (first as HTMLInputElement | undefined)?.value?.trim();
  return (step.after && filled && find(step.after)) || first;
}

/** The part of the screen in which this thing can be seen: its scrolling sheet, or the whole window. */
function windowOf(element: HTMLElement) {
  const sheet = element.closest(".content, .side-coach, [role=dialog]")?.getBoundingClientRect();
  return { top: Math.max(0, sheet?.top ?? 0), bottom: Math.min(innerHeight, sheet?.bottom ?? innerHeight) };
}
/** What can be seen of it. The ring never runs over the card below. */
function visible(element: HTMLElement): DOMRect {
  const box = element.getBoundingClientRect(), view = windowOf(element);
  const top = Math.max(box.top, view.top + 8), bottom = Math.min(box.bottom, view.bottom - 10);
  return bottom - top > 12 ? new DOMRect(box.left, top, box.width, bottom - top) : box;
}

/** Shows one real button after the other and waits for the person. It never presses one. */
export function useTour(aim: React.RefObject<Aim>, pressed: () => void) {
  const [tour, set] = useState<Tour | null>(null);
  const [at, move] = useState(0);
  const [finished, finish] = useState(false);
  const [lost, lose] = useState(false);
  const [round, look] = useState(0);
  const [box, frame] = useState<DOMRect | null>(null);
  /** After Back, a step that is done already waits for the person instead of running on. */
  const held = useRef(false);

  const stop = useCallback(() => {
    set(null);
    finish(false);
    lose(false);
    frame(null);
    aim.current.element = null;
  }, [aim]);
  const start = (next: Tour) => {
    held.current = false;
    move(0);
    finish(false);
    lose(false);
    set(next);
  };
  const steps = tour?.steps.length ?? 0;
  const forward = useCallback(() => {
    held.current = false;
    lose(false);
    frame(null);
    if (at + 1 < steps) move(at + 1);
    else {
      finish(true);
      aim.current.element = null;
    }
  }, [at, steps, aim]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` starts the same step again.
  useEffect(() => {
    if (!tour || finished) return;
    const step = tour.steps[at];
    const what = step.done.when === "appears" && step.done.fresh ? all(step.done.what).length : 0;
    let missing = performance.now(), shown: HTMLElement | undefined, there = false, over = false;
    const next = () => {
      if (over) return;
      over = true;
      forward();
    };
    function check() {
      if (over) return;
      const done = step.done.when === "gone"
        ? there && !all(step.done.what).length
        : reached(step.done, what);
      if (step.done.when === "gone" && all(step.done.what).length) there = true;
      if (!done) held.current = false;
      if (done && !held.current) return next();
      const element = target(step);
      aim.current.element = element;
      if (!element) {
        frame(null);
        if (document.querySelector("[aria-busy=true]")) missing = performance.now();
        if (performance.now() - missing > PATIENCE) {
          over = true;
          lose(true);
        }
        return;
      }
      missing = performance.now();
      if (element !== shown) {
        shown = element;
        const at = element.getBoundingClientRect(), view = windowOf(element);
        if (at.top < view.top || at.bottom > view.bottom) element.scrollIntoView({ block: at.height > (view.bottom - view.top) * 0.8 ? "start" : "center" });
      }
      const now = visible(element);
      frame((old) => old && old.left === now.left && old.top === now.top && old.width === now.width && old.height === now.height ? old : now);
    }
    const tap = (event: Event) => {
      // The shown button is pressed: his sentence is over. A field to write in is not, its sentence goes on.
      if (shown && !shown.matches("textarea, input, [role=textbox]") && event.composedPath().includes(shown)) pressed();
      if (step.done.when === "tap" && shown && event.composedPath().includes(shown)) window.setTimeout(next, 350);
    };
    document.addEventListener("click", tap, true);
    check();
    const timer = window.setInterval(check, 120);
    return () => {
      over = true;
      document.removeEventListener("click", tap, true);
      window.clearInterval(timer);
    };
  }, [tour, at, finished, round, aim, forward, pressed]);

  const ring = tour && box && !finished && !lost && createPortal(
    <div className="tavi-ring" aria-hidden="true" style={{ left: box.left - 7, top: box.top - 7, width: box.width + 14, height: box.height + 14 }} />,
    document.body,
  );
  return {
    tour, on: !!tour, at, finished, lost, ring, start, stop, skip: forward,
    back: () => { held.current = true; lose(false); frame(null); move(Math.max(0, at - 1)); },
    again: () => { lose(false); look((n) => n + 1); },
  };
}
