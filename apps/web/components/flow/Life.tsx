import { useEffect, useState } from "react";
import type { Fields, Row } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { Area, Button, Empty, Field, Form, Links, Missing, Select, To, useFlow, value } from "./ui";

import { usePlannerText } from "./Pages";
import { Mascot } from "./Zen";

function Check({
  habit,
  date,
  compact,
}: {
  habit: Row<"habits">;
  date: string;
  compact?: boolean;
}) {
  const { rows, create, run, remove, screen } = useFlow();
  const check = rows.habit_check_ins.find((c) => c.localDate === date && c.habitId === habit._id);
  return (
    <Button
      aria-label={`${habit.name} ${date}`}
      title={date}
      aria-pressed={!!check}
      onClick={() =>
        run(() =>
          check
            ? remove("habit_check_ins", check._id)
            : create("habit_check_ins", {
                localDate: date,
                habitId: habit._id,
                source: screen === "today" ? "today" : "habits",
                checkedAt: Date.now(),
              })
        )
      }
    >
      {check ? "✓ " : ""}
      {compact ? date.slice(8) : check ? "Checked" : "Check"}
    </Button>
  );
}
export function HabitStrip() {
  const { rows, day, screen } = useFlow();
  if (!rows.habits.length) return <Empty />;
  if (screen === "habits")
    return (
      <div className="collection">
        {rows.habits.map((h) => {
          const checked = new Set(
            rows.habit_check_ins.filter((c) => c.habitId === h._id).map((c) => c.localDate)
          );
          const days = Array.from({ length: 7 }, (_, i) => shift(day, i - 6));
          return (
            <section key={h._id}>
              <div className="line">
                <To screen="habit" className="text tile-title grow" id={h._id}>
                  <bdi>{h.name}</bdi>
                </To>
                <span className="tag">
                  {h.cadence === "daily" ? "Daily" : "Weekly"}
                </span>
              </div>
              <div className="dots" aria-hidden="true">
                {days.map((d) => (
                  <span key={d} data-checked={checked.has(d)} />
                ))}
              </div>
              <div className="line">
                <span className="grow quiet">
                  Last 7 days · {days.filter((d) => checked.has(d)).length}
                  /7
                </span>
                <Check habit={h} date={day} />
              </div>
            </section>
          );
        })}
      </div>
    );
  return (
    <>
      {rows.habits.map((h) => (
        <div className="row" key={h._id}>
          <To screen="habit" className="text grow" id={h._id}>
            <bdi>{h.name}</bdi>
          </To>
          <small>{h.cadence === "daily" ? "Daily" : "Weekly"}</small>
          <Check habit={h} date={day} />
        </div>
      ))}
    </>
  );
}
export function Life() {
  const { screen } = useFlow();
  if (screen === "tracking") return <Tracking />;
  if (screen === "movement" || screen === "breathwork")
    return <Exercise breath={screen === "breathwork"} />;
  if (screen === "routine" || screen === "routines") return <Routines />;
  if (screen === "goal" || screen === "goals" || screen === "progress") return <Goals />;
  return <Habits />;
}
function Habits() {
  const { id, rows, day, go, run, update, remove, create } = useFlow();
  const habit = rows.habits.find((r) => r._id === id);
  const draft = usePlannerText("habit:" + (id || "new"), habit?.name, "", {
    cadence: habit?.cadence ?? "daily",
  });
  if (id && !habit) return <Missing back="habits" />;
  if (draft.review) return draft.review;
  return (
    <>
      <Form
        className="line"
        after={draft.clear}
        label={habit ? "Save" : "Add habit"}
        submit={(d) => {
          const fields = {
            name: value(d, "name"),
            cadence: value(d, "cadence") as "daily" | "weekly",
          };
          return habit ? update("habits", id, fields) : create("habits", fields);
        }}
      >
        {draft.notice}
        <Field name="name" required label="Habit" {...draft.title} />
        <Select
          name="cadence"
          label="How often"
          {...draft.field("cadence")}
          items={{ daily: "Daily", weekly: "Weekly" }}
        />
      </Form>
      {habit ? (
        <>
          <h2>Last six weeks</h2>
          <div className="grid7">
            {Array.from({ length: 42 }, (_, i) => shift(day, i - 41)).map((date) => (
              <Check compact key={date} date={date} habit={habit} />
            ))}
          </div>
          <Button
            className="remove"
            onClick={() =>
              run(
                () => remove("habits", id),
                () => go("habits")
              )
            }
          >
            Remove
          </Button>
        </>
      ) : (
        <HabitStrip />
      )}
    </>
  );
}
function Routines() {
  const { rows, id, update, remove, create, run, go } = useFlow();
  const [step, move] = useState(0);
  const routine = rows.flow_items.find((r) => r._id === id);
  const draft = usePlannerText("routine:" + (id || "new"), routine?.title, routine?.body);
  if (id && !routine) return <Missing back="routines" />;
  if (draft.review) return draft.review;
  const steps = routine?.body.split("\n").filter((s) => s.trim()) ?? [];
  return (
    <>
      {routine && (
        <section className="hero">
          <h2 dir="auto">{routine.title}</h2>
          <progress
            aria-label={routine.title}
            className="progress"
            value={step}
            max={steps.length || 1}
          />
          <p dir="auto">{steps[step] ?? "All done"}</p>
          <div className="line">
            <Button
              className="primary"
              disabled={step === steps.length}
              onClick={() => move(step + 1)}
            >
              Next
            </Button>
            <Button onClick={() => move(0)}>Restart</Button>
          </div>
        </section>
      )}
      <Form
        primary={!routine}
        after={() => {
          draft.clear();
          move(0);
        }}
        label={routine ? "Save" : "Add routine"}
        submit={(d) => {
          const fields = {
            title: value(d, "title"),
            body: value(d, "body")
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean)
              .join("\n"),
          };
          return routine
            ? update("flow_items", id, fields)
            : create("flow_items", { ...fields, enabled: true, kind: "routine" });
        }}
      >
        {draft.notice}
        <Field
          name="title"
          required
          maxLength={200}
          label="Name"
          {...draft.title}
        />
        <Area
          name="body"
          required
          maxLength={20000}
          label="One step per line"
          {...draft.description}
        />
      </Form>
      {routine ? (
        <Button
          className="remove"
          onClick={() =>
            run(
              () => remove("flow_items", id),
              () => go("routines")
            )
          }
        >
          Remove
        </Button>
      ) : rows.flow_items.length ? (
        <div className="collection">
          {rows.flow_items.map((r) => (
            <To key={r._id} id={r._id} screen="routine" className="tile">
              <bdi className="tile-title">{r.title}</bdi>
              <small>
                Steps · {r.body.split("\n").filter((s) => s.trim()).length}
              </small>
              <bdi>{r.body.split("\n")[0]}</bdi>
            </To>
          ))}
        </div>
      ) : (
        <Empty />
      )}
    </>
  );
}
function Goals() {
  const { rows, screen, id, cal, run, go, create, update, remove } = useFlow();
  const goal = rows.goals.find((r) => r._id === id);
  const draft = usePlannerText("goal:" + (id || "new"), goal?.title, goal?.description ?? "", {
    date: goal?.targetDate != null ? cal.date(goal.targetDate) : "",
    progress: String(goal?.progressPercent ?? 0),
    status: goal?.status ?? "active",
  });
  if (id && !goal) return <Missing back="goals" />;
  if (draft.review) return draft.review;
  const progress = screen === "progress";
  return (
    <>
      {progress ? (
        <section className="hero">
          <h2>
            {rows.goals.filter((g) => g.status === "completed").length} / {rows.goals.length}{" "}
            completed
          </h2>
        </section>
      ) : (
        <>
          <Form
            className={goal ? undefined : "line"}
            after={draft.clear}
            label={goal ? "Save" : "Add goal"}
            submit={(d) => {
              const title = value(d, "title"),
                date = value(d, "date");
              if (!goal) return create("goals", { title, progressPercent: 0, status: "active" });
              return update("goals", id, {
                title,
                description: value(d, "description"),
                targetDate: date ? cal.at(date) : null,
                progressPercent: Number(value(d, "progress")),
                status: value(d, "status") as Fields["goals"]["status"],
              });
            }}
          >
            {draft.notice}
            <Field label="Goal" name="title" required {...draft.title} />
            {goal && (
              <>
                <Area
                  name="description"
                  label="Description"
                  {...draft.description}
                />
                <Field
                  type="date"
                  name="date"
                  label="Target"
                  {...draft.field("date")}
                />
                <Field
                  type="number"
                  name="progress"
                  min={0}
                  max={100}
                  required
                  label="Progress (%)"
                  {...draft.field("progress")}
                />
                <Select
                  name="status"
                  label="Status"
                  {...draft.field("status")}
                  items={{
                    active: "Active",
                    completed: "Completed",
                    archived: "Archived",
                  }}
                />
              </>
            )}
          </Form>
          <To screen="progress" />
        </>
      )}
      {goal ? (
        <Button
          className="remove"
          onClick={() =>
            run(
              () => remove("goals", id),
              () => go("goals")
            )
          }
        >
          Remove
        </Button>
      ) : rows.goals.length ? (
        <div className={progress ? "stack" : "collection"}>
          {rows.goals.map((g) => (
            <To screen="goal" id={g._id} key={g._id} className="tile">
              <span className="line">
                <bdi className="tile-title grow">{g.title}</bdi>
                <small>{g.progressPercent ?? 0}%</small>
              </span>
              <progress
                aria-label={g.title}
                className="progress"
                value={g.progressPercent ?? 0}
                max={100}
              />
              {g.targetDate != null && (
                <small>
                  <bdi>{cal.date(g.targetDate)}</bdi>
                </small>
              )}
            </To>
          ))}
        </div>
      ) : (
        <Empty />
      )}
    </>
  );
}
export type Timer = {
  stopped?: boolean;
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  taskId: string | null;
  label: string | null;
};
export function elapsed(timer: Timer, now: number) {
  return Math.max(0, (timer.pausedAt ?? now) - timer.startedAt - timer.pausedMs);
}
function useClock(active: boolean) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    set(Date.now());
    const timer = setInterval(() => set(Date.now()), 250);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
