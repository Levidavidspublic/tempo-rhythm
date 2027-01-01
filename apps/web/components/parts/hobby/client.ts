import { markedAnswer, namesMedicine } from "@/lib/ai/dose";
import { findDanger } from "@/lib/ai/help-scan";
import { until } from "@/lib/self/client";
import { type FlowArea, reason } from "@/lib/insforge/flow/contract";
import { callFlow, openPerson, stillOpen } from "@/lib/insforge/flow/operations";
import { type Ask, type Entry, generalPlan, type Plan, type Saved, type WeekAnswer } from "@/lib/parts/hobby/model";

type PathReply = { plan: Plan; general: boolean } | Refusal | { say: string };
type Refusal = { help: true; sure: boolean };
const call = <T>(account: string, op: string, input: Record<string, unknown> = {}) =>
  callFlow<T>("hobby" as FlowArea, op, { ...input, account });

export const readPaths = (uid: string) => call<{ items: Entry[] }>(uid, "list").then(({ items }) => items);
/** `dismissed`: the help line stood in front of the form, and the person closed it or it was not needed. */
export async function askPath(uid: string, ask: Ask, interrupted?: () => void): Promise<PathReply> {
  const person = openPerson();
  try {
    const out = await callFlow<PathReply>(
      "hobby" as FlowArea, "path", { ...ask, account: uid, dismissed: true }, until(AbortSignal.timeout(48_000))
    );
    stillOpen(person);
    return out;
  } catch (error) {
    // A lost connection can hide the server's fallback. Never send the words a second time.
    if (reason(error) !== "unavailable") throw error;
    stillOpen(person);
    const words = [ask.subject, ask.can, ask.have, ask.syllabus].join("\n");
    if (findDanger(words)?.risk === "clear") return { help: true, sure: true };
    if (namesMedicine(words)) return { say: markedAnswer("medicine", words) };
    interrupted?.();
    return { plan: generalPlan(ask), general: true };
  }
}
export async function savePath(uid: string, id: string, content: Saved, revision?: string) {
  const out = await call<{ items: Entry[] } | Refusal>(uid, "save", { id, content, dismissed: true, ...(revision && { revision }) });
  if ("help" in out) throw { code: "validation" };
  return out.items;
}
export const removePath = (uid: string, { id, revision }: Entry) =>
  call<{ items: Entry[] }>(uid, "remove", { id, revision }).then(({ items }) => items);
export const nextWeek = (uid: string, { id, revision }: Entry, answer: WeekAnswer, day: string) =>
  call<{ items: Entry[] }>(uid, "next", { id, revision, answer, day }).then(({ items }) => items);

// The typed words and an unsaved path stay in this tab. lib/self/discard.ts clears this prefix on sign-out.
export type Draft = { ask: Ask; step: "subject" | "questions" | "path"; plan?: Plan; general?: boolean; interrupted?: boolean };
const key = (uid: string) => "tempo:roadmap:hobby:" + uid;
export function readDraft(uid: string): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key(uid)) ?? "null");
    return draft?.ask && typeof draft.ask.subject === "string" && (draft.step !== "path" || draft.plan) ? draft : null;
  } catch {
    return null;
  }
}
export function keepDraft(uid: string, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(key(uid), JSON.stringify(draft));
    else sessionStorage.removeItem(key(uid));
  } catch {
    // The words are still on the screen.
  }
}
