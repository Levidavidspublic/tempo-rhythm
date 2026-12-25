import { useEffect, useRef, useState } from "react";
import { Agents } from "./Agents";
import { type Level, type Proposal, type Row, uuid } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { matches } from "@/lib/projects/match";
import { ProjectsArea } from "../projects/Projects";
import { Capture, useCards } from "./Capture";
import { usePlannerText } from "./Pages";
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
  Remove,
  Select,
  Sheet,
  statuses,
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
export function Tasks() {
  const { screen, rows, id } = useFlow();
  const [selected, setSelected] = useState(screen === "tasks" ? id : "");
  if (screen === "dump") return <Capture />;
  if (screen === "today") return <Today />;
  const tasks = rows.tasks.slice().sort(ordered);
  const active = tasks.filter(open);
  if (screen === "projects" || screen === "project" || screen === "board") {
    return <ProjectsArea tasks={tasks} />;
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
  const { run, tick, remove, day, uid, mock } = useFlow();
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
        <Button
          onClick={() =>
            run(async () => {
              const { liveStore, saveTask } = await import("@/lib/projects/store");
              const { memoryStore } = await import("@/lib/projects/store");
              if (mock) memoryStore.task(task._id, { userId: uid, updatedAt: task.updatedAt, status: task.status });
              const live = liveStore(uid, mock);
              await saveTask(live, task._id, task.updatedAt, { doOn: day });
            })
          }
        >
          Bring to today
        </Button>
      )}
      {removable && <Remove onClick={() => remove("tasks", task._id)} />}
    </div>
  );
}
export function QuickAdd({ project, primary = !project }: { project?: Note; primary?: boolean }) {
  const { create, day, uid, mock } = useFlow();
  const scope = "add:" + (project?._id ?? "inbox");
  const text = usePlannerText(scope);
  const [planned, setPlanned] = useState(day);
  const [note, setNote] = useState("");
  const [clash, setClash] = useState<{ title: string; doOn: string | null } | null>(null);
  const fresh = useRef(false);
  const hadTitle = useRef(false);
  useEffect(() => {
    void import("@/lib/projects/send").then(({ readDraftDay, readSend }) => {
      const send = readSend(uid, scope);
      const kept = readDraftDay(uid, scope);
      if (send?.doOn) setPlanned(send.doOn);
      else if (kept) setPlanned(kept);
    });
  }, [uid, scope]);
  useEffect(() => {
    if (text.title.value) {
      hadTitle.current = true;
      return;
    }
    if (!hadTitle.current) return;
    void import("@/lib/projects/send").then(({ clearDraftDay, clearSend }) => {
      clearSend(uid, scope);
      clearDraftDay(uid, scope);
    });
  }, [text.title.value, uid, scope]);
  const saveNow = async (title: string, doOn: string, asNew = false) => {
    const { addTask, liveStore, readTask, saveTask } = await import("@/lib/projects/store");
    const { clearDraftDay, clearSend, readSend, settleQuickAdd, writeDraftDay, writeSend } = await import(
      "@/lib/projects/send"
    );
    const projectId = project?._id ?? null;
    let send = asNew ? null : readSend(uid, scope);
    if (!send) {
      send = { id: uuid(), title, doOn, projectId };
      writeSend(uid, scope, send);
    }
    writeDraftDay(uid, scope, doOn);
    const live = liveStore(uid, mock);
    if (!(await readTask(live, send.id))) {
      send = { ...send, title, doOn, projectId };
      writeSend(uid, scope, send);
    }
    const result = await settleQuickAdd({
      send,
      title,
      doOn,
      projectId,
      look: (id) => readTask(live, id),
      create: (input) =>
        addTask({
          mock,
          uid,
          id: input.id,
          title: input.title,
          doOn: input.doOn,
          projectId: input.projectId,
          projectName: project?.title,
          create,
        }),
      save: (id, version, patch) => saveTask(live, id, version, patch),
    });
    if (result.kind === "conflict") {
      setClash({ title: result.saved.title, doOn: result.saved.doOn });
      setNote(`Saved as ${result.saved.title}${result.saved.doOn ? `, planned for ${result.saved.doOn}` : ""}.`);
      throw new Error("conflict");
    }
    setClash(null);
    setNote(result.kind === "changed" ? "Saved with your changes" : "");
    clearSend(uid, scope);
    clearDraftDay(uid, scope);
    return result;
  };
  return (
    <>
      <Form
        after={() => {
          if (fresh.current) fresh.current = false;
          text.clear();
          setPlanned(day);
        }}
        clear
        primary={primary}
        className="line"
        label="Add task"
        submit={async (data) => saveNow(value(data, "task"), value(data, "do") || planned || day)}
      >
        <Field
          label="Quick add"
          required
          maxLength={500}
          name="task"
          {...text.title}
          placeholder="A small thing to do"
        />
        <Field
          name="do"
          type="date"
          label="Day to work on it"
          value={planned}
          onChange={(e) => {
            setPlanned(e.target.value);
            void import("@/lib/projects/send").then(({ writeDraftDay }) => writeDraftDay(uid, scope, e.target.value));
          }}
        />
        {text.notice}
      </Form>
      {note && <output>{note}</output>}
      {clash && (
        <Button
          onClick={() => {
            const title = text.title.value;
            fresh.current = true;
            void saveNow(title, planned || day, true).then(() => {
              text.clear();
              setPlanned(day);
              setClash(null);
            });
          }}
        >
          Add as a new task
        </Button>
      )}
    </>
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
            label="Must be done by"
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
