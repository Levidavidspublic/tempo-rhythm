// "I'm stuck" and a medicine. Apart from coach-stuck.ts, because the Coach screen loads that file in the browser.
import type { StuckTask } from "./coach-stuck";
import { doseReply, doseTalk, leaveMedicine, namesMedicine, type Route, route } from "./dose";

/**
 * Who answers when somebody is stuck? The chosen task and the words are read together before anything is decided: first
 * too much, then a dose that is not as planned, in either of them. A task about a medicine gets no step.
 */
export function stuckRoute(text: string, task: StuckTask | null): Route {
  const title = task?.title ?? "";
  const kinds = [doseTalk(text), doseTalk(title), title && text ? doseTalk(`${title}\n${text}`) : null];
  const kind = kinds.includes("emergency") ? "emergency" : kinds.includes("dose") ? "dose" : null;
  if (kind) return { own: doseReply(kind, text || title) };
  const words = route(text);
  return words.own === undefined && !words.note && namesMedicine(title) ? { own: leaveMedicine(text || title) } : words;
}
