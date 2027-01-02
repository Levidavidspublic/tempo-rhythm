import { shift, week } from "@/lib/insforge/flow/dates";
import { goal, unitLabel, type Habit } from "@/lib/habits/model";

const short = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
type Props = { habit: Habit; day: string };

function Day({ habit, day, label }: Props & { label?: boolean }) {
  const entry = habit.history[day];
  const state = entry?.done ? "Done" : entry?.count ? `${entry.count} ${unitLabel(habit.unit,entry.count)}` : "Open";
  const date = new Date(day);
  return (
    <span className="habit-day" title={short.format(date) + " · " + state}>
      {label && <small aria-hidden="true">{weekday.format(date)}</small>}
      <span className="sr-only">{short.format(date)} · {state}</span>
      <span aria-hidden="true" className="habit-dot" data-state={entry?.done ? "done" : entry?.count ? "part" : "open"}>
        {entry?.done ? "✓" : ""}
      </span>
    </span>
  );
}

export function Progress({ habit, day }: Props) {
  const days = Array.from({ length: 28 }, (_, i) => shift(day, i - 27));
  const count = days.filter(date => habit.history[date]?.done).length;
  return (
    <div className="habit-progress">
      <div className="habit-calendar">
        {days.map((date, index) => <Day key={date} label={index < 7} habit={habit} day={date} />)}
      </div>
      <p>{count} of the last 28 days</p>
    </div>
  );
}

export function Week({ habit, day, start }: Props & { start: number }) {
  const days = Array.from({ length: 7 }, (_, i) => shift(week(day, start), i));
  const count = days.filter(date => habit.history[date]?.done).length;
  return (
    <div>
      <div className="habit-calendar">
        {days.map(date => <Day key={date} label habit={habit} day={date} />)}
      </div>
      <p>{count} of {goal(habit)} {goal(habit) === 1 ? "day" : "days"} this week</p>
    </div>
  );
}
