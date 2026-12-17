import { useState } from "react";
import { fail, type Level, type Row, uuid } from "@/lib/insforge/flow/contract";
import { emptyPage } from "@/lib/insforge/flow/markdown";
import { Agenda } from "./Calendar";
import { HabitStrip } from "./Life";
import { MarkdownEditor } from "./Pages";
import { Reminders } from "./Personal";
import {
  Area,
  Button,
  Empty,
  Field,
  Form,
  Links,
  levels,
  Missing,
  Remove,
  Select,
  Sheet,
  statuses,
  To,
  useFlow,
  value,
} from "./ui";

import { Mascot } from "./Zen";

type Task = Row<"tasks">;
type Note = Row<"notes">;
const weight = { high: 0, medium: 1, low: 2 };
export function ordered(a: Task, b: Task) {
  return (
    Number(b.flexibility === "fixed") - Number(a.flexibility === "fixed") ||
    weight[a.priority] - weight[b.priority] ||
    a.createdAt - b.createdAt ||
    a._id.localeCompare(b._id)
  );
}
const open = (task: Task) => task.status === "todo" || task.status === "in_progress";
const titleOf = (n: Note) => n.title.trim().toLowerCase();
function matches(task: Task, project: Note) {
  return task.projectId
    ? task.projectId === project._id || task.projectId === titleOf(project).replace(/\s+/g, "-")
    : task.projectName?.trim().toLowerCase() === titleOf(project);
}
export function Tasks() {
  const { screen, rows, t, go, id, day, cal, create } = useFlow();
  const [selected, setSelected] = useState(screen === "tasks" ? id : "");
  if (screen === "dump") return <Capture />;
  const tasks = rows.tasks.slice().sort(ordered);
  const active = tasks.filter(open);
  if (screen === "today") {
    const current = active.filter((r) => r.dueAt == null || cal.date(r.dueAt) === day);
    const earlier = active.filter((r) => r.dueAt != null && cal.date(r.dueAt) < day);
    const plan = rows.day_plans.find((r) => r.localDate === day);
    const next =
      plan?.topTaskIds?.map((key) => active.find((r) => r._id === key)).find(Boolean) ?? current[0];
    return (
      <>
        <section className="hero">
          <div className="hero-head">
            <div className="hero-body">
              <h2 className="eyebrow">{t("Next up", "הבא בתור")}</h2>
              {next ? (
                <TaskRow task={next} />
              ) : (
                <p className="feature">{t("What’s one small step?", "מה הצעד הקטן הבא?")}</p>
              )}
              {next?.description && (
                <p dir="auto" className="quiet">
                  {next.description}
                </p>
              )}
              {!next && (
                <p className="quiet">
                  {t(
                    "Add one small thing, or empty your head first and sort it later.",
                    "אפשר להוסיף דבר קטן, או לכתוב הכול ולעשות סדר אחר כך."
                  )}
                </p>
              )}
              {next && (
                <div className="line">
                  {next.timeEstimate != null && (
                    <span className="chip">
                      <bdi>{next.timeEstimate}</bdi> {t("min", "דק׳")}
                    </span>
                  )}
                  {next.energy && (
                    <span className="chip">
                      {t("Energy", "אנרגיה")} · {levels(t)[next.energy]}
                    </span>
                  )}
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
              <small>{next ? t("Steady", "יציב") : t("Resting", "במנוחה")}</small>
            </div>
          </div>
          <Links to={["tracking", "plan", "dump"]} primary={next ? "tracking" : undefined} />
        </section>
        {plan?.intention && (
          <section>
            <h2>{t("Intention", "כוונה")}</h2>
            <p dir="auto">{plan.intention}</p>
          </section>
        )}
        {plan?.energy && (
          <section>
            <h2>{t("Energy", "אנרגיה")}</h2>
            <p>{levels(t)[plan.energy]}</p>
          </section>
        )}
        <section>
          <h2>{t("Tasks", "משימות")}</h2>
          <QuickAdd primary={!next} />
          {current
            .filter((task) => task !== next)
            .map((task) => (
              <TaskRow key={task._id} task={task} />
            ))}
        </section>
        {!!earlier.length && (
          <section>
            <h2>{t("From earlier", "מימים קודמים")}</h2>
            {earlier.map((task) => (
              <TaskRow key={task._id} task={task} bring />
            ))}
          </section>
        )}
        <Reminders />
        <section>
          <h2>{t("Agenda", "סדר היום")}</h2>
          <Agenda day={day} />
          <Links to={["calendar", "daily", "weekly"]} />
        </section>
        <section>
          <h2>{t("Habits", "הרגלים")}</h2>
          <HabitStrip />
          <To screen="habits" />
        </section>
      </>
    );
  }
  if (screen === "projects" || screen === "project" || screen === "board") {
    const projects = rows.notes.filter((n) => n.pageType === "project");
    if (screen === "projects")
      return (
        <>
          <Form
            className="line"
            clear
            label={t("Create project", "יצירת פרויקט")}
            submit={async (data) =>
              go(
                "project",
                await create("notes", {
                  title: value(data, "title"),
                  body: emptyPage("project"),
                  pageType: "project",
                })
              )
            }
          >
            <Field name="title" label={t("Project name", "שם הפרויקט")} required />
          </Form>
          {!projects.length && <Empty />}
          <div className="collection">
            {projects.map((p) => {
              const linked = tasks.filter((r) => matches(r, p));
              const count = linked.filter(open).length;
              const done = linked.filter((r) => r.status === "done").length;
              return (
                <To className="tile" screen="project" id={p._id} key={p._id}>
                  <bdi className="tile-title">{p.title}</bdi>
                  <small>
                    {count} {t("open", "פתוחות")} · {done} {t("done", "הושלמו")}
                  </small>
                  <progress
                    className="progress"
                    aria-label={p.title}
                    value={done}
                    max={linked.length || 1}
                  />
                </To>
              );
            })}
          </div>
        </>
      );
    const project = projects.find((p) => p._id === id);
    if (!project) return <Missing back="projects" />;
    const linked = tasks.filter((task) => matches(task, project));
    if (screen === "board") return <Board tasks={linked} project={project} />;
    return (
      <>
        <To screen="board" id={id} />
        <MarkdownEditor note={project} />
        <QuickAdd project={project} />
        {linked.map((task) => (
          <TaskRow key={task._id} task={task} removable />
        ))}
      </>
    );
  }
  const task = tasks.find((task) => task._id === selected);
  return (
    <>
      <Links segmented to={["tasks", "priority", "energy", "checklists", "projects"]} />
      {screen === "tasks" ? (
        <>
          <QuickAdd />
          {(["open", "completed", "cancelled"] as const).map((group) => {
            const list = tasks.filter((r) =>
              group === "open"
                ? open(r)
                : group === "completed"
                  ? r.status === "done"
                  : r.status === "cancelled"
            );
            if (group === "cancelled" && !list.length) return null;
            return (
              <section key={group}>
                <h2>
                  {group === "open"
                    ? t("Open", "פתוחות")
                    : group === "completed"
                      ? t("Completed", "הושלמו")
                      : t("Cancelled", "בוטלו")}{" "}
                  · {list.length}
                </h2>
                {!list.length && <Empty />}
                {list.map((task) => (
                  <TaskRow key={task._id} task={task} select={setSelected} removable />
                ))}
              </section>
            );
          })}
          {task && <TaskSheet task={task} close={() => setSelected("")} />}
        </>
      ) : screen === "checklists" ? (
        active.length ? (
          active.map((task, index) => <Steps key={task._id} task={task} primary={index === 0} />)
        ) : (
          <Empty />
        )
      ) : (
        <Calibration tasks={active} field={screen === "energy" ? "energy" : "priority"} />
      )}
    </>
  );
}
function TaskRow({
  task,
  removable,
  select,
  bring,
}: {
  task: Task;
  removable?: boolean;
  select?: (id: string) => void;
  bring?: boolean;
}) {
  const { t, run, tick, remove, update, cal, day } = useFlow();
  return (
    <div className="row" data-task={task._id}>
      <label className="check">
        <input
          aria-label={task.title}
          type="checkbox"
          checked={task.status === "done"}
          onChange={() => run(() => tick(task))}
        />
      </label>
      <Button
        className="text grow"
        dir="auto"
        onClick={() => (select ? select(task._id) : run(() => tick(task)))}
      >
        {task.title}
      </Button>
      {task.flexibility === "fixed" && <small>{t("Fixed", "קבועה")}</small>}
      {bring && (
        <Button onClick={() => run(() => update("tasks", task._id, { dueAt: cal.at(day) }))}>
          {t("Bring to today", "העברה להיום")}
        </Button>
      )}
      {removable && <Remove onClick={() => remove("tasks", task._id)} />}
    </div>
  );
}
function QuickAdd({ project, primary = !project }: { project?: Note; primary?: boolean }) {
  const { create, day, cal, t } = useFlow();
  return (
    <Form
      clear
      primary={primary}
      className="line"
      label={t("Add task", "הוספת משימה")}
      submit={(data) =>
        create("tasks", {
          title: value(data, "task"),
          status: "todo",
          priority: "medium",
          dueAt: cal.at(day),
          ...(project && { projectId: project._id, projectName: project.title }),
        })
      }
    >
      <Field
        label={t("Quick add", "הוספה מהירה")}
        required
        maxLength={500}
        name="task"
        placeholder={t("A small thing to do", "משימה קטנה לביצוע")}
      />
    </Form>
  );
}
function TaskSheet({ task, close }: { task: Task; close: () => void }) {
  const { rows, t, cal, update } = useFlow();
  const projects = rows.notes.filter((n) => n.pageType === "project");
  const current = projects.find((p) => matches(task, p));
  return (
    <Sheet close={close} label={t("Task details", "פרטי משימה")}>
      <Form
        after={close}
        submit={(d) => {
          const status = value(d, "status") as Task["status"],
            due = value(d, "due"),
            projectId = value(d, "project") || null;
          return update("tasks", task._id, {
            title: value(d, "title"),
            description: value(d, "description") || null,
            status,
            completedAt: status === "done" ? (task.completedAt ?? Date.now()) : null,
            dueAt: due ? cal.at(due) : null,
            priority: value(d, "priority") as Level,
            energy: (value(d, "energy") as Level) || null,
            timeEstimate: Number(value(d, "duration")) || null,
            flexibility: (value(d, "flex") as Task["flexibility"]) || null,
            projectId,
            projectName:
              projects.find((p) => p._id === projectId)?.title ??
              (projectId === task.projectId ? task.projectName : null) ??
              null,
          });
        }}
      >
        <Field required name="title" label={t("Title", "כותרת")} defaultValue={task.title} />
        <Select
          name="project"
          label={t("Project", "פרויקט")}
          items={{
            "": t("None", "ללא"),
            ...(task.projectId && !current
              ? { [task.projectId]: task.projectName || t("Previous project", "פרויקט קודם") }
              : {}),
            ...Object.fromEntries(projects.map((n) => [n._id, n.title])),
          }}
          defaultValue={current?._id ?? task.projectId ?? ""}
        />
        <Area
          name="description"
          label={t("Description", "תיאור")}
          defaultValue={task.description ?? ""}
        />
        <div className="tiles">
          <Select
            name="priority"
            label={t("Priority", "עדיפות")}
            items={levels(t)}
            defaultValue={task.priority}
          />
          <Select
            name="energy"
            label={t("Energy", "אנרגיה")}
            items={{ "": "—", ...levels(t) }}
            defaultValue={task.energy ?? ""}
          />
          <Field
            name="due"
            type="date"
            label={t("Due day", "תאריך יעד")}
            defaultValue={task.dueAt == null ? "" : cal.date(task.dueAt)}
          />
          <Field
            name="duration"
            type="number"
            min={1}
            label={t("Minutes", "דקות")}
            defaultValue={task.timeEstimate ?? ""}
          />
          <Select
            name="flex"
            label={t("Flexibility", "גמישות")}
            defaultValue={task.flexibility ?? ""}
            items={{ "": "—", fixed: t("Fixed", "קבועה"), elastic: t("Flexible", "גמישה") }}
          />
          <Select
            name="status"
            label={t("Status", "מצב")}
            items={statuses(t)}
            defaultValue={task.status}
          />
        </div>
      </Form>
    </Sheet>
  );
}
function Calibration({ tasks, field }: { tasks: Task[]; field: "energy" | "priority" }) {
  const { t, run, update } = useFlow();
  const [filter, setFilter] = useState("");
  const shown = tasks.filter((task) => !filter || task[field] === filter);
  return (
    <>
      <Select
        label={t("Filter", "סינון")}
        items={{ "": t("All", "הכול"), ...levels(t) }}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {!shown.length && <Empty />}
      {shown.map((task) => (
        <div key={task._id} className="row">
          <span className="grow" dir="auto">
            {task.title}
          </span>
          {task.flexibility === "fixed" && <small>{t("Fixed", "קבועה")}</small>}
          <Select
            label={field === "energy" ? t("Energy", "אנרגיה") : t("Priority", "עדיפות")}
            items={field === "energy" ? { "": "—", ...levels(t) } : levels(t)}
            value={task[field] ?? ""}
            onChange={(e) =>
              run(() => update("tasks", task._id, { [field]: e.target.value || null }))
            }
          />
        </div>
      ))}
    </>
  );
}
function Steps({ task, primary }: { task: Task; primary: boolean }) {
  const { t, update, run } = useFlow();
  const steps = task.checklist ?? [];
  const save = (checklist: Task["checklist"]) => update("tasks", task._id, { checklist });
  return (
    <section>
      <h2 dir="auto">{task.title}</h2>
      {steps.map((step) => (
        <div key={step.id} className="row">
          <label dir="auto">
            <input
              type="checkbox"
              checked={step.completed}
              onChange={() =>
                run(() =>
                  save(
                    steps.map((s) => (s.id === step.id ? { ...step, completed: !s.completed } : s))
                  )
                )
              }
            />
            {step.text}
          </label>
          <Button
            onClick={() => {
              if (confirm(t("Remove this step?", "להסיר את השלב?")))
                run(() => save(steps.filter((s) => s.id !== step.id)));
            }}
          >
            {t("Remove", "הסרה")}
          </Button>
        </div>
      ))}
      <Form
        clear
        primary={primary}
        className="line"
        label={t("Add", "הוספה")}
        submit={(d) => save([...steps, { id: uuid(), text: value(d, "step"), completed: false }])}
      >
        <Field name="step" required label={t("New step", "שלב חדש")} />
      </Form>
    </section>
  );
}
function Board({ tasks, project }: { tasks: Task[]; project: Note }) {
  const { t, run, update } = useFlow();
  const move = (id: string, status: Task["status"]) => {
    if (tasks.some((task) => task._id === id))
      run(() =>
        update("tasks", id, { status, completedAt: status === "done" ? Date.now() : null })
      );
  };
  return (
    <>
      <To screen="project" id={project._id}>
        {project.title}
      </To>
      <div className="tiles board">
        {(Object.keys(statuses(t)) as Task["status"][]).map((status) => (
          <fieldset
            aria-label={statuses(t)[status]}
            key={status}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              move(e.dataTransfer.getData("application/tempo-task"), status);
            }}
          >
            <h2>{statuses(t)[status]}</h2>
            {tasks
              .filter((r) => r.status === status)
              .map((task) => (
                <div key={task._id}>
                  <Button
                    onClick={() => move(task._id, status === "done" ? "todo" : "done")}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("application/tempo-task", task._id)}
                  >
                    <bdi>{task.title}</bdi>
                  </Button>
                  <Select
                    label={t("Move to", "העברה אל")}
                    items={statuses(t)}
                    value={status}
                    onChange={(e) => move(task._id, e.target.value as Task["status"])}
                  />
                </div>
              ))}
          </fieldset>
        ))}
      </div>
    </>
  );
}
export function Capture() {
  const { t, day, create, client, uid, cal, run, go, screen } = useFlow();
  const [text, set] = useState("");
  const [rows, propose] = useState<
    { id: string; sourceLine: string; title: string; decision: "keep" | "drop" }[]
  >([]);
  const [keep, toggle] = useState(false);
  const [noteId, setNoteId] = useState(uuid);
  const [planDay] = useState(day);
  const [saved, setSaved] = useState(false);
  const accepted = rows.filter((r) => r.decision === "keep");
  if (!rows.length)
    return (
      <section className="capture">
        <p className="quiet">
          {t(
            "One thought per line. Review before adding anything.",
            "מחשבה אחת בכל שורה. אפשר לעבור על הכול לפני ההוספה."
          )}
        </p>
        <Area
          label={t("What’s on your mind?", "מה עובר לך בראש?")}
          rows={8}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        {screen === "dump" && (
          <label>
            <input type="checkbox" checked={keep} onChange={(e) => toggle(e.target.checked)} />
            {t("Also keep the original as a note", "שמירת המקור גם כדף")}
          </label>
        )}
        <Button
          className="primary"
          disabled={!text.trim()}
          onClick={() =>
            propose(
              text
                .split(/\r?\n/)
                .filter((s) => s.trim())
                .map((sourceLine) => ({
                  id: uuid(),
                  sourceLine,
                  title: sourceLine.trim(),
                  decision: "keep",
                }))
            )
          }
        >
          {t("Review tasks", "בדיקת משימות")}
        </Button>
      </section>
    );
  return (
    <section>
      <h2>{t("Review for today", "סקירה להיום")}</h2>
      {rows.map((r, i) => (
        <div className="row proposal" key={r.id}>
          <Field
            label={String(i + 1)}
            disabled={r.decision === "drop"}
            maxLength={500}
            value={r.title}
            onChange={(e) =>
              propose(rows.map((x) => (x === r ? { ...r, title: e.target.value } : x)))
            }
          />
          <Button
            onClick={() =>
              propose(
                rows.map((x) =>
                  x === r ? { ...r, decision: x.decision === "keep" ? "drop" : "keep" } : x
                )
              )
            }
          >
            {r.decision === "keep" ? t("Drop", "ויתור") : t("Restore", "שחזור")}
          </Button>
        </div>
      ))}
      {saved && <output>{t("Original note saved.", "דף המקור נשמר.")}</output>}
      <Button
        className="primary"
        disabled={
          !accepted.length ||
          accepted.length > 100 ||
          accepted.some((r) => !r.title.trim() || r.title.length > 500)
        }
        onClick={() =>
          run(
            async () => {
              if (keep && !saved) {
                await create(
                  "notes",
                  { title: t("Brain dump", "כל מה שבראש"), body: text, pageType: "brain-dump" },
                  noteId
                );
                setSaved(true);
              }
              const result = await client.addPlan(
                uid,
                accepted.map((r) => ({ id: r.id, title: r.title.trim(), dueAt: cal.at(planDay) }))
              );
              if (
                result.length !== accepted.length ||
                result.some((id, i) => id !== accepted[i].id)
              )
                fail("unconfirmed");
            },
            () => go("tasks")
          )
        }
      >
        {t("Add to plan", "הוספה לתוכנית")} ({accepted.length})
      </Button>
      <Button
        onClick={() => {
          setNoteId(uuid());
          setSaved(false);
          propose([]);
        }}
      >
        {t("Start over", "התחלה מחדש")}
      </Button>
    </section>
  );
}
