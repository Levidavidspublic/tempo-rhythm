import { useState } from "react";
import { shift } from "@/lib/insforge/flow/dates";
import { open, ordered } from "@/lib/today/order";
import { Button, type Held, Sheet, useFlow } from "./ui";

export function DayPicks({ hold }: { hold?: Held }) {
  const { rows, cal, day, run, create, update } = useFlow();
  const own = useState(false);
  const [shown, show] = hold ? [hold.shown, hold.show] : own;
  const plan = rows.day_plans.find(p => p.localDate === day);
  const top = plan?.topTaskIds ?? [];
  const active = rows.tasks.filter(open).sort(ordered);
  const candidates = active.filter(t => !t.doOn || t.doOn <= day);
  const ranked = [...top.flatMap(id => candidates.filter(t => t._id === id)),
    ...candidates.filter(t => !top.includes(t._id))];
  const now = Date.now();
  const end = cal.startOfDay(shift(day, 1));
  let free = end - now;
  const busy = [...rows.calendar_events, ...rows.time_blocks.filter(b => b.status === "planned")]
    .flatMap(b => b.startsAtMs == null ? [] : [{ start: b.startsAtMs, end: b.endsAtMs ?? b.startsAtMs + 1800000 }])
    .sort((a, b) => a.start - b.start);
  let cursor = now;
  for (const interval of busy) {
    free -= Math.max(0, Math.min(end, interval.end) - Math.max(cursor, interval.start));
    cursor = Math.max(cursor, interval.end);
  }
  let minutes = Math.max(0, Math.floor(free / 60000));
  const available = minutes;
  const picks = ranked.filter(task => {
    const estimate = task.timeEstimate || 25;
    if (estimate > minutes) return false;
    minutes -= estimate;
    return true;
  }).slice(0, 3);
  const parked = active.filter(t => !picks.includes(t));
  return <>
    {!hold && <Button className="link" onClick={() => show(true)}>Choose today’s tasks</Button>}
    {shown && <Sheet label="Today’s plan" close={() => show(false)}>
      <div className="stack text-lg">
        <p>{available} minutes free until midnight. I allowed 25 minutes for tasks without an estimate.</p>
        {picks.map((task, index) => <p key={task._id}>
          {index === 0 && <strong>First · </strong>}<bdi>{task.title}</bdi>
        </p>)}
        {!picks.length && <p>No open task fits the time left.</p>}
        <details><summary>Parked ({parked.length})</summary>
          {parked.map(task => <p dir="auto" key={task._id}>{task.title}</p>)}
        </details>
        {!!picks.length && <Button className="primary" onClick={() => run(async () => {
          const values = { localDate: day, status: "committed" as const, committedAt: Date.now(),
            topTaskIds: picks.map(t => t._id), timezone: plan?.timezone ?? cal.timeZone };
          return plan ? update("day_plans", plan._id, values) : create("day_plans", values);
        }, () => show(false))}>Save priorities</Button>}
      </div>
    </Sheet>}
  </>;
}
