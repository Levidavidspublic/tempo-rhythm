import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Row } from "@/lib/insforge/flow/contract";
import { emptyPage } from "@/lib/insforge/flow/markdown";
import { shift } from "@/lib/insforge/flow/dates";
import {
  boardColumn,
  COLUMNS,
  dateWords,
  nextStep,
  progressWords,
  readView,
  rememberView,
  VIEWS,
  weekGroups,
  weekLabel,
  type Column,
  type ViewName,
} from "@/lib/projects/board";
import { matches } from "@/lib/projects/match";
import { liveStore, loadExtras, mockSnapshot, saveNote, saveTask } from "@/lib/projects/store";
import { MarkdownEditor, usePlannerText } from "../flow/Pages";
import { askForStep } from "../flow/Today";
import { TaskRow, open } from "../flow/Tasks";
import {
  Button,
  Empty,
  Field,
  Form,
  Missing,
  To,
  useFlow,
  value,
} from "../flow/ui";
import "../flow/areas/projects.css";

type Task = Row<"tasks">;
type Note = Row<"notes">;

const VIEW_WORDS: Record<ViewName, string> = {
  next: "Next step",
  list: "List",
  board: "Board",
  dates: "Dates",
};

function useProjectState() {
  const { mock, uid } = useFlow();
  const [state, setState] = useState(() => (mock ? mockSnapshot() : { extras: {}, versions: {}, resting: {}, noteVersions: {} }));
  const reload = () => {
    if (mock) {
      setState(mockSnapshot());
      return Promise.resolve();
    }
    return loadExtras(uid, mock).then(setState);
  };
  useEffect(() => {
    if (mock) {
      setState(mockSnapshot());
      return;
    }
    void loadExtras(uid, mock).then(setState);
  }, [mock, uid]);
  return { ...state, reload, live: liveStore(uid, mock) };
}

/** The projects list, one project, and its four views. */
export function ProjectsArea({ tasks }: { tasks: Task[] }) {
  const { screen, rows, id } = useFlow();
  const hold = useProjectState();
  const projects = rows.notes.filter((n) => n.pageType === "project");
  if (screen === "projects") return <ProjectList projects={projects} tasks={tasks} hold={hold} />;
  const project = projects.find((p) => p._id === id);
  if (!project) return <Missing back="projects" />;
  const linked = tasks.filter((task) => matches(task, project));
  return <OneProject project={project} tasks={linked} hold={hold} start={screen === "board" ? "board" : undefined} />;
}

