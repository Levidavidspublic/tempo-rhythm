// "I'm stuck" and a medicine. Every step towards taking it would say to take it, so there is no step.
// Apart from coach-stuck.ts, because the Coach screen loads that file in the browser and needs none of this.
import type { StuckTask } from "./coach-stuck";
import { doseReply, doseTalk, isMedicineTask, leaveMedicine, ownAnswer } from "./dose";

/**
 * The answer when the task or the words are about a medicine. Both are read before anything is decided: first too much,
 * then a dose that is not as planned, in either of them. Null: ask for a step.
 */
export function stuckOnMedicine(text: string, task: StuckTask | null): string | null {
  const title = task?.title ?? "";
  const kinds = [doseTalk(text), doseTalk(title), title && text ? doseTalk(`${title}\n${text}`) : null];
  const kind = kinds.includes("emergency") ? "emergency" : kinds.includes("dose") ? "dose" : null;
  if (kind) return doseReply(kind, text || title);
  return ownAnswer(text) ?? (isMedicineTask(title) ? leaveMedicine(text || title) : null);
}
/** The task as the model may read it: without the lines about a medicine. */
export const withoutMedicineLines = (task: StuckTask | null): StuckTask | null =>
  task && Array.isArray(task.checklist)
    ? { ...task, checklist: task.checklist.filter((s) => !isMedicineTask(String(s?.text ?? ""))) }
    : task;
