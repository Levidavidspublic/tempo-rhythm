import { minutes, shift, type calendar } from "@/lib/insforge/flow/dates";

/** Something with a time on one day. Any day view can use this: it knows nothing about Today. */
export type RuleItem = {
  id: string;
  title: string;
  start: number;
  end: number;
  kind: "block" | "event";
  status?: "planned" | "done" | "skipped";
  /** Time to rest is drawn like free time. */
  rest?: boolean;
  taskId?: string | null;
};
/** All lengths are for text of 17 pixels. The screen multiplies them, so large text gets a longer rule. */
export type Placed = RuleItem & {
  top: number;
  height: number;
  lane: number;
  lanes: number;
  /** Where its time really is on the wood, and how long. */
  from: number;
  long: number;
  /** It began before the rule does. */
  cut: boolean;
  now: boolean;
  over: boolean;
};
export type Part = {
  name?: "Morning" | "Afternoon" | "Evening";
  start: number;
  end: number;
  /** The length of one hour. */
  scale: number;
  height: number;
  marks: { at: number; top: number; hour: boolean }[];
  placed: Placed[];
  free: { start: number; end: number; top: number; height: number }[];
  now?: number;
  /** Free time before and after what is drawn, up to this moment. Only in parts, where the rule is short. */
  freeBefore?: number;
  freeAfter?: number;
};

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const gap = 4;

export function ruleDay({
  cal,
  day,
  items,
  now,
  since = now,
  inParts = false,
  fit = 500,
}: {
  cal: ReturnType<typeof calendar>;
  day: string;
  items: RuleItem[];
  now: number;
  /** When the screen opened. The rule begins an hour before it and does not move by itself later. */
  since?: number;
  /** Morning, afternoon and evening, one under the other. */
  inParts?: boolean;
  /** The length that is there for the whole rule. */
  fit?: number;
}): { parts: Part[]; earlier: RuleItem[] } {
  const first = cal.startOfDay(day);
  const last = cal.startOfDay(shift(day, 1));
  const live = since >= first && since < last;
  // Whole hours on the local clock, also where the zone is half an hour off or the clock changes.
  const hourOf = (ms: number) =>
    Math.max(first, ms - (minutes(cal.time(ms)) % 60) * MINUTE - (ms % MINUTE));
  const hourAfter = (ms: number) => (hourOf(ms) === ms ? ms : Math.min(last, hourOf(ms) + HOUR));

  const list = items
    .filter((item) => item.start < last && Math.max(item.end, item.start + 1) > first)
    .sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id));
  const starts = Math.min(cal.at(day, "09:00"), ...list.map((item) => Math.max(first, item.start)));
  const from = live ? Math.max(first, hourOf(since) - (inParts ? 0 : HOUR)) : hourOf(starts);
  const earlier = list.filter((item) => item.end <= from);
  const rest = list.filter((item) => item.end > from);

  function part(name: Part["name"], start: number, end: number, here: RuleItem[], scale: number, min: number): Part {
    const place = (ms: number) => ((Math.min(end, Math.max(start, ms)) - start) / HOUR) * scale;
    const placed: Placed[] = [];
    const free: Part["free"] = [];
    let floor = 0;
    let known = live ? Math.max(start, since) : start;
    function leave(until: number) {
      if (until - known >= 30 * MINUTE) {
        const top = Math.max(place(known) + gap / 2, floor);
        const height = place(until) - gap - top;
        if (height >= 24) {
          free.push({ start: known, end: until, top, height });
          floor = top + height + gap;
        }
      }
    }
    for (let i = 0; i < here.length; ) {
      // Everything that shares a moment stands side by side.
      let until = here[i].end;
      let next = i + 1;
      while (next < here.length && here[next].start < until) until = Math.max(until, here[next++].end);
      const group = here.slice(i, next);
      i = next;
      leave(group[0].start);
      const lanes: { until: number; bottom: number }[] = [];
      const at = group.map((item) => {
        let lane = lanes.findIndex((l) => l.until <= item.start);
        // Three side by side is the most that still leaves room for words. A fourth goes below.
        if (lane < 0 && lanes.length < 3) lane = lanes.push({ until: 0, bottom: floor }) - 1;
        if (lane < 0) lane = lanes.indexOf(lanes.reduce((a, b) => (b.bottom < a.bottom ? b : a)));
        const top = Math.max(place(item.start), lanes[lane].bottom);
        const height = Math.max(min, place(item.end) - gap - top);
        lanes[lane] = { until: Math.max(lanes[lane].until, item.end), bottom: top + height + gap };
        return { item, lane, top, height };
      });
      for (const { item, ...box } of at)
        placed.push({
          ...item,
          ...box,
          lanes: lanes.length,
          from: place(item.start),
          long: place(item.end) - place(item.start),
          cut: item.start < start,
          now: item.status !== "done" && item.status !== "skipped" && item.start <= now && now < item.end,
          over: item.end <= now,
        });
      floor = Math.max(...lanes.map((l) => l.bottom));
      known = Math.max(known, until);
    }
    leave(end);
    const marks: Part["marks"] = [];
    for (let t = start; t <= end; t += 15 * MINUTE)
      marks.push({ at: t, top: place(t), hour: minutes(cal.time(t)) % 60 === 0 });
    return {
      name, start, end, scale, marks, placed, free,
      height: Math.max(place(end), floor),
      ...(now >= start && now < end && { now: place(now) }),
    };
  }

  if (!inParts) {
    const to = Math.max(hourAfter(Math.min(last, Math.max(from, ...rest.map((r) => r.end)))), Math.min(last, from + 9 * HOUR));
    const scale = Math.min(84, Math.max(52, fit / ((to - from) / HOUR)));
    return { earlier, parts: [part(undefined, from, to, rest, scale, 34)] };
  }
  const parts: Part[] = [];
  const noon = cal.at(day, "12:00");
  const six = cal.at(day, "18:00");
  const left = [...rest];
  let begun = from;
  for (const [name, end] of [["Morning", noon], ["Afternoon", six], ["Evening", last]] as const) {
    const start = begun;
    if (start >= end) continue;
    const inside = now >= start && now < end;
    const here: RuleItem[] = [];
    let until = 0;
    // Something can run past noon. What begins before it ends belongs in the same part.
    while (left.length && left[0].start < Math.max(end, until)) {
      const item = left.shift() as RuleItem;
      here.push(item);
      until = hourAfter(Math.min(last, Math.max(until, item.end)));
    }
    if (!here.length) {
      parts.push(part(name, start, end, [], 72, 46));
      begun = end;
      continue;
    }
    const a = hourOf(Math.max(start, Math.min(here[0].start, inside ? now : here[0].start)));
    const b = Math.max(until, inside ? hourAfter(now + 1) : 0);
    const half = 30 * MINUTE;
    parts.push({
      ...part(name, a, b, here, 72, 46),
      ...(a - (live ? Math.max(start, since) : start) >= half && { freeBefore: a }),
      ...(end - b >= half && { freeAfter: end }),
    });
    begun = Math.max(end, b);
  }
  return { earlier, parts };
}