const display = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
function Tracking() {
  const { rows, cal, run, create, id, focus: timer, setFocus: set } = useFlow();
  const now = useClock(!!timer && !timer.pausedAt);
  const duration = timer ? elapsed(timer, now) : 0;
  const missingTask = timer?.taskId && !rows.tasks.some((task) => task._id === timer.taskId);
  const draft = usePlannerText("focus", "", "", { taskId: "", minutes: "" });
  const taskId = draft.fields.taskId;
  const linked = rows.tasks.some((task) => task._id === taskId);
  const fields = { label: draft.title.value.trim() || null, taskId: linked ? taskId : null };
  const history = rows.focus_blocks.slice().sort((a, b) => b.startedAtMs - a.startedAtMs);
  const reset = () => {
    set(undefined);
    // Logging minutes and timing a session are independent ways to record time.
    if (!timer || !draft.fields.minutes) draft.clear();
  };
  return (
    <>
      <section className="hero">
        {timer ? (
          <>
            <h2 dir="auto">{timer.label ?? "Focus"}</h2>
            <strong className="feature" dir="ltr">
              {display(duration)}
            </strong>
            {duration > 28800000 && (
              <p>Sessions can be up to eight hours.</p>
            )}
            <div className="line">
              {timer.stopped ? (
                <Button
                  className="primary"
                  disabled={duration < 1 || duration > 28800000}
                  onClick={() =>
                    run(async () => {
                      await create("focus_blocks", {
                        startedAtMs: timer.startedAt,
                        taskId: missingTask ? null : timer.taskId,
                        label: timer.label,
                        durationMs: duration,
                      });
                      reset();
                    })
                  }
                >
                  {missingTask ? "Save without the task" : "Save elapsed time"}
                </Button>
              ) : (
                <>
                  <Button
                    onClick={() =>
                      set(
                        timer.pausedAt
                          ? {
                              ...timer,
                              pausedAt: null,
                              pausedMs: timer.pausedMs + Date.now() - timer.pausedAt,
                            }
                          : { ...timer, pausedAt: Date.now() }
                      )
                    }
                  >
                    {timer.pausedAt ? "Resume" : "Pause"}
                  </Button>
                  <Button
                    onClick={() => {
                      set({ ...timer, pausedAt: timer.pausedAt ?? Date.now(), stopped: true });
                    }}
                  >
                    Stop
                  </Button>
                </>
              )}
              <Button
                onClick={() => {
                  if (confirm("Discard this session?")) reset();
                }}
              >
                Discard
              </Button>
            </div>
          </>
        ) : (
          <>
            {draft.notice}
            <Field label="Focus on" {...draft.title} maxLength={120} />
            {taskId && !linked && <p>The linked task is no longer available. Choose another or save without it.</p>}
            <Select
              label="Link task"
              items={{
                "": "—",
                ...Object.fromEntries(rows.tasks.map((task) => [task._id, task.title])),
              }}
              {...draft.field("taskId")}
              value={fields.taskId ?? ""}
            />
            <Button
              className="primary"
              onClick={() => set({ ...fields, startedAt: Date.now(), pausedAt: null, pausedMs: 0 })}
            >
              Start focus
            </Button>
            <Form
              clear
              primary={false}
              after={reset}
              className="line"
              label="Log minutes"
              submit={(d) => {
                const durationMs = Number(value(d, "minutes")) * 60000;
                return create("focus_blocks", {
                  ...fields,
                  durationMs,
                  startedAtMs: Date.now() - durationMs,
                });
              }}
            >
              <Field
                name="minutes"
                {...draft.field("minutes")}
                label="Minutes"
                type="number"
                required
                min={1}
                max={480}
              />
            </Form>
          </>
        )}
      </section>
      <Links to={["movement", "breathwork"]} />
      <h2>
        {Math.round(history.reduce((sum, b) => sum + b.durationMs, 0) / 60000)}{" "}
        minutes total
      </h2>
      {!history.length && <Empty />}
      {history.map((b) => (
        <div className="row" aria-current={b._id === id ? "true" : undefined} key={b._id}>
          <bdi>{b.label ?? "Focus"}</bdi>
          <small dir="ltr">
            {cal.date(b.startedAtMs)} · {display(b.durationMs)}
          </small>
        </div>
      ))}
    </>
  );
}
function Exercise({ breath }: { breath: boolean }) {
  const { go } = useFlow();
  const [kind, choose] = useState("shoulders");
  const [timer, set] = useState<Timer>();
  const now = useClock(!!timer && !timer.pausedAt);
  const steps = breath
    ? ["Inhale", "Exhale"]
    : kind === "hands"
      ? [
          "Rest your hands.",
          "Gently spread your fingers.",
          "Relax your fingers.",
        ]
      : [
          "Sit comfortably.",
          "Lift your shoulders gently.",
          "Let them settle.",
        ];
  const seconds = timer ? Math.floor(elapsed(timer, now) / 1000) : 0;
  const length = breath ? 4 : 10,
    step = Math.floor(seconds / length);
  const done = !breath && step >= steps.length;
  function start(offset = 0) {
    set({
      startedAt: Date.now() - offset * 1000,
      pausedMs: 0,
      pausedAt: null,
      taskId: null,
      label: null,
    });
  }
  return (
    <section className="hero">
      <Mascot pose={timer && !done ? "steady" : "resting"} />
      {!timer || done ? (
        <>
          {done && <h2>Finished</h2>}
          {!breath && (
            <Select
              label="Exercise"
              items={{ shoulders: "Shoulders", hands: "Hands" }}
              value={kind}
              onChange={(e) => choose(e.target.value)}
            />
          )}
          <Button className="primary" onClick={() => start()}>
            Start
          </Button>
        </>
      ) : (
        <>
          <h2 aria-live="polite">{steps[step % steps.length]}</h2>
          <strong dir="ltr">{length - (seconds % length)}</strong>
          <Button
            className="primary"
            onClick={() =>
              set(
                timer.pausedAt
                  ? {
                      ...timer,
                      pausedAt: null,
                      pausedMs: timer.pausedMs + Date.now() - timer.pausedAt,
                    }
                  : { ...timer, pausedAt: Date.now() }
              )
            }
          >
            {timer.pausedAt ? "Resume" : "Pause"}
          </Button>
          {!breath && (
            <Button onClick={() => start((step + 1) * length)}>Next step</Button>
          )}
        </>
      )}
      <Button onClick={() => go("tracking")}>Stop and exit</Button>
    </section>
  );
}
