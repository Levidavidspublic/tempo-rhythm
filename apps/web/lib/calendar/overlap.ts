import { duration, minute, type Clock, type Item } from "./schedule";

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
