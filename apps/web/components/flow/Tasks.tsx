import { useRef, useState } from "react";
import { Agents } from "./Agents";
import { type Level, type Proposal, type Row, uuid } from "@/lib/insforge/flow/contract";
import { emptyPage } from "@/lib/insforge/flow/markdown";
import { callFlow } from "@/lib/insforge/flow/operations";
import { Capture, useCards } from "./Capture";
import { MarkdownEditor, usePlannerText } from "./Pages";
import { ProposalCard } from "./ProposalCard";
import { Today } from "./Today";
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
export const open = (task: Task) => task.status === "todo" || task.status === "in_progress";
const titleOf = (n: Note) => n.title.trim().toLowerCase();
function matches(task: Task, project: Note) {
  return task.projectId
    ? task.projectId === project._id || task.projectId === titleOf(project).replace(/\s+/g, "-")
    : task.projectName?.trim().toLowerCase() === titleOf(project);
}
export function Tasks() {
  const { screen, rows, id } = useFlow();
  const [selected, setSelected] = useState(screen === "tasks" ? id : "");
  if (screen === "dump") return <Capture />;
  if (screen === "today") return <Today />;
  const tasks = rows.tasks.slice().sort(ordered);
  const active = tasks.filter(open);
  if (screen === "projects" || screen === "project" || screen === "board") {
    const projects = rows.notes.filter((n) => n.pageType === "project");
    if (screen === "projects")
      return (
        <>
          <NewProject />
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
                    {count} open · {done} done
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
                    ? "Open"
                    : group === "completed"
                      ? "Completed"
                      : "Cancelled"}{" "}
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
export function TaskRow({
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
  const { run, tick, remove, update, cal, day } = useFlow();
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
      {task.flexibility === "fixed" && <small>Fixed</small>}
      {bring && (
        <Button onClick={() => run(() => update("tasks", task._id, { dueAt: cal.at(day) }))}>
          Bring to today
        </Button>
      )}
      {removable && <Remove onClick={() => remove("tasks", task._id)} />}
    </div>
  );
}
export function QuickAdd({ project, primary = !project }: { project?: Note; primary?: boolean }) {
  const { create, day, cal } = useFlow();
  const text = usePlannerText("add:" + (project?._id ?? "inbox"));
  return (
    <Form
      after={text.clear}
      clear
      primary={primary}
      className="line"
      label="Add task"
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
        label="Quick add"
        required
        maxLength={500}
        name="task"
        {...text.title}
        placeholder="A small thing to do"
      />
      {text.notice}
    </Form>
  );
}
function TaskSheet({ task, close }: { task: Task; close: () => void }) {
  const {mock}=useFlow();
  const { rows, cal, update } = useFlow();
  const projects = rows.notes.filter((n) => n.pageType === "project");
  const current = projects.find((p) => matches(task, p));
  const text = usePlannerText("task:" + task._id, task.title, task.description ?? "", {
    due: task.dueAt == null ? "" : cal.date(task.dueAt),
    duration: String(task.timeEstimate ?? ""),
    priority: task.priority,
    energy: task.energy ?? "",
    flex: task.flexibility ?? "",
    status: task.status,
    project: current?._id ?? task.projectId ?? "",
  });
  if (text.review) return <Sheet close={close} label="Task details">{text.review}</Sheet>;
  return (
    <Sheet close={close} label="Task details">
      {!mock && <Agents key={task._id} task={task._id} />}
      <Form
        after={() => { text.clear(); close(); }}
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
        {text.notice}
        <Field required name="title" label="Title" {...text.title} />
        <Select
          name="project"
          label="Project"
          items={{
            "": "None",
            ...(task.projectId && !current
              ? { [task.projectId]: task.projectName || "Previous project" }
              : {}),
            ...Object.fromEntries(projects.map((n) => [n._id, n.title])),
          }}
          {...text.field("project")}
        />
        <Area
          name="description"
          label="Description"
          {...text.description}
        />
        <div className="tiles">
          <Select
            name="priority"
            label="Priority"
            items={levels}
            {...text.field("priority")}
          />
          <Select
            name="energy"
            label="Energy"
            items={{ "": "—", ...levels }}
            {...text.field("energy")}
          />
          <Field
            name="due"
            type="date"
            label="Due day"
            {...text.field("due")}
          />
          <Field
            name="duration"
            type="number"
            min={1}
            label="Minutes"
            {...text.field("duration")}
          />
          <Select
            name="flex"
            label="Flexibility"
            {...text.field("flex")}
            items={{ "": "—", fixed: "Fixed", elastic: "Flexible" }}
          />
          <Select
            name="status"
            label="Status"
            items={statuses}
            {...text.field("status")}
          />
        </div>
      </Form>
      {!mock && <BreakDown key={task._id} task={task} />}
    </Sheet>
  );
}
const sizes = { 1: "A few big steps", 2: "Big steps", 3: "Medium steps", 4: "Small steps", 5: "Tiny steps" };
type Broken = {
  steps: { text: string; minutesLow: number; minutesHigh: number }[];
  firstStep: string;
};
type Step = NonNullable<Task["checklist"]>[number];
const stepsOf = ({ payload }: Proposal) => (Array.isArray(payload.checklist) ? payload.checklist : []) as Step[];

/** The same proposal with the person's own steps. Empty steps are left out. */
export function editedSteps({ payload }: Proposal, steps: Step[]) {
  const checklist = steps.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text);
  return { ...payload, checklist };
}

/**
 * Steps that wait for a yes. ProposalCard's own Edit has no fields for steps, so this card has them.
 * After the decision it is a ProposalCard again, with Undo.
 */
export function StepsCard({ proposal, onChange }: { proposal: Proposal; onChange: (next: Proposal) => void }) {
  const { run } = useFlow();
  const [draft, edit] = useState<Step[]>();
  const add = useRef<HTMLButtonElement>(null);
  if (proposal.status !== "pending") return <ProposalCard proposal={proposal} area="capture" onChange={onChange} />;
  async function decide(op: "accept" | "reject", input: Record<string, unknown> = {}) {
    const out = await callFlow<{ proposal: Proposal }>("capture", `proposals.${op}`, { ...input, id: proposal.id });
    edit(undefined);
    onChange(out.proposal);
  }
  return (
    <section className="proposal-card" aria-label={proposal.title} data-component="StepsCard" data-status="pending">
      <div>
        <small>Steps for a task</small>
        <h3 dir="auto">{proposal.title}</h3>
        {proposal.why && <p className="quiet">{proposal.why}</p>}
      </div>
      {draft ? (
        <Form label="Save and accept" submit={() => decide("accept", { payload: editedSteps(proposal, draft) })}>
          {draft.map((step, i) => (
            <div className="line" key={step.id}>
              <Field
                label={`Step ${i + 1}`}
                required
                maxLength={500}
                value={step.text}
                onChange={(e) => edit(draft.map((s) => (s.id === step.id ? { ...s, text: e.target.value } : s)))}
              />
              <Button
                aria-label={`Remove step ${i + 1}`}
                disabled={draft.length === 1}
                onClick={() => {
                  edit(draft.filter((s) => s.id !== step.id));
                  add.current?.focus();
                }}
              >
                Remove
              </Button>
            </div>
          ))}
          <Button
            ref={add}
            disabled={draft.length >= 100}
            onClick={() => edit([...draft, { id: uuid(), text: "", completed: false }])}
          >
            Add a step
          </Button>
          <Button onClick={() => edit(undefined)}>Cancel</Button>
        </Form>
      ) : (
        <ol>
          {stepsOf(proposal).map((step) => (
            <li key={step.id} dir="auto">
              {step.text}
            </li>
          ))}
        </ol>
      )}
      <output>Not saved yet. It waits for your yes.</output>
      {!draft && (
        <div className="line">
          <Button className="primary" onClick={() => run(() => decide("accept"))}>
            Accept
          </Button>
          <Button onClick={() => edit(stepsOf(proposal))}>Edit</Button>
          <Button onClick={() => run(() => decide("reject"))}>Reject</Button>
        </div>
      )}
    </section>
  );
}
function BreakDown({ task }: { task: Task }) {
  const { run } = useFlow();
  const [level, setLevel] = useState("3");
  const [busy, setBusy] = useState(false);
  const [broken, show] = useState<Broken>();
  const { cards, change, load, failed } = useCards(false, task._id);
  // Not through run(): it would say "Saved", and this saves nothing.
  async function start() {
    setBusy(true);
    try {
      show(await callFlow<Broken>("capture", "break_down", { taskId: task._id, level: Number(level) }));
      await load(true);
    } catch (error) {
      run(() => Promise.reject(error));
    } finally {
      setBusy(false);
    }
  }
  // A finished task needs no new steps, but its cards stay, so Undo does too.
  if (!open(task) && !cards.length && !failed) return null;
  return (
    <section className="break-down">
      <h3>Break it down</h3>
      {open(task) && (
        <div className="line">
          <Select label="Size of the steps" items={sizes} value={level} disabled={busy} onChange={(e) => setLevel(e.target.value)} />
          <Button disabled={busy} onClick={start}>
            {busy ? "Thinking…" : "Show me steps"}
          </Button>
        </div>
      )}
      <output dir="auto">
        {broken && (
          <>
            <strong>Start here:</strong> {broken.firstStep}
          </>
        )}
      </output>
      {broken && (
        <ol>
          {broken.steps.map((step, i) => (
            <li key={`${i} ${step.text}`} dir="auto">
              {step.text}{" "}
              <small>
                {step.minutesLow === step.minutesHigh ? step.minutesLow : `${step.minutesLow} to ${step.minutesHigh}`} min
              </small>
            </li>
          ))}
        </ol>
      )}
      {failed && (
        <p className="line">
          Couldn’t load the steps that wait for you. They are safe.
          <Button onClick={() => load(true)}>Try again</Button>
        </p>
      )}
      {cards.map((card) => (
        <StepsCard key={card.id} proposal={card} onChange={change} />
      ))}
    </section>
  );
}
function Calibration({ tasks, field }: { tasks: Task[]; field: "energy" | "priority" }) {
  const { run, update } = useFlow();
  const [filter, setFilter] = useState("");
  const shown = tasks.filter((task) => !filter || task[field] === filter);
  return (
    <>
      <Select
        label="Filter"
        items={{ "": "All", ...levels }}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {!shown.length && <Empty />}
      {shown.map((task) => (
        <div key={task._id} className="row">
          <span className="grow" dir="auto">
            {task.title}
          </span>
          {task.flexibility === "fixed" && <small>Fixed</small>}
          <Select
            label={field === "energy" ? "Energy" : "Priority"}
            items={field === "energy" ? { "": "—", ...levels } : levels}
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
  const { update, run } = useFlow();
  const steps = task.checklist ?? [];
  const draft = usePlannerText("step:" + task._id);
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
              if (confirm("Remove this step?"))
                run(() => save(steps.filter((s) => s.id !== step.id)));
            }}
          >
            Remove
          </Button>
        </div>
      ))}
      <Form
        clear
        primary={primary}
        className="line"
        label="Add"
        after={draft.clear}
        submit={(d) => save([...steps, { id: uuid(), text: value(d, "step"), completed: false }])}
      >
        <Field name="step" required label="New step" {...draft.title} />
        {draft.notice}
      </Form>
    </section>
  );
}
function Board({ tasks, project }: { tasks: Task[]; project: Note }) {
  const { run, update } = useFlow();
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
        {(Object.keys(statuses) as Task["status"][]).map((status) => (
          <fieldset
            aria-label={statuses[status]}
            key={status}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              move(e.dataTransfer.getData("application/tempo-task"), status);
            }}
          >
            <h2>{statuses[status]}</h2>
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
                    label="Move to"
                    items={statuses}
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
function NewProject() {
  const { go, create } = useFlow();
  const draft = usePlannerText("new-project");
  return (
    <Form
      after={draft.clear}
      className="line"
      clear
      label="Create project"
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
      <Field name="title" label="Project name" required {...draft.title} />
      {draft.notice}
    </Form>
  );
}
