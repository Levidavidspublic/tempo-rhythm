// What the figure can say about the days on the screen. It only reads what is there and suggests one thing.
import { bounds, duration, gaps, itemsOn, minute, placement, type Clock, type Item } from "./schedule";

export type Clash = { key: string; move: Item; other: Item; to: number | undefined };
const mine = (item: Item) => !/^(?:feed|quiet):/.test(item.id);
const busy = (item: Item) => item.startsAtMs != null && item.status !== "skipped" && item.status !== "done";
const until = (item: Item) => item.startsAtMs! + duration(item) * minute;

/** The next two things at the same time, and a free place for the one that starts later. Free means up to ten at night. */
export function clash(cal: Clock, dates: string[], items: Item[], now: number, answered: ReadonlySet<string> = new Set()): Clash | undefined {
  for (const day of dates) {
    const list = itemsOn(cal, day, items).filter((item) => busy(item) && !item.id.startsWith("quiet:") && item.startsAtMs! >= now);
    for (const [i, first] of list.entries())
      for (const later of list.slice(i + 1)) {
        if (later.startsAtMs! >= until(first)) break;
        const move = mine(later) ? later : mine(first) ? first : undefined;
        if (!move) continue;
        const other = move === later ? first : later;
        const key = [move.id, move.startsAtMs, other.id, other.startsAtMs].join("/");
        if (answered.has(key)) continue;
        return { key, move, other, to: free(cal, day, items.filter((item) => item.id !== move.id && !item.startDate), duration(move), until(other)) };
      }
  }
}
function free(cal: Clock, day: string, items: Item[], length: number, after: number) {
  const quarter = 15 * minute;
  const at = placement(cal, day, gaps(cal, day, items), length, Math.ceil(after / quarter) * quarter);
  let end: number;
  try { end = cal.at(day, "22:00"); } catch { end = bounds(cal, day).end; }
  return at !== undefined && at + length * minute <= end ? at : undefined;
}
