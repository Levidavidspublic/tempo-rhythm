import { useContext, useEffect, useState } from "react";
import type { Fields } from "@/lib/insforge/flow/contract";
import { Area, Button, Empty, Field, Form, Links, Missing, Select, Sheet, To, elapsed, useFlow, value } from "./ui";

import { look, put } from "@/lib/self/look";
import { Drafts, RemovedDrafts, usePlannerText } from "./Pages";
import { Item, ItemGroup } from "@/components/ui/item";
import { Card } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Progress } from "@/components/ui/progress";
import { ChevronRight, ListChecks } from "lucide-react";
import { DayRing, dayWords } from "../habits/DayRing";
import { Mascot } from "./Zen";

import { Habits } from "../habits/Habits";
export { HabitStrip } from "../habits/Habits";

export function Life() {
  const { screen } = useFlow();
  if (screen === "tracking") return <Tracking />;
  if (screen === "movement" || screen === "breathwork")
    return <Exercise breath={screen === "breathwork"} />;
  if (screen === "routine" || screen === "routines") return <Routines />;
  if (screen === "goal" || screen === "goals" || screen === "progress") return <Goals />;
  return <Habits />;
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
    <div className="habit-layout">
      <div>
        {routine ? (
          <div className="stack">
            <h2 dir="auto">{routine.title}</h2>
            <Progress aria-label={routine.title} value={step} max={steps.length || 1} />
            <span className="quiet">{step} of {steps.length} done</span>
            <h2 aria-live="polite" dir="auto">{steps[step] ?? "All done"}</h2>
            <div className="line">
              <Button className="primary" disabled={step === steps.length} onClick={() => move(step + 1)}>
                Next
              </Button>
              <Button onClick={() => move(0)}>Restart</Button>
            </div>
          </div>
        ) : rows.flow_items.length ? (
          <ItemGroup>
            {rows.flow_items.map((r) => {
              const lines = r.body.split("\n").filter((line) => line.trim());
              return (
                <Item role="listitem" key={r._id}>
                  <ListChecks aria-hidden="true" />
                  <To id={r._id} screen="routine" className="text grow">
                    <span className="habit-name grow">
                      <strong><bdi>{r.title}</bdi></strong>
                      <small>{lines.length} {lines.length === 1 ? "step" : "steps"}. First: <bdi>{lines[0]}</bdi></small>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </To>
                </Item>
              );
            })}
          </ItemGroup>
        ) : (
          <Empty>What you add will show up here. Name a routine and write one step per line.</Empty>
        )}
      </div>
      <aside>
        <Card className="habit-peek">
          <h2>{routine ? "Edit" : "New routine"}</h2>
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
          {routine && (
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
          )}
        </Card>
      </aside>
    </div>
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
  if (id && !goal) return <><RemovedDrafts kind="goal" /><Missing back="goals" /></>;
  if (draft.review) return draft.review;
  const progress = screen === "progress";
  return (
    <div className="habit-layout">
      <div className="stack">
        {!id && <RemovedDrafts kind="goal" />}
        {progress ? (
          <h2>{rows.goals.filter((g) => g.status === "completed").length} / {rows.goals.length} completed</h2>
        ) : <To className="link" screen="progress" />}
        {!rows.goals.length && (
          <Empty>What you add will show up here. {progress ? "Open Goals to add one." : "Give your first goal a name."}</Empty>
        )}
        {(["active", "completed", "archived"] as const).map(status => {
          const group = rows.goals.filter(g => (g.status ?? "active") === status);
          return group.length > 0 && (
            <div className="habit-group" key={status}>
              <h2>{{active:"Active", completed:"Completed", archived:"Archived"}[status]}</h2>
              <ItemGroup>
                {group.map(g => {
                  const percent = g.progressPercent ?? 0;
                  return (
                    <Item key={g._id} role="listitem" aria-current={id === g._id}>
                      {!progress && <DayRing fraction={percent / 100} done={status === "completed"} />}
                      <To screen="goal" id={g._id} className="text grow">
                        <span className="habit-name grow">
                          <strong><bdi>{g.title}</bdi></strong>
                          <small>{percent}% · {g.targetDate == null ? "No target day" : "By " + dayWords(cal.date(g.targetDate))}</small>
                        </span>
                        <ChevronRight aria-hidden="true" />
                      </To>
                      <Progress aria-label={g.title} value={percent} />
                    </Item>
                  );
                })}
              </ItemGroup>
            </div>
          );
        })}
      </div>
      {!progress && (
        <aside>
          <Card className="habit-peek">
            <h2>{goal ? "Edit" : "New goal"}</h2>
            <Form
              className="habit-form"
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
                  <div className="stack">
                    <span>Target</span>
                    <DatePicker label="Target" name="date" value={draft.fields.date}
                      onValueChange={(date) => draft.change({date})} />
                    {draft.fields.date && (
                      <Button className="link" onClick={() => draft.change({date:""})}>Clear target</Button>
                    )}
                  </div>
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
            {goal && (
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
            )}
          </Card>
        </aside>
      )}
    </div>
  );
}
// Tracking closes the timer without rewriting the person's journal.
const endedKey = (uid: string, start: number) => "tempo:focus-ended:" + uid + ":" + start;

