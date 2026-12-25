import { useEffect, useState } from "react";
import { action, type Habit } from "@/lib/habits/model";
import { uuid } from "@/lib/insforge/flow/contract";
import { elapsed, type Timer } from "../flow/Life";
import { Button, To, useFlow } from "../flow/ui";

export type RecordAction = (op: string, habit: Habit, args?: Record<string, unknown>, after?: () => void) => void;

type HabitTimer = Timer & { habitId?: string; receipt?: string };

function Minutes({ habit, record }: { habit: Habit; record: RecordAction }) {
  const { focus, setFocus } = useFlow();
  const timer: HabitTimer | undefined = focus;
  const [now, setNow] = useState(Date.now);
  const mine = timer?.habitId === habit.id;
  useEffect(() => {
    if (!mine || timer?.pausedAt != null) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [mine, timer?.pausedAt]);
  if (!timer) return (
    <Button onClick={() => {
      const next: HabitTimer = { startedAt: Date.now(), pausedAt: null, pausedMs: 0,
        taskId: null, label: habit.name, habitId: habit.id, receipt: uuid() };
      setFocus(next);
    }}>Start</Button>
  );
  if (!mine) return <To screen="tracking">Open timer</To>;
  const seconds = Math.floor(elapsed(timer, now) / 1000);
  const minutes = Math.floor(seconds / 60);
  return (
    <div className="line">
      <span role="timer">{minutes}:{String(seconds % 60).padStart(2, "0")}</span>
      {!timer.stopped && <Button onClick={() => setFocus(timer.pausedAt == null
        ? { ...timer, pausedAt: Date.now() }
        : { ...timer, pausedAt: null, pausedMs: timer.pausedMs + Date.now() - timer.pausedAt })}>
        {timer.pausedAt == null ? "Pause" : "Resume"}
      </Button>}
      <Button disabled={minutes < 1 || minutes > 480}
        onClick={() => record("add", habit, { minutes, request: timer.receipt }, () => setFocus(undefined))}>
        Save minutes
      </Button>
      <Button className="text" onClick={() => setFocus(undefined)}>Cancel</Button>
    </div>
  );
}

export function HabitAction({ habit, day, record }: { habit: Habit; day: string; record: RecordAction }) {
  const entry = habit.history[day];
  const undo = () => record("undo",habit);
  const label = action(habit);
  const { focus } = useFlow();
  const timing = (focus as HabitTimer | undefined)?.habitId === habit.id;
  return (
    <div className="habit-actions">
      {!!entry?.count && !entry.done && <Button className="text" onClick={undo}>Undo</Button>}
      {label === "Start" && (!entry?.done || timing) ? <Minutes habit={habit} record={record} /> :
        <Button aria-label={habit.name + " " + (entry?.done ? "Undo" : label)}
          aria-pressed={!!entry?.done} onClick={entry?.done ? undo : () => record("add",habit)}>
          {entry?.done ? "Undo" : label}
        </Button>}
    </div>
  );
}
