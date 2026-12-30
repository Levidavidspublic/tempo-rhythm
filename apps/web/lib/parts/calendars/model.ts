import {
  bounds,
  gaps,
  itemsOn,
  minute,
  type Clock,
  type Range,
  type Item,
} from "../../calendar/schedule";
import { shift } from "../../insforge/flow/dates";
import type { Entry } from "./ical";

export const colours = ["Indigo", "Moss", "Clay", "Plum"];
export type Label = { name: string; colour: string };
export type Feed = Label & {
  id: string;
  refreshed: number;
  broken: boolean;
  partial?: boolean;
  entries: Entry[];
  zone: string;
};
export type Rest = {
  id: string;
  name: string;
  day: string;
  start: string;
  end: string;
  weekly: boolean;
};
export type View = {
  revision: number;
  feeds: Feed[];
  rest: Rest[];
  travel: number;
  pause: number;
  sharing: boolean;
};
export const initial: View = {
  revision: 0,
  feeds: [],
  rest: [],
  travel: 0,
  pause: 0,
  sharing: false,
};
export type Change =
  | { op: "read" | "refresh" | "share" | "stop" | "undo" }
  | { op: "add"; address: string; label: Label }
  | { op: "rename"; id: string; label: Label }
  | { op: "remove"; id: string }
  | { op: "rest"; period: Omit<Rest, "id"> }
  | { op: "padding"; travel: number; pause: number };
export type CalendarPort = (
  change: Change,
  revision: number,
  zone: string
) => Promise<View & { token?: string; undo?: boolean }>;

export function agenda(view: View, cal: Clock, day: string, tempo: Range) {
  const { start, end } = bounds(cal, day);
  const other: (Item & { source: string; colour: string; allDay: boolean })[] = [];
  for (const feed of view.feeds)
    for (const entry of feed.entries) {
      if (entry.start - view.travel * minute >= end || entry.end + view.pause * minute <= start)
        continue;
      other.push({
        id: feed.id,
        source: feed.name,
        colour: feed.colour,
        version: 0,
        title: entry.title,
        startsAtMs: entry.start,
        endsAtMs: entry.end,
        allDay: entry.allDay,
      });
    }
  const kept: Item[] = [];
  for (const r of view.rest)
    for (const date of [shift(day, -1), day]) {
      if (
        date !== r.day &&
        !(r.weekly && date >= r.day && new Date(date).getUTCDay() === new Date(r.day).getUTCDay())
      )
        continue;
      kept.push({
        id: r.id,
        title: r.name,
        version: 0,
        startsAtMs: cal.at(date, r.start),
        endsAtMs: cal.at(r.end <= r.start ? shift(date, 1) : date, r.end),
      });
    }
  const pad = (item: Item): Item =>
    item.startsAtMs == null
      ? item
      : {
          ...item,
          startsAtMs: item.startsAtMs - view.travel * minute,
          endsAtMs: (item.endsAtMs ?? item.startsAtMs + 30 * minute) + view.pause * minute,
        };
  const reserved = [...other.map(pad), ...tempo.events.map(pad), ...kept];
  const plans = itemsOn(cal, day, tempo.blocks).filter((i) => i.status !== "skipped");
  let warning = "";
  for (const block of plans) {
    const conflict = itemsOn(cal, day, reserved).find(
      (i) =>
        i.startsAtMs == null || (i.startsAtMs < block.endsAtMs! && i.endsAtMs! > block.startsAtMs!)
    );
    if (conflict) {
      warning = block.title + " overlaps time set aside for " + conflict.title + ".";
      break;
    }
  }
  const stale = view.feeds.some(
    (f) =>
      f.broken ||
      f.partial ||
      f.zone !== cal.timeZone ||
      day < shift(cal.date(f.refreshed), -30) ||
      day > shift(cal.date(f.refreshed), 364) ||
      Date.now() - f.refreshed > 3600000
  );
  return {
    warning,
    stale,
    free: gaps(cal, day, [...reserved, ...plans]),
    kept: itemsOn(cal, day, kept),
    events: other
      .filter((i) => i.startsAtMs! < end && i.endsAtMs! > start)
      .sort((a, b) => a.startsAtMs! - b.startsAtMs!),
  };
}
