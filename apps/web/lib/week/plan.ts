import { calendar, clock, shift } from "../insforge/flow/dates";
import { conversationRoute } from "../ai/crisis";

export type Busy = { title: string; start: number; end: number; task?: boolean };
type Task = { id: string; title: string; minutes: number; reason: string };
export type Draft = {
  pace: "light" | "normal" | "full";
  keep: string[];
  drop: string[];
  moves: Record<string, string>;
  extra: Busy[];
};
export type Source = {
  zone: string;
  first: string;
  lightFrom: string | null;
  busy: Busy[];
  tasks: Task[];
  help: string[];
  saved: { id: string; plan: Plan } | null;
};
export const helpFor = (text: string) => conversationRoute(text, []).own;
export const days = (first: string) => Array.from({ length: 7 }, (_, i) => shift(first, i));
export const clashes = (a: Busy, b: Busy) => a.start < b.end && a.end > b.start;
type Block = Busy & { day: string; id: string };
export type Plan = {
  blocks: Block[];
  priorities: Task[];
  later: string[];
  extra: Busy[];
  released: string[];
};

export function preview(source: Source, draft: Draft, now = -Infinity): Plan {
  const { tasks, first, zone, lightFrom } = source;
  const cal = calendar(zone);
  const fixed = [...source.busy, ...draft.extra];
  const week = days(first).map(day => {
    const start = cal.startOfDay(day);
    const end = cal.startOfDay(shift(day, 1));
    const busy = fixed.filter(b => b.start < end && b.end > start);
    const limit = lightFrom && day >= lightFrom ? 1 : { light: 1, normal: 2, full: 3 }[draft.pace];
    return { day, busy, limit, count: busy.filter(b => b.task).length };
  });
  const blocks: Block[] = [];
  const selected = tasks.filter(t => draft.keep.includes(t.id));
  // Reserve explicit moves first. Keep quarter-hour pauses and the evening free.
  const order = [...selected].sort((a, b) => Number(!!draft.moves[b.id]) - Number(!!draft.moves[a.id]));
  for (const task of order) {
    const move = draft.moves[task.id];
    const options = week.filter(d => d.count < d.limit && (!move || d.day === move))
      .sort((a, b) => a.count - b.count);
    findRoom: for (const slot of options) {
      const duration = Math.max(5, Math.min(120, task.minutes || 30));
      for (let m = 540; m + duration <= 1020; m += 15) {
        const start = cal.at(slot.day, clock(m));
        if (start < now) continue;
        const end = start + duration * 60000;
        const block = { title: task.title, id: task.id, day: slot.day, start, end };
        if (slot.busy.some(b => clashes(block, b))) continue;
        blocks.push(block);
        slot.busy.push({ ...block, end: end + 900000 });
        slot.count++;
        break findRoom;
      }
    }
  }
  blocks.sort((a, b) => a.start - b.start);
  const planned = new Set(blocks.map(b => b.id));
  return {
    blocks, priorities: selected.filter(t => planned.has(t.id)).slice(0, 3),
    later: selected.filter(t => !planned.has(t.id)).map(t => t.title),
    extra: draft.extra, released: tasks.filter(t => draft.drop.includes(t.id)).map(t => t.title),
  };
}
