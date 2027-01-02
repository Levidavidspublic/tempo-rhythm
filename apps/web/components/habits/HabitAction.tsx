import { useContext, useEffect, useLayoutEffect, useState } from "react";
import { action, canGoOn, needsCheck, type Habit } from "@/lib/habits/model";
import { uuid } from "@/lib/insforge/flow/contract";
import { Drafts } from "../flow/Pages";
import type { Timer } from "../flow/Life";
import { Button, Field, To, elapsed, useFlow } from "../flow/ui";

export type RecordAction = (op: string, habit: Habit, args?: Record<string, unknown>, after?: () => void) => void;

type HabitTimer = Timer & { habitId?: string; receipt?: string };
const same = (a: HabitTimer | undefined, b: HabitTimer) => a?.receipt === b.receipt && a?.startedAt === b.startedAt;
/** Says that the minutes of one timer are saved. The row may be closed by then, so it cannot end the timer itself. */
const SAVED = "tempo:habit-minutes-saved";

function Minutes({ habit, record }: { habit: Habit; record: RecordAction }) {
  const { focus, setFocus } = useFlow();
  const drafts = useContext(Drafts);
  const timer: HabitTimer | undefined = focus;
  const [now, setNow] = useState(Date.now);
  const [typed, type] = useState("");
  const mine = timer?.habitId === habit.id;
  useEffect(() => {
    if (!mine || timer?.pausedAt != null) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [mine, timer?.pausedAt]);
  if (!timer) return (
    <Button aria-label={habit.name + " Start"} onClick={() => {
      type("");
      const next: HabitTimer = { startedAt: Date.now(), pausedAt: null, pausedMs: 0,
        taskId: null, label: habit.name, habitId: habit.id, receipt: uuid() };
      setFocus(next);
      record("start", habit);
    }}>Start</Button>
  );
  if (!mine) return <To screen="tracking">Open timer</To>;
  const seconds = Math.floor(elapsed(timer, now) / 1000);
  const minutes = Math.floor(seconds / 60);
  const amount = minutes > 480 ? Number(typed) : minutes;
  return (
    <div className="line">
      <small>To count this time, stop the timer here with Save minutes.</small>
      <span role="timer">{minutes}:{String(seconds % 60).padStart(2, "0")}</span>
      {!timer.stopped && <Button onClick={() => setFocus(timer.pausedAt == null
        ? { ...timer, pausedAt: Date.now() }
        : { ...timer, pausedAt: null, pausedMs: timer.pausedMs + Date.now() - timer.pausedAt })}>
        {timer.pausedAt == null ? "Pause" : "Resume"}
      </Button>}
      {minutes > 480 && <Field type="number" label="Over eight hours. Enter 1 to 480 minutes."
        min={1} max={480} value={typed} onChange={e => type(e.target.value)} />}
      {minutes < 1 && <small>You can save after one minute.</small>}
      <Button disabled={!Number.isInteger(amount) || amount < 1 || amount > 480}
        onClick={() => record("add", habit, { minutes: amount, request: timer.receipt }, () => {
          // The save can finish late. Only its own timer ends, never one started since.
          // The stored drafts own the running timer. Without them a row that is open now compares it.
          if (!drafts) window.dispatchEvent(new CustomEvent(SAVED, { detail: timer }));
          else if (same(drafts.focus, timer)) setFocus(undefined);
        })}>
        Save minutes
      </Button>
      <Button className="text" onClick={() => setFocus(undefined)}>Cancel</Button>
    </div>
  );
}

export function HabitAction({ habit, day, record }: { habit: Habit; day: string; record: RecordAction }) {
  const entry = habit.history[day];
  const undo = (event: React.MouseEvent<HTMLButtonElement>) => {
    const row = event.currentTarget.closest(".habit-row");
    const next = event.currentTarget.nextElementSibling;
    if (next instanceof HTMLButtonElement) next.focus();
    else row?.querySelector<HTMLButtonElement>(".habit-name button")?.focus();
    record("undo",habit);
  };
  const open = canGoOn(habit, day);
  const confirm = needsCheck(habit, day);
  // Did it and its Undo switch one tick. The others add, start, confirm, or take away one of several.
  const toggles = action(habit) === "Did it" && !confirm && (entry?.count ?? 0) <= 1;
  const label = confirm ? "Did it" : action(habit);
  const { focus, setFocus }: { focus?: HabitTimer; setFocus: (timer?: Timer) => void } = useFlow();
  useLayoutEffect(() => {
    const end = (event: Event) => {
      if (same(focus, (event as CustomEvent<HabitTimer>).detail)) setFocus(undefined);
    };
    window.addEventListener(SAVED, end);
    return () => window.removeEventListener(SAVED, end);
  }, [focus, setFocus]);
  const timing = focus?.habitId === habit.id;
  return (
    <div className="habit-actions">
      {!!entry?.count && open && <Button className="text" aria-label={habit.name + " Undo"} onClick={undo}>Undo</Button>}
      {timing || (label === "Start" && open) ? <Minutes habit={habit} record={record} /> :
        <Button aria-label={habit.name + " " + (open ? label : "Undo")}
          aria-pressed={toggles ? !open : undefined} onClick={open ? () => record("add",habit,{confirm}) : undo}>
          {open ? label : "Undo"}
        </Button>}
    </div>
  );
}
