// "I'm stuck" and a medicine. Every step towards taking it would say to take it, so there is no step.
// Apart from coach-stuck.ts, because the Coach screen loads that file in the browser and needs none of this.
import type { StuckTask } from "./coach-stuck";
import { doseReply, doseTalk, isMedicineTask, leaveMedicine } from "./dose";

/** The answer when someone is stuck on a medicine, or writes about a dose. Null: ask for a step as always. */
export function stuckOnMedicine(text: string, task: StuckTask | null): string | null {
  const kind = doseTalk(text) ?? doseTalk(task?.title ?? "");
  if (kind) return doseReply(kind, text || (task?.title ?? ""));
  return isMedicineTask(text) || isMedicineTask(task?.title ?? "") ? leaveMedicine(text || (task?.title ?? "")) : null;
}
/** The task as the model may read it: without the lines about a medicine. */
export const withoutMedicineLines = (task: StuckTask | null): StuckTask | null =>
  task && Array.isArray(task.checklist)
    ? { ...task, checklist: task.checklist.filter((s) => !isMedicineTask(String(s?.text ?? ""))) }
    : task;
