import { useState } from "react";
import { callToday, SmallSteps, useDay } from "./Plan";
import { Agenda } from "./Calendar";
import { HabitStrip } from "./Life";
import { Reminders } from "./Reach";
import { open, ordered, QuickAdd, TaskRow } from "./Tasks";
import { Button, Links, levels, To, useFlow } from "./ui";
import { Mascot } from "./Zen";

export function Today() {
  const { rows, day, cal, run, mock } = useFlow();
  const { mood, proposals, small, undo, titles, taskIds } = useDay(day);
  const [skipped, setSkipped] = useState(0);
  const active = rows.tasks.slice().sort(ordered).filter(open);
  const current = active.filter((r) => r.dueAt == null || cal.date(r.dueAt) === day);
  const earlier = active.filter((r) => r.dueAt != null && cal.date(r.dueAt) < day);
  const plan = rows.day_plans.find((r) => r.localDate === day);
  const next =
    plan?.topTaskIds?.map((key) => current.find((r) => r._id === key)).find(Boolean) ?? current[0];
  if (small)
    return (
      <>
        {mood}
        <SmallSteps titles={titles} taskIds={taskIds} />
      </>
    );
  return (
    <>
      {mood}
      <section className="hero">
        <div className="hero-head">
          <div className="hero-body">
            <h2 className="eyebrow">Next up</h2>
            {next ? <TaskRow task={next} /> : <p className="feature">What’s one small step?</p>}
            {next?.description && (
              <p dir="auto" className="quiet">
                {next.description}
              </p>
            )}
            {!next && (
              <p className="quiet">
                Add one small thing, or empty your head first and sort it later.
              </p>
            )}
            {next && (
              <div className="line">
                {next.timeEstimate != null && (
                  <span className="chip">
                    <bdi>{next.timeEstimate}</bdi> min
                  </span>
                )}
                {next.energy && <span className="chip">Energy · {levels[next.energy]}</span>}
                {next.projectName && (
                  <span className="chip" dir="auto">
                    {next.projectName}
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="hero-side">
            <Mascot pose={next ? "steady" : "resting"} />
            <small>{next ? "Steady" : "Resting"}</small>
          </div>
        </div>
        <Links to={["tracking", "plan", "dump"]} primary={next ? "tracking" : undefined} />
      </section>
      {proposals}
      <section>
        <h2>Agenda</h2>
        <Agenda day={day} />
        <Links to={["calendar", "daily", "weekly"]} />
      </section>
      {plan?.intention && (
        <section>
          <h2>Intention</h2>
          <p dir="auto">{plan.intention}</p>
        </section>
      )}
      {plan?.energy && (
        <section>
          <h2>Energy</h2>
          <p>{levels[plan.energy]}</p>
        </section>
      )}
      <section>
        <h2>Tasks</h2>
        <QuickAdd primary={!next} />
        {current
          .filter((task) => task !== next)
          .map((task) => (
            <TaskRow key={task._id} task={task} />
          ))}
      </section>
      {skipped > 0 && (
        <p role="status">
          {skipped === 1
            ? "Couldn’t restore 1 task because it changed."
            : `Couldn’t restore ${skipped} tasks because they changed.`}
        </p>
      )}
      {undo && (
        <Button
          onClick={() =>
            run(async () => {
              const result = await callToday<{ skipped: number }>("start_fresh", { date: day, undo });
              setSkipped(result.skipped);
            })
          }
        >
          Undo start fresh
        </Button>
      )}
      {!!earlier.length && (
        <details className="day-later">
          <summary>Later</summary>
          {earlier.map((task) => (
            <TaskRow key={task._id} task={task} bring />
          ))}
          {!mock && !undo && (
            <>
              <p>Start fresh takes the dates off these tasks. You can undo for five minutes.</p>
              <Button onClick={() => run(() => callToday("start_fresh", { date: day }), () => setSkipped(0))}>
                Start fresh
              </Button>
            </>
          )}
        </details>
      )}
      <Reminders />
      <section>
        <h2>Habits</h2>
        <HabitStrip />
        <To screen="habits" />
      </section>
    </>
  );
}