export function useEndedSessions() {
  const { uid, mock } = useFlow();
  const drafts = useContext(Drafts);
  return {
    has: (start: number) => drafts?.endedSessions?.has(start) ||
      (!mock && (look("localStorage", endedKey(uid, start)) === "1" ||
        look("sessionStorage", endedKey(uid, start)) === "1")),
    add(start: number) {
      if (drafts) {
        drafts.endedSessions ??= new Set();
        drafts.endedSessions.add(start);
      }
      if (!mock && !put("localStorage", endedKey(uid, start), "1"))
        put("sessionStorage", endedKey(uid, start), "1");
    },
  };
}

export type Timer = {
  beside?: true;
  stopped?: boolean;
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  taskId: string | null;
  label: string | null;
};
export { elapsed } from "./ui";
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
  const ended = useEndedSessions();
  const now = useClock(!!timer && !timer.pausedAt);
  const [discarding, confirmDiscard] = useState(false);
  const duration = timer ? elapsed(timer, now) : 0;
  const missingTask = timer?.taskId && !rows.tasks.some((task) => task._id === timer.taskId);
  const draft = usePlannerText("focus", "", "", { taskId: "", minutes: "" });
  const taskId = draft.fields.taskId;
  const linked = rows.tasks.some((task) => task._id === taskId);
  const fields = { label: draft.title.value.trim() || null, taskId: linked ? taskId : null };
  const history = rows.focus_blocks.slice().sort((a, b) => b.startedAtMs - a.startedAtMs);
  const reset = () => {
    if (timer?.beside) ended.add(timer.startedAt);
    set(current => current?.startedAt === timer?.startedAt ? undefined : current);
    // Logging minutes and timing a session are independent ways to record time.
    if (!timer || !draft.fields.minutes) draft.clear();
  };
  return (
    <div className="habit-layout focus-layout">
      <div className="hero stack">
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
              <Button className="link" onClick={() => confirmDiscard(true)}>Discard</Button>
              {discarding && (
                <Sheet label="Discard this session?" close={() => confirmDiscard(false)}>
                  <p>This time will not be saved.</p>
                  <div className="line">
                    <Button onClick={() => confirmDiscard(false)}>Keep session</Button>
                    <Button onClick={() => { confirmDiscard(false); reset(); }}>Discard session</Button>
                  </div>
                </Sheet>
              )}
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
        <Links to={["movement", "breathwork"]} />
      </div>
      <aside>
        <h2>
          {Math.round(history.reduce((sum, b) => sum + b.durationMs, 0) / 60000)}{" "}
          minutes total
        </h2>
        {!history.length && <Empty>What you add will show up here. Start the timer or enter your minutes.</Empty>}
        {history.length > 0 && <ItemGroup>
          {history.map((b) => (
            <Item role="listitem" aria-current={b._id === id ? "true" : undefined} key={b._id}>
              <bdi className="grow">{b.label ?? "Focus"}</bdi>
              <span className="quiet" dir="ltr">
                {dayWords(cal.date(b.startedAtMs))} · {display(b.durationMs)}
              </span>
            </Item>
          ))}
        </ItemGroup>}
      </aside>
    </div>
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
    <div className="stack items-center text-center">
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
          <strong className="feature" dir="ltr">{length - (seconds % length)}</strong>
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
    </div>
  );
}
