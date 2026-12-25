import { type Row } from "@/lib/insforge/flow/contract";
import { emptyPage } from "@/lib/insforge/flow/markdown";
import { matches } from "@/lib/projects/match";
import { MarkdownEditor, usePlannerText } from "../flow/Pages";
import { QuickAdd, TaskRow, open } from "../flow/Tasks";
import {
  Button,
  Empty,
  Field,
  Form,
  Missing,
  Select,
  To,
  statuses,
  useFlow,
  value,
} from "../flow/ui";

type Task = Row<"tasks">;
type Note = Row<"notes">;

/** The projects list, one project, and its board. Same screens as before the move. */
export function ProjectsArea({ tasks }: { tasks: Task[] }) {
  const { screen, rows, id } = useFlow();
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
