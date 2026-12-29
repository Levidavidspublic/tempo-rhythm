import { shift, week } from "@/lib/insforge/flow/dates";
import { goal, unitLabel, type Habit } from "@/lib/habits/model";

const short = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
type Props = { habit: Habit; day: string; rest?: ReadonlySet<string> };

function Day({ habit, day, label, rest }: Props & { label?: boolean }) {
  const entry = habit.history[day];
  const resting = rest?.has(day) && !entry?.done && !entry?.count;
  const state = resting ? "Rest" : entry?.done ? "Done" : entry?.count ? `${entry.count} ${unitLabel(habit.unit,entry.count)}` : "Open";
  const date = new Date(day);
  return (
    <span className="habit-day" title={short.format(date) + " · " + state}>
      {label && <small aria-hidden="true">{weekday.format(date)}</small>}
      <span className="sr-only">{short.format(date)} · {state}</span>
      <span aria-hidden="true" className="habit-dot" data-state={entry?.done ? "done" : entry?.count ? "part" : "open"}>
        {resting ? "–" : entry?.done ? "✓" : ""}
      </span>
    </span>
  );
}

export function Progress({ habit, day, rest }: Props) {
  const days = Array.from({ length: 28 }, (_, i) => shift(day, i - 27));
  const active = days.filter(date => habit.history[date]?.done || !rest?.has(date));
  const count = active.filter(date => habit.history[date]?.done).length;
  return (
    <div className="habit-progress">
      <div className="habit-calendar">
        {days.map((date, index) => <Day rest={rest} key={date} label={index < 7} habit={habit} day={date} />)}
      </div>
      <p>{count} of the last {active.length === 28 ? "28 days" : active.length + " active days in four weeks"}</p>
    </div>
  );
}

export function Week({ habit, day, rest, start }: Props & { start: number }) {
  const days = Array.from({ length: 7 }, (_, i) => shift(week(day, start), i));
  const active = days.filter(date => habit.history[date]?.done || !rest?.has(date));
  const count = active.filter(date => habit.history[date]?.done).length;
  return (
    <div>
      <div className="habit-calendar">
        {days.map(date => <Day rest={rest} key={date} label habit={habit} day={date} />)}
      </div>
      <p>{count} of {Math.min(goal(habit), active.length)} {Math.min(goal(habit), active.length) === 1 ? "day" : "days"} this week</p>
    </div>
  );
}
