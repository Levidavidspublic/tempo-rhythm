// Events at the same time stand beside each other. What overlaps shares the width; what is alone takes all of it.
import { duration, minute, type Item } from "./schedule";

export type Piece = { item: Item; top: number; height: number; lane: number; lanes: number; before: boolean; after: boolean };
export type Rest = { top: number; items: Item[] };
/**
 * `scale` is pixels for a minute, `least` the height a short event needs to be read, `most` how many fit beside each
 * other. What does not fit is counted in `rest`, never dropped without a word.
 */
export function beside(items: Item[], start: number, end: number, { scale, least, most }: { scale: number; least: number; most: number }) {
  const pieces: Piece[] = [];
  const rest: Rest[] = [];
  let group: { item: Item; from: number; to: number; before: boolean; after: boolean }[] = [];
  let until = -Infinity;
  function close() {
    const ends: number[] = [];
    const placed = group.map((one) => {
      let lane = ends.findIndex((to) => to <= one.from);
      if (lane < 0) lane = ends.length;
      ends[lane] = one.to;
      return { ...one, lane };
    });
    // With more than fit, the last place says how many more there are.
    const full = ends.length > most;
    const lanes = Math.min(ends.length, most);
    const hidden = placed.filter((one) => full && one.lane >= most - 1);
    if (hidden.length) rest.push({ top: (Math.min(...hidden.map((one) => one.from)) - start) / minute * scale, items: hidden.map((one) => one.item) });
    for (const { item, from, to, lane, before, after } of placed)
      if (!full || lane < most - 1)
        pieces.push({ item, lane, lanes, before, after, top: ((from - start) / minute) * scale, height: ((to - from) / minute) * scale });
    group = [];
  }
  const timed = items.filter((item) => item.startsAtMs != null)
    .sort((a, b) => a.startsAtMs! - b.startsAtMs! || duration(b) - duration(a) || (a.id < b.id ? -1 : 1));
  for (const item of timed) {
    const real = item.startsAtMs! + duration(item) * minute;
    if (real <= start || item.startsAtMs! >= end) continue;
    const from = Math.min(Math.max(start, item.startsAtMs!), end - (least / scale) * minute);
    const to = Math.min(end, Math.max(real, from + (least / scale) * minute));
    if (from >= until) { close(); until = -Infinity; }
    group.push({ item, from, to, before: item.startsAtMs! < start, after: real > end });
    until = Math.max(until, to);
  }
  close();
  return { pieces, rest };
}
