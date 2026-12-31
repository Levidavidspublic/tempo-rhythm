import { duration, minute, type Clock, type Item } from "./schedule";
import { fail } from "../insforge/flow/contract";
import { calendar, minutes, shift } from "../insforge/flow/dates";
import { words } from "../time/words";

type Hit = { title: string; at: number; minutes: number; key: string };
export type Check = {
  overlap?: { key: string; start: number; end: number; nearest: number | null; hits: Hit[]; zone: string };
  payload?: Record<string, unknown>;
  clock?: string;
};
export class ChooseTime extends Error {}

// The request can come from inside a modal sheet or from a drag, outside React's form tree.
function ask({ hits, zone, nearest }: NonNullable<Check["overlap"]>) {
  return new Promise<number | null>((resolve, reject) => {
    const panel = document.createElement("dialog");
    panel.setAttribute("aria-label", "Check the time");
    panel.className = "calendar-check";
    const clock = words(zone);
    for (const hit of hits) {
      const line = document.createElement("p");
      line.textContent = clock.when(hit.at) + " overlaps “" + hit.title + "” by " +
        hit.minutes + (hit.minutes === 1 ? " minute." : " minutes.");
      panel.append(line);
    }
    const host = document.querySelector('[data-slot="dialog-content"][data-state="open"]') ??
      document.querySelector(".tf") ?? document.body;
    function option(label: string, value: string) {
      // Plan disables the whole fieldset during run(). Keep these two actions
      // keyboard accessible inside the sheet's focus trap while the save waits.
      const button = document.createElement(host.closest("fieldset:disabled") ? "span" : "button");
      if (button instanceof HTMLButtonElement) button.type = "button";
      else {
        button.setAttribute("role", "button");
        button.tabIndex = 0;
        button.onkeydown = event => {
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            button.click();
          }
        };
      }
      button.textContent = label;
      button.onclick = () => panel.close(value);
      panel.append(button);
    }
    option(nearest == null ? "Pick another time" : "Use " + clock.when(nearest), nearest == null ? "" : "free");
    option("Keep both", "keep");
    // Escape belongs to the prompt, not to the underlying editor.
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      panel.close();
    };
    panel.onclose = () => {
      window.removeEventListener("keydown", dismissOnEscape, true);
      panel.remove();
      if (!panel.returnValue) reject(new ChooseTime("Choose another time."));
      else resolve(panel.returnValue === "keep" ? null : nearest);
    };
    host.append(panel);
    panel.showModal();
    window.addEventListener("keydown", dismissOnEscape, true);
  });
}

type Review = (input: Record<string, unknown>) => Promise<Check>;
export async function resolveTime(result: Check, review: Review) {
  while (result.overlap) {
    const next = await ask(result.overlap);
    if (next !== null) return next;
    const { key, start, end, hits } = result.overlap;
    result = await review({ key, start, end, keep: hits });
  }
  return null;
}

export function retryTime(op: string, input: Record<string, unknown>, result: Check, next: number | null) {
  const { key, start, end, zone } = result.overlap!;
  const at = next ?? start;
  const cal = calendar(result.clock ?? zone);
  const localDate = cal.date(at);
  const startMinute = minutes(cal.time(at));
  const span = { startsAtMs: at, endsAtMs: at + end - start };
  if (op === "block_from_task")
    return { ...input, date: localDate, startMinute, blockId: key.slice(6) };
  if (next === null) return input;
  if (op === "repeat_events" && Array.isArray(input.events)) {
    const events = input.events.map(event => "event:" + event.id === key
      ? { ...event, ...span, endsAtMs: event.endsAtMs == null ? null : span.endsAtMs }
      : event);
    for (const [index, event] of events.entries()) {
      const previous = events[index - 1];
      if (previous && (previous.endsAtMs ?? previous.startsAtMs + 1800000) > event.startsAtMs)
        return fail("validation");
    }
    return { ...input, events };
  }
  if (result.payload?.startDate && result.payload.endDate) {
    const days = (Date.parse(String(result.payload.endDate)) - Date.parse(String(result.payload.startDate))) / 86400000;
    return { ...input, payload: { ...result.payload, startDate: localDate, endDate: shift(localDate, days) } };
  }
  if (result.payload) return {
    ...input, payload: { ...result.payload, ...span, ...(key.startsWith("block:") && { localDate, startMinute }) },
  };
  return { ...input, ...span };
}

// Half-open intervals. Check the entire proposed duration again after each
// collision, including blocks which start after the original proposal ends.
export function overlapHint(cal: Clock, items: Item[], id: string, start: number, end: number) {
  if (!(end > start)) return "";
  const spans = items.flatMap(item => {
    if (item.id === id || item.status === "skipped") return [];
    if (item.startDate && item.endDate) return [{
      title: item.title, from: cal.startOfDay(item.startDate), to: cal.startOfDay(item.endDate),
    }];
    if (item.startsAtMs == null) return [];
    return [{
      title: item.title, from: item.startsAtMs,
      to: item.startsAtMs + (duration(item) + (item.bufferMinutes ?? 0)) * minute,
    }];
  }).sort((a,b) => a.from - b.from);
  let next = start;
  let warning = "";
  for (const {title, from, to} of spans) {
    if (from >= next + (end - start)) break;
    if (to <= next) continue;
    if (!warning) {
      const count = Math.ceil((Math.min(end, to) - Math.max(start, from)) / minute);
      warning = `${count} minute${count === 1 ? "" : "s"} overlap with ${title}`;
    }
    next = to;
  }
  if (!warning) return "";
  const date = cal.date(next) === cal.date(start) ? "" : cal.date(next) + " ";
  return warning + ". Next free time " + date + cal.time(next) + ".";
}
