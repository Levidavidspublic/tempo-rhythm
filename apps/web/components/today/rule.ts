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
export type Timed = RuleItem & {
  /** Where its time really is on the wood, and how long. */
  from: number;
  long: number;
  /** Things at the same time have their lengths beside each other on the wood: 0, 1 or 2. */
  strip: number;
  /** It began before the rule does. */
  cut: boolean;
  now: boolean;
  over: boolean;
  /** No room for its name beside its time: the time stands under the name, and the card is as high as both need. */
  stack?: boolean;
};
type Box = { top: number; height: number; lane: number; lanes: number };
export type Placed = Timed & Box;
export type Part = {
  name?: "Morning" | "Afternoon" | "Evening";
  start: number;
  end: number;
  /** The length of one hour. */
  scale: number;
  height: number;
  marks: { at: number; top: number; hour: boolean }[];
  placed: Placed[];
  /** What has no place of its own, because two things already stand there. */
  more: (Box & { items: Timed[] })[];
  free: { start: number; end: number; top: number; height: number }[];
  now?: number;
  /** Free time before and after what is drawn, up to this moment. Only in parts, where the rule is short. */
  freeBefore?: number;
  /** The whole part of the day, with the free time that has no ruler. */
  whole?: [number, number];
  freeAfter?: number;
};

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const QUARTER = 15 * MINUTE;
const gap = 4;
/** The row that says "+1 more". */
const moreRow = 28;

export function ruleDay({
  cal,
  day,
  items,
  now,
  since = now,
  inParts = false,
  fit = 500,
  fits = () => true,
  needs = () => undefined,
  freeNeeds = () => undefined,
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
  /** Whether a name can be read in half the width on a card of this height, or with `line` in one line beside its time. */
  fits?: (title: string, height: number, line?: boolean, item?: Timed) => boolean;
  /** How high a card of the whole width must be when its words have no room at the height that its time gives. */
  needs?: (item: Timed, height: number) => number | undefined;
  /** How high free time must be when its words need more than one line. */
  freeNeeds?: (ms: number) => number | undefined;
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
    const more: Part["more"] = [];
    let floor = 0;
    let known = live ? Math.max(start, since) : start;
    function leave(until: number) {
      if (until - known >= 30 * MINUTE) {
        const top = Math.max(place(known) + gap / 2, floor);
        const height = Math.max(place(until) - gap - top, freeNeeds(until - known) ?? 0);
        if (height >= 24) {
          free.push({ start: known, end: until, top, height });
          floor = top + height + gap;
        }
      }
    }
    for (let i = 0; i < here.length; ) {
      // Everything that shares a moment is laid out together.
      let until = here[i].end;
      let next = i + 1;
      while (next < here.length && here[next].start < until) until = Math.max(until, here[next++].end);
      const group = here.slice(i, next);
      i = next;
      leave(group[0].start);
      const timed = (item: RuleItem, strip: number): Timed => ({
        ...item,
        strip,
        from: place(item.start),
        long: place(item.end) - place(item.start),
        cut: item.start < start,
        now: item.status !== "done" && item.status !== "skipped" && item.start <= now && now < item.end,
        over: item.end <= now,
      });
      // Two at one moment have a place. What comes on top of them goes behind "+1 more".
      const ends = [0, 0];
      const shown: { item: RuleItem; lane: number }[] = [];
      const hidden: { after: number; until: number; items: RuleItem[] }[] = [];
      for (const item of group) {
        const lane = ends.findIndex((end) => end <= item.start);
        if (lane >= 0) {
          ends[lane] = item.end;
          shown.push({ item, lane });
          continue;
        }
        const open = hidden.find((h) => h.until > item.start);
        if (open) open.items.push(item);
        else hidden.push({ after: shown.length - 1, until: Math.min(...ends), items: [item] });
      }
      const lanes = shown.some((s) => s.lane) ? 2 : 1;
      /** Side by side, or all under each other in the whole width. */
      const lay = (beside: boolean) => {
        // Low cards keep what comes later near its own time.
        const low = lanes === 1 || (!beside && shown.every((s) => fits(s.item.title, min, true)));
        const usual = low ? min : beside ? 50 : 54;
        const bottoms = [floor, floor];
        const cards: (Box & { item: RuleItem; least: number; stack: boolean })[] = [];
        const rows: Part["more"] = [];
        shown.forEach(({ item, lane: at }, i) => {
          const lane = beside ? at : 0;
          const top = Math.max(place(item.start), bottoms[lane]);
          const need = beside && lanes > 1 ? undefined : needs(timed(item, 0), place(item.end) - gap - top);
          const least = need ?? usual;
          let height = Math.max(least, place(item.end) - gap - top);
          const next = shown[i + 1]?.item;
          if (!beside && next && next.start < item.end) {
            // The next one begins at its own time. When that is too soon, the two share the time they both have.
            const room = place(next.start) - gap - top;
            const half = (place(Math.min(item.end, next.end)) - top) / 2 - gap;
            height = Math.min(height, Math.max(least, room >= least ? room : half));
          }
          cards.push({ item, lane, lanes: beside ? lanes : 1, top, height, least, stack: need !== undefined });
          bottoms[lane] = top + height + gap;
          for (const h of hidden.filter((h) => h.after === i)) {
            // At the foot of the card that ends first, inside its time when there is room.
            const under = beside && bottoms[0] < bottoms[1] ? 0 : beside ? lanes - 1 : 0;
            const card = cards.findLast((c) => c.lane === under);
            if (card && bottoms[under] === card.top + card.height + gap) {
              card.height = Math.max(card.least, card.height - moreRow - gap);
              bottoms[under] = card.top + card.height + gap;
            }
            rows.push({ lane: under, lanes: beside ? lanes : 1, top: bottoms[under], height: moreRow, items: h.items.map((x) => timed(x, 2)) });
            bottoms[under] += moreRow + gap;
          }
        });
        return { cards, rows, floor: Math.max(...bottoms) };
      };
      let laid = lay(true);
      if (lanes > 1 && laid.cards.some((c) => !fits(c.item.title, c.height, false, timed(c.item, 0)))) laid = lay(false);
      placed.push(...laid.cards.map(({ item, least: _, ...box }, i) => ({ ...timed(item, shown[i].lane), ...box })));
      more.push(...laid.rows);
      floor = laid.floor;
      known = Math.max(known, until);
    }
    leave(end);
    const marks: Part["marks"] = [];
    for (let t = Math.ceil(start / QUARTER) * QUARTER; t <= end; t += QUARTER)
      marks.push({ at: t, top: place(t), hour: minutes(cal.time(t)) % 60 === 0 });
    return {
      name, start, end, scale, marks, placed, more, free,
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
      until = Math.min(last, Math.max(until, item.end));
    }
    if (!here.length) {
      parts.push(part(name, start, end, [], 72, 46));
      begun = end;
      continue;
    }
    const a = Math.max(start, hourOf(Math.max(start, Math.min(here[0].start, inside ? now : here[0].start))));
    // The next part begins with its own first thing, also when this one ran a little over.
    const whole = Math.max(hourAfter(until), inside ? hourAfter(now + 1) : 0);
    const b = left.length ? Math.max(until, Math.min(whole, left[0].start)) : whole;
    const half = 30 * MINUTE;
    parts.push({
      ...part(name, a, b, here, 72, 46),
      whole: [start, Math.max(end, b)],
      ...(a - (live ? Math.max(start, since) : start) >= half && { freeBefore: a }),
      ...(end - b >= half && { freeAfter: end }),
    });
    begun = Math.max(end, b);
  }
  return { earlier, parts };
}