function ProjectList({
  projects,
  tasks,
  hold,
}: {
  projects: Note[];
  tasks: Task[];
  hold: ReturnType<typeof useProjectState>;
}) {
  const awake = projects.filter((p) => !hold.resting[p._id]);
  const resting = projects.filter((p) => hold.resting[p._id]);
  const [adding, setAdding] = useState(false);
  const openNew = () => {
    setAdding(true);
    queueMicrotask(() => document.querySelector<HTMLInputElement>("[name=title]")?.focus());
  };
  return (
    <>
      <div className="line">
        <Button className="primary" onClick={openNew}>
          + New
        </Button>
      </div>
      {adding && <NewProject />}
      {!projects.length && (
        <Empty action={{ label: "+ New", onClick: openNew }}>
          A project holds the next small step. Add one when you are ready.
        </Empty>
      )}
      <div className="collection">
        {awake.map((p) => (
          <ProjectTile key={p._id} project={p} tasks={tasks} extras={hold.extras} />
        ))}
      </div>
      {resting.length > 0 && (
        <section>
          <h2>Resting</h2>
          <div className="collection">
            {resting.map((p) => (
              <ProjectTile key={p._id} project={p} tasks={tasks} extras={hold.extras} resting />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function ProjectTile({
  project,
  tasks,
  extras,
  resting,
}: {
  project: Note;
  tasks: Task[];
  extras: Record<string, { waitingFor?: string | null }>;
  resting?: boolean;
}) {
  const linked = tasks.filter((r) => matches(r, project));
  const done = linked.filter((r) => r.status === "done").length;
  const next = nextStep(linked, extras);
  return (
    <To className="tile" screen="project" id={project._id}>
      <bdi className="tile-title">{project.title}</bdi>
      {resting ? <small>Resting</small> : <small>{next ? next.title : "No next step yet"}</small>}
      <span className="projects-wood">
        <Progress value={done} max={linked.length || 1} aria-label={progressWords(done, linked.length)} />
      </span>
      <small>{progressWords(done, linked.length)}</small>
    </To>
  );
}

function OneProject({
  project,
  tasks,
  hold,
  start,
}: {
  project: Note;
  tasks: Task[];
  hold: ReturnType<typeof useProjectState>;
  start?: ViewName;
}) {
  const { run, setFocus, go, focus, day, cal } = useFlow();
  const [view, setView] = useState<ViewName>(() => start ?? readView(project._id));
  const [note, setNote] = useState("");
  const [stuck, setStuck] = useState("");
  const [wantAdd, setWantAdd] = useState(false);
  const addTask = () => {
    setView("list");
    rememberView(project._id, "list");
    setWantAdd(true);
  };
  useEffect(() => {
    if (!wantAdd || view !== "list") return;
    document.querySelector<HTMLInputElement>("[name=task]")?.focus();
    setWantAdd(false);
  }, [wantAdd, view]);
  const next = nextStep(tasks, hold.extras);
  const done = tasks.filter((t) => t.status === "done").length;
  const resting = !!hold.resting[project._id];
  const versionOf = (id: string, fallback: number) => hold.versions[id] ?? fallback;

  const move = (task: Task, column: Column, waitingFor?: string | null) => {
    const patch =
      column === "done"
        ? { status: "done" as const, waitingFor: null }
        : column === "doing"
          ? { status: "in_progress" as const, waitingFor: null }
          : column === "waiting"
            ? { status: task.status === "done" ? ("todo" as const) : task.status, waitingFor: waitingFor || "someone" }
            : { status: "todo" as const, waitingFor: null };
    run(async () => {
      try {
        await saveTask(hold.live, task._id, versionOf(task._id, task.updatedAt), patch);
        await hold.reload();
      } catch (error) {
        const stale = error && typeof error === "object" && "code" in error && error.code === "stale";
        setNote(
          stale
            ? "Another tab changed this. The card is back where it was."
            : "Could not save. The card is back where it was."
        );
        await hold.reload();
        throw error;
      }
    });
  };

  return (
    <>
      <div className="line">
        <h1>{project.title}</h1>
        <Button
          onClick={() =>
            run(async () => {
              await saveNote(hold.live, project._id, hold.noteVersions[project._id] ?? project.updatedAt, {
                restingAt: resting ? null : Date.now(),
              });
              await hold.reload();
            })
          }
        >
          {resting ? "Wake" : "Put to rest"}
        </Button>
      </div>
      {resting && <p>This project is resting. Nothing is lost.</p>}
      <div className="projects-wood">
        <Progress value={done} max={tasks.length || 1} aria-label={progressWords(done, tasks.length)} />
        <p>{progressWords(done, tasks.length)}</p>
      </div>
      {next && (
        <Card className="projects-card">
          <p>
            <b>Next small step:</b> <bdi>{next.title}</bdi>
          </p>
          {stuck && <p>{stuck}</p>}
          <div className="line">
            <Button
              className="primary"
              onClick={() =>
                run(async () => {
                  await saveTask(hold.live, next._id, versionOf(next._id, next.updatedAt), {
                    status: "in_progress",
                    waitingFor: null,
                  });
                  if (!focus) setFocus({ taskId: next._id, label: next.title, startedAt: Date.now(), pausedAt: null, pausedMs: 0 });
                  go("tracking");
                })
              }
            >
              Start
            </Button>
            <Button
              onClick={() =>
                run(async () => {
                  try {
                    const step = await askForStep(next._id);
                    setStuck(step.firstStep);
                  } catch {
                    setStuck("Write down one thing you need to begin.");
                  }
                })
              }
            >
              I'm stuck
            </Button>
          </div>
        </Card>
      )}
      {note && <p role="alert">{note}</p>}
      <Tabs
        value={view}
        onValueChange={(nextView) => {
          const chosen = nextView as ViewName;
          setView(chosen);
          rememberView(project._id, chosen);
        }}
      >
        <TabsList aria-label="Project views">
          {VIEWS.map((name) => (
            <TabsTrigger key={name} value={name}>
              {VIEW_WORDS[name]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="next">
          {!next && (
            <Empty action={{ label: "Add a task", onClick: addTask }}>
              Add one small task, and it will sit here as the next step.
            </Empty>
          )}
          {next && <TaskRow task={next} removable />}
          {tasks
            .filter((task) => open(task) && task._id !== next?._id)
            .map((task) => (
              <TaskRow key={task._id} task={task} removable />
            ))}
        </TabsContent>
        <TabsContent value="list">
          {!tasks.length && (
            <Empty action={{ label: "Add a task", onClick: () => document.querySelector<HTMLInputElement>("[name=task]")?.focus() }}>
              Add the first small step for this project.
            </Empty>
          )}
          {tasks.map((task) => (
            <div key={task._id}>
              <TaskRow task={task} removable />
              <small>{dateWords({ doOn: hold.extras[task._id]?.doOn, dueAt: task.dueAt, today: day, cal, open: open(task) })}</small>
            </div>
          ))}
          <ProjectAdd project={project} hold={hold} />
          <MarkdownEditor note={project} />
        </TabsContent>
        <TabsContent value="board">
          <Board tasks={tasks} extras={hold.extras} move={move} />
        </TabsContent>
        <TabsContent value="dates">
          <Dates tasks={tasks} extras={hold.extras} hold={hold} onAdd={addTask} />
        </TabsContent>
      </Tabs>
      {tasks.some((task) => task.status === "cancelled") && (
        <section>
          <h2>Cancelled</h2>
          {tasks
            .filter((task) => task.status === "cancelled")
            .map((task) => (
              <TaskRow key={task._id} task={task} removable />
            ))}
        </section>
      )}
    </>
  );
}

function Board({
  tasks,
  extras,
  move,
}: {
  tasks: Task[];
  extras: Record<string, { waitingFor?: string | null }>;
  move: (task: Task, column: Column, waitingFor?: string | null) => void;
}) {
  const shown = tasks.filter((task) => task.status !== "cancelled");
  const [dragId, setDragId] = useState<string | null>(null);
  const drop = (column: Column, id: string | null) => {
    const task = tasks.find((row) => row._id === id);
    if (task && boardColumn(task, extras[task._id]) !== column) move(task, column);
  };
  return (
    <div className="projects-board">
      {(Object.keys(COLUMNS) as Column[]).map((column) => (
        <section
          key={column}
          aria-label={COLUMNS[column]}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            drop(column, e.dataTransfer.getData("application/tempo-task") || dragId);
            setDragId(null);
          }}
          onPointerUp={() => {
            drop(column, dragId);
            setDragId(null);
          }}
        >
          <h2>{COLUMNS[column]}</h2>
          {shown
            .filter((task) => boardColumn(task, extras[task._id]) === column)
            .map((task) => (
              <Card
                key={task._id}
                className="projects-card"
                draggable
                tabIndex={0}
                onDragStart={(e) => {
                  setDragId(task._id);
                  e.dataTransfer.setData("application/tempo-task", task._id);
                }}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest("button, input, textarea, a")) return;
                  setDragId(task._id);
                }}
                onKeyDown={(e) => {
                  const order: Column[] = ["todo", "doing", "waiting", "done"];
                  const at = order.indexOf(column);
                  if (e.key === "ArrowRight" && at < 3) {
                    e.preventDefault();
                    move(task, order[at + 1]);
                  }
                  if (e.key === "ArrowLeft" && at > 0) {
                    e.preventDefault();
                    move(task, order[at - 1]);
                  }
                }}
              >
                <bdi>{task.title}</bdi>
                {column === "waiting" && extras[task._id]?.waitingFor && <small>Waiting for {extras[task._id]?.waitingFor}</small>}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button>Move</Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    {(Object.keys(COLUMNS) as Column[]).map((to) => (
                      <DropdownMenuItem key={to} onSelect={() => move(task, to)}>
                        {COLUMNS[to]}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                {column === "waiting" && (
                  <Field
                    name={`wait-${task._id}`}
                    label="Waiting for"
                    placeholder="Who or what"
                    defaultValue={extras[task._id]?.waitingFor ?? ""}
                    onBlur={(e) => {
                      const who = e.currentTarget.value.trim();
                      if (who) move(task, "waiting", who);
                    }}
                  />
                )}
              </Card>
            ))}
        </section>
      ))}
    </div>
  );
}

function Dates({
  tasks,
  extras,
  hold,
  onAdd,
}: {
  tasks: Task[];
  extras: Record<string, { doOn?: string | null }>;
  hold: ReturnType<typeof useProjectState>;
  onAdd: () => void;
}) {
  const { day, cal, run } = useFlow();
  const rows = tasks
    .filter((task) => task.status !== "cancelled")
    .map((task) => ({ id: task._id, doOn: extras[task._id]?.doOn ?? null, dueAt: task.dueAt ?? null, task }));
  const groups = weekGroups(rows, day, 1, cal);
  if (!rows.length)
    return (
      <Empty
        action={{
          label: "Add a task",
          onClick: onAdd,
        }}
      >
        Planned days and deadlines will show here, by week.
      </Empty>
    );
  return (
    <>
      {groups.map((group) => (
        <section key={group.week}>
          <h2>{weekLabel(group.week, day)}</h2>
          {group.ids.map((id) => {
            const row = rows.find((item) => item.id === id)!;
            return (
              <div key={id} className="line projects-dates">
                <bdi>{row.task.title}</bdi>
                <small>{dateWords({ doOn: row.doOn, dueAt: row.dueAt, today: day, cal, open: open(row.task) }) || "No day yet"}</small>
                <Button
                  onClick={() =>
                    run(async () => {
                      await saveTask(hold.live, id, hold.versions[id] ?? row.task.updatedAt, { doOn: shift(day, 1) });
                      await hold.reload();
                    })
                  }
                >
                  Tomorrow
                </Button>
                <span>Must be done by</span>
                <DatePicker
                  name={`due-${id}`}
                  label="Must be done by"
                  value={row.dueAt == null ? "" : cal.date(row.dueAt)}
                  onValueChange={(due) =>
                    run(async () => {
                      await saveTask(hold.live, id, hold.versions[id] ?? row.task.updatedAt, {
                        dueAt: due ? cal.at(due) : null,
                      });
                      await hold.reload();
                    })
                  }
                />
                {row.dueAt != null && (
                  <Button
                    onClick={() =>
                      run(async () => {
                        await saveTask(hold.live, id, hold.versions[id] ?? row.task.updatedAt, { dueAt: null });
                        await hold.reload();
                      })
                    }
                  >
                    Clear date
                  </Button>
                )}
              </div>
            );
          })}
        </section>
      ))}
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
      primary={false}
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

function ProjectAdd({ project, hold }: { project: Note; hold: ReturnType<typeof useProjectState> }) {
  const { create, day, uid, mock } = useFlow();
  const text = usePlannerText("add:" + project._id);
  const [planned, setPlanned] = useState(day);
  return (
    <Form
      after={() => {
        text.clear();
        setPlanned(day);
        void hold.reload();
      }}
      clear
      primary={false}
      className="line"
      label="Add task"
      submit={async (data) => {
        const id = await create("tasks", {
          title: value(data, "task"),
          status: "todo",
          priority: "medium",
          projectId: project._id,
          projectName: project.title,
        });
        if (mock) {
          const { memoryStore } = await import("@/lib/projects/store");
          memoryStore.task(id, { userId: uid, updatedAt: 1, status: "todo" });
        }
        const live = liveStore(uid, mock);
        const rows = await live.tasks();
        const seen = rows.find((row) => row.id === id)?.updatedAt ?? Date.now();
        await saveTask(live, id, seen, { doOn: planned || day });
        return id;
      }}
    >
      <Field label="Quick add" required maxLength={500} name="task" {...text.title} placeholder="A small thing to do" />
      <DatePicker name="do" label="Day to work on it" value={planned} onValueChange={setPlanned} />
      {text.notice}
    </Form>
  );
}
