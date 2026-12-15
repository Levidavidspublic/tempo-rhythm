import { useEffect, useState } from "react";
import type { Fields, Row } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { Area, Button, Empty, Field, Form, Links, Missing, Select, To, useFlow, value } from "./ui";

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
  const { rows, create, run, remove, t, screen } = useFlow();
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
      {compact ? date.slice(8) : check ? t("Checked", "סומן") : t("Check", "סימון")}
    </Button>
  );
}
export function HabitStrip() {
  const { rows, day, t, screen } = useFlow();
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
                  {h.cadence === "daily" ? t("Daily", "יומי") : t("Weekly", "שבועי")}
                </span>
              </div>
              <div className="dots" aria-hidden="true">
                {days.map((d) => (
                  <span key={d} data-checked={checked.has(d)} />
                ))}
              </div>
              <div className="line">
                <span className="grow quiet">
                  {t("Last 7 days", "7 ימים אחרונים")} · {days.filter((d) => checked.has(d)).length}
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
          <small>{h.cadence === "daily" ? t("Daily", "יומי") : t("Weekly", "שבועי")}</small>
          <Check habit={h} date={day} />
        </div>
      ))}
    </>
  );
}
export function Life() {
  const { screen, id, rows, t, day, go, run, update, remove, create } = useFlow();
  if (screen === "tracking") return <Tracking />;
  if (screen === "movement" || screen === "breathwork")
    return <Exercise breath={screen === "breathwork"} />;
  if (screen === "routine" || screen === "routines") return <Routines />;
  if (screen === "goal" || screen === "goals" || screen === "progress") return <Goals />;
  const habit = rows.habits.find((r) => r._id === id);
  if (id && !habit) return <Missing back="habits" />;
  return (
    <>
      <Form
        className="line"
        clear={!habit}
        label={habit ? t("Save", "שמירה") : t("Add habit", "הוספת הרגל")}
        submit={(d) => {
          const fields = {
            name: value(d, "name"),
            cadence: value(d, "cadence") as "daily" | "weekly",
          };
          return habit ? update("habits", id, fields) : create("habits", fields);
        }}
      >
        <Field name="name" required label={t("Habit", "הרגל")} defaultValue={habit?.name} />
        <Select
          name="cadence"
          label={t("How often", "תדירות")}
          defaultValue={habit?.cadence}
          items={{ daily: t("Daily", "יומי"), weekly: t("Weekly", "שבועי") }}
        />
      </Form>
      {habit ? (
        <>
          <h2>{t("Last six weeks", "ששת השבועות האחרונים")}</h2>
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
            {t("Remove", "הסרה")}
          </Button>
        </>
      ) : (
        <HabitStrip />
      )}
    </>
  );
}
function Routines() {
  const { rows, id, update, remove, create, run, go, t } = useFlow();
  const [step, move] = useState(0);
  const routine = rows.flow_items.find((r) => r._id === id);
  if (id && !routine) return <Missing back="routines" />;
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
          <p dir="auto">{steps[step] ?? t("All done", "סיימנו")}</p>
          <div className="line">
            <Button
              className="primary"
              disabled={step === steps.length}
              onClick={() => move(step + 1)}
            >
              {t("Next", "הבא")}
            </Button>
            <Button onClick={() => move(0)}>{t("Restart", "התחלה מחדש")}</Button>
          </div>
        </section>
      )}
      <Form
        primary={!routine}
        clear={!routine}
        after={() => move(0)}
        label={routine ? t("Save", "שמירה") : t("Add routine", "הוספת שגרה")}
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
        <Field
          name="title"
          required
          maxLength={200}
          label={t("Name", "שם")}
          defaultValue={routine?.title}
        />
        <Area
          name="body"
          required
          maxLength={20000}
          label={t("One step per line", "שלב בכל שורה")}
          defaultValue={routine?.body}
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
          {t("Remove", "הסרה")}
        </Button>
      ) : rows.flow_items.length ? (
        <div className="collection">
          {rows.flow_items.map((r) => (
            <To key={r._id} id={r._id} screen="routine" className="tile">
              <bdi className="tile-title">{r.title}</bdi>
              <small>
                {t("Steps", "שלבים")} · {r.body.split("\n").filter((s) => s.trim()).length}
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
  const { rows, screen, id, cal, t, run, go, create, update, remove } = useFlow();
  const goal = rows.goals.find((r) => r._id === id);
  if (id && !goal) return <Missing back="goals" />;
  const progress = screen === "progress";
  return (
    <>
      {progress ? (
        <section className="hero">
          <h2>
            {rows.goals.filter((g) => g.status === "completed").length} / {rows.goals.length}{" "}
            {t("completed", "הושלמו")}
          </h2>
        </section>
      ) : (
        <>
          <Form
            className={goal ? undefined : "line"}
            clear={!goal}
            label={goal ? t("Save", "שמירה") : t("Add goal", "הוספת מטרה")}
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
            <Field label={t("Goal", "מטרה")} name="title" required defaultValue={goal?.title} />
            {goal && (
              <>
                <Area
                  name="description"
                  label={t("Description", "תיאור")}
                  defaultValue={goal.description ?? ""}
                />
                <Field
                  type="date"
                  name="date"
                  label={t("Target", "תאריך יעד")}
                  defaultValue={goal.targetDate != null ? cal.date(goal.targetDate) : ""}
                />
                <Field
                  type="number"
                  name="progress"
                  min={0}
                  max={100}
                  required
                  label={t("Progress (%)", "התקדמות (%)")}
                  defaultValue={goal.progressPercent ?? 0}
                />
                <Select
                  name="status"
                  label={t("Status", "מצב")}
                  defaultValue={goal.status}
                  items={{
                    active: t("Active", "פעילה"),
                    completed: t("Completed", "הושלמה"),
                    archived: t("Archived", "בארכיון"),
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
          {t("Remove", "הסרה")}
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
type Timer = {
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
  const { rows, t, cal, run, create, id } = useFlow();
  const [timer, set] = useState<Timer>();
  const [stopped, stop] = useState(false);
  const now = useClock(!!timer && !timer.pausedAt);
  const duration = timer ? elapsed(timer, now) : 0;
  const [label, name] = useState("");
  const [taskId, link] = useState("");
  const fields = { label: label.trim() || null, taskId: taskId || null };
  const history = rows.focus_blocks.slice().sort((a, b) => b.startedAtMs - a.startedAtMs);
  const reset = () => {
    set(undefined);
    stop(false);
    name("");
    link("");
  };
  return (
    <>
      <section className="hero">
        {timer ? (
          <>
            <h2 dir="auto">{timer.label ?? t("Focus", "מיקוד")}</h2>
            <strong className="feature" dir="ltr">
              {display(duration)}
            </strong>
            {duration > 28800000 && (
              <p>{t("Sessions can be up to eight hours.", "משך המפגש מוגבל לשמונה שעות.")}</p>
            )}
            <div className="line">
              {stopped ? (
                <Button
                  className="primary"
                  disabled={duration < 1 || duration > 28800000}
                  onClick={() =>
                    run(
                      () =>
                        create("focus_blocks", {
                          startedAtMs: timer.startedAt,
                          taskId: timer.taskId,
                          label: timer.label,
                          durationMs: duration,
                        }),
                      reset
                    )
                  }
                >
                  {t("Save elapsed time", "שמירת הזמן")}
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
                    {timer.pausedAt ? t("Resume", "המשך") : t("Pause", "השהיה")}
                  </Button>
                  <Button
                    onClick={() => {
                      set({ ...timer, pausedAt: timer.pausedAt ?? Date.now() });
                      stop(true);
                    }}
                  >
                    {t("Stop", "עצירה")}
                  </Button>
                </>
              )}
              <Button
                onClick={() => {
                  if (confirm(t("Discard this session?", "לוותר על המפגש?"))) reset();
                }}
              >
                {t("Discard", "ויתור")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <Field
              label={t("Focus on", "נושא המיקוד")}
              value={label}
              maxLength={120}
              onChange={(e) => name(e.target.value)}
            />
            <Select
              label={t("Link task", "קישור למשימה")}
              items={{
                "": "—",
                ...Object.fromEntries(rows.tasks.map((task) => [task._id, task.title])),
              }}
              value={taskId}
              onChange={(e) => link(e.target.value)}
            />
            <Button
              className="primary"
              onClick={() => set({ ...fields, startedAt: Date.now(), pausedAt: null, pausedMs: 0 })}
            >
              {t("Start focus", "התחלת מיקוד")}
            </Button>
            <Form
              clear
              primary={false}
              after={reset}
              className="line"
              label={t("Log minutes", "רישום דקות")}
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
                label={t("Minutes", "דקות")}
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
        {t("minutes total", "דקות בסך הכול")}
      </h2>
      {!history.length && <Empty />}
      {history.map((b) => (
        <div className="row" aria-current={b._id === id ? "true" : undefined} key={b._id}>
          <bdi>{b.label ?? t("Focus", "מיקוד")}</bdi>
          <small dir="ltr">
            {cal.date(b.startedAtMs)} · {display(b.durationMs)}
          </small>
        </div>
      ))}
    </>
  );
}
function Exercise({ breath }: { breath: boolean }) {
  const { t, go } = useFlow();
  const [kind, choose] = useState("shoulders");
  const [timer, set] = useState<Timer>();
  const now = useClock(!!timer && !timer.pausedAt);
  const steps = breath
    ? [t("Inhale", "שאיפה"), t("Exhale", "נשיפה")]
    : kind === "hands"
      ? [
          t("Rest your hands.", "להניח את כפות הידיים."),
          t("Gently spread your fingers.", "לפרוש את האצבעות בעדינות."),
          t("Relax your fingers.", "לשחרר את האצבעות."),
        ]
      : [
          t("Sit comfortably.", "לשבת בנוחות."),
          t("Lift your shoulders gently.", "להרים כתפיים בעדינות."),
          t("Let them settle.", "להרפות את הכתפיים."),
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
          {done && <h2>{t("Finished", "סיימנו")}</h2>}
          {!breath && (
            <Select
              label={t("Exercise", "תרגיל")}
              items={{ shoulders: t("Shoulders", "כתפיים"), hands: t("Hands", "כפות ידיים") }}
              value={kind}
              onChange={(e) => choose(e.target.value)}
            />
          )}
          <Button className="primary" onClick={() => start()}>
            {t("Start", "התחלה")}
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
            {timer.pausedAt ? t("Resume", "המשך") : t("Pause", "השהיה")}
          </Button>
          {!breath && (
            <Button onClick={() => start((step + 1) * length)}>{t("Next step", "השלב הבא")}</Button>
          )}
        </>
      )}
      <Button onClick={() => go("tracking")}>{t("Stop and exit", "עצירה ויציאה")}</Button>
    </section>
  );
}
