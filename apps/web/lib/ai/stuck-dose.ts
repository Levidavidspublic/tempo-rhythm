// "I'm stuck" and a medicine. Apart from coach-stuck.ts, because the Coach screen loads that file in the browser.
import type { StuckTask } from "./coach-stuck";
import { assess } from "./crisis";
import { doseReply, leaveMedicine, medicineFree, namesMedicine, type Route, route } from "./dose";

/**
 * Who answers when somebody is stuck? The chosen task and the words are read together before anything is decided: first
 * too much, also in the text and the checklist of the task, then a dose that is not as planned. A task about a medicine
 * gets no step.
 */
export function stuckRoute(text: string, task: StuckTask | null): Route {
  const title = task?.title ?? "";
  const list = Array.isArray(task?.checklist) ? task.checklist.map((s) => String(s?.text ?? "")) : [];
  const fields = [text, title, title && text ? `${title}\n${text}` : ""].map((words) => assess(words));
  const all = [...fields, ...[task?.description ?? "", ...list].map((words) => assess(words))];
  if (all.some(read => read.kind === "emergency")) return { own: doseReply("emergency", text || title) };
  const fixed = all.find(read => read.line)?.line;
  if (fixed) return { own: fixed };
  if (fields.some(read => read.kind === "dose")) return { own: doseReply("dose", text || title) };
  const words = route(text);
  return words.own === undefined && namesMedicine(title) ? { own: leaveMedicine(text || title) } : words;
}

/** The task as a model may get it: whole, or not at all. SQL cuts a text at 2,000 signs, so nobody knows how a longer one ends. */
export const stuckTask = (task: StuckTask | null) => (task && (task.description ?? "").length < 2000 ? (medicineFree([task])[0] ?? null) : null);
