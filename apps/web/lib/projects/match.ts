import type { Row } from "@/lib/insforge/flow/contract";

type Task = Row<"tasks">;
type Note = Row<"notes">;

export const titleOf = (n: Note) => n.title.trim().toLowerCase();

/** A task belongs to a project by id, by the old slug of the title, or by the saved name. */
export function matches(task: Task, project: Note) {
  return task.projectId
    ? task.projectId === project._id || task.projectId === titleOf(project).replace(/\s+/g, "-")
    : task.projectName?.trim().toLowerCase() === titleOf(project);
}
