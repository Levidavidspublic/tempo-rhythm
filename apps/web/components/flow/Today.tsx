import { useState } from "react";
import { callFlow } from "@/lib/insforge/flow/operations";
import { reason } from "@/lib/insforge/flow/contract";
import { words } from "@/lib/time/words";
import { callToday, useDay } from "./Plan";
import { Agenda } from "./Calendar";
import { HabitStrip } from "./Life";
import { Reminders } from "./Reach";
import { open, ordered, QuickAdd, TaskRow } from "./Tasks";
import { Button, Links, levels, To, useFlow } from "./ui";
import { Mascot } from "./Zen";
import { PlanWithMe } from "@/lib/self/PlanWithMe";

type Step = { firstStep: string; minutes: number };

export async function askForStep(taskId: string, send = fetch): Promise<Step> {
  const { firstStep, minutes } = await callFlow<Step>("coach", "stuck", { taskId }, send);
  if (typeof firstStep !== "string" || !firstStep.trim() || ![1, 2].includes(minutes))
    throw new Error("Missing step");
  return { firstStep, minutes };
}

function FirstStep({ taskId, saved, remember }: {
  taskId: string;
  saved?: string | null;
  remember: (text: string) => void;
}) {
  const { focus, setFocus, go, run } = useFlow();
  const [step, show] = useState<Step>();
  const [asking, wait] = useState(false);
  async function ask() {
    wait(true);
    try {
      const reply = await askForStep(taskId);
      remember(reply.firstStep);
      show(reply);
    } catch (error) {
      // Preserve the Workspace session and access error handling.
      if (["session", "approval", "forbidden"].includes(reason(error))) {
        run(async () => { throw error; });
      } else {
        show({ firstStep: saved || "Write down one thing you need to begin.", minutes: 2 });
      }
    } finally {
      wait(false);
    }
  }
  return (
    <div className="day-start" aria-live="polite">
      {step ? (
        <>
          <p><bdi>{step.firstStep}</bdi> · {step.minutes === 1 ? "1 minute" : "2 minutes"}</p>
          <div className="line">
            <Button className="primary" onClick={() => {
              if (!focus) setFocus({ taskId, label: step.firstStep, startedAt: Date.now(), pausedAt: null, pausedMs: 0 });
              go("tracking");
            }}>{focus ? "Open current timer" : "Start this step"}</Button>
            <Button onClick={() => show(undefined)}>Close</Button>
          </div>
        </>
      ) : (
        <Button disabled={asking} onClick={ask}>{asking ? "Finding a step…" : "I'm stuck"}</Button>
      )}
    </div>
  );
}

export function Today() {
  const { rows, day, cal, run, mock, focus } = useFlow();
  const dates = words(cal.timeZone);
  const [hint, remember] = useState<{ day: string; taskId: string; text: string }>();
  const { mood, proposals, small, undo, state } = useDay(day, hint?.day === day ? hint : undefined);
  const [skipped, setSkipped] = useState(0);
  const active = rows.tasks.slice().sort(ordered).filter(open);
  const current = active.filter((r) => r.dueAt == null || cal.date(r.dueAt) === day);
  const earlier = active.filter((r) => r.dueAt != null && cal.date(r.dueAt) < day);
  const plan = rows.day_plans.find((r) => r.localDate === day);
  const next =
    current.find(t => t._id === focus?.taskId && !focus.stopped) ??
    current.find(t => t.status === "in_progress") ??
    plan?.topTaskIds?.map((key) => current.find((r) => r._id === key)).find(Boolean) ?? current[0];
  const target = small ? state?.tasks[0]?.id : next?._id;
  const help = !mock && target && (
    <FirstStep key={day + target} taskId={target}
      remember={text => remember({ day, taskId: target, text })}
      saved={state?.blocks.find(b => b.taskId === target && b.status !== "skipped" && b.firstStep)?.firstStep} />
  );
  if (small)
    return (
      <>
        {mood}
        {help}
        {small}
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
            {next?.dueAt != null && <small>{dates.due(next.dueAt)}</small>}
            {help}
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
      {!mock && <PlanWithMe day={day} />}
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
            <div key={task._id}>
              <TaskRow task={task} />
              {task.dueAt != null && <small>{dates.due(task.dueAt)}</small>}
            </div>
          ))}
      </section>
      {skipped > 0 && (
        <output>
          {skipped === 1
            ? "Couldn’t restore 1 task because it changed."
            : `Couldn’t restore ${skipped} tasks because they changed.`}
        </output>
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
            <div key={task._id}>
              <TaskRow task={task} bring />
              {task.dueAt != null && <small>{dates.due(task.dueAt)}</small>}
            </div>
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
