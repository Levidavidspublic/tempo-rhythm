import { fail, reason, validId } from "../../../insforge/flow/contract";
import { concern } from "../../../ai/crisis";
import { fromStorage, type Task, validTask, visible } from "../../../parts/repeat/tasks";
import { type AreaHandler, flowSql } from "../flow/proposals";

export const repeat: AreaHandler = async ({ u, op, input, db }) => {
  if (input.account !== u) fail("forbidden");
  const call = (args: Record<string, unknown>) => flowSql(db, "flow_repeat", u, op, args);
  if (op === "list") {
    // All clients share these rows. Persist only changed occurrences, using
    // the same version check as editing. A concurrent edit wins.
    let result = await call({});
    const now = Date.now();
    for (const row of result.tasks as Task[]) {
      if (!row.series || !validTask(row)) continue;
      const next = visible(fromStorage(row), now);
      if (next.series === row.series && next.dueAt === row.dueAt && next.dueOn === row.dueOn)
        continue;
      try {
        result = await flowSql(db, "flow_repeat", u, "save", next);
      } catch (error) {
        if (reason(error) !== "stale") throw error;
        result = await call({});
      }
    }
    return result;
  }
  if (op === "order") {
    const ids = (a: unknown) =>
      Array.isArray(a) && a.every((id) => typeof id === "string" && validId(id));
    if (!ids(input.before) || !ids(input.order)) fail("validation");
    return call({ before: input.before, order: input.order });
  }
  if (
    op === "undoCreate" &&
    typeof input.id === "string" &&
    validId(input.id) &&
    Number.isSafeInteger(input.version)
  )
    return call({ id: input.id, version: input.version });
  const task = input.task as Task;
  if ((op !== "create" && op !== "save") || !validTask(task)) fail("validation");
  const lines = [task.title, ...task.steps.map((step) => step.text)];
  if (lines.some((line) => concern(line) === "clear") || concern(lines.join("\n")) === "clear")
    fail("validation");
  const { id, version, title, status, steps, completedAt, series, dueAt, dueOn } = visible(
    task,
    Date.now()
  );
  return call({ id, version, title, status, steps, completedAt, series, dueAt, dueOn });
};
