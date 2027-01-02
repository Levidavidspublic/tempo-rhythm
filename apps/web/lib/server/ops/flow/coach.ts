// Operations of the coach area (docs/contracts/tempo-wave.md section 6): stuck, context, remember.
// Every other name is refused here, also the ones our own server code uses in SQL (clean, retired).
// SQL: insforge/migrations/20261223140000_coach-memory.sql.
import { firstWords } from "../../first-words";
import "../../../ai/fakes/coach";
import { fail, validId } from "../../../insforge/flow/contract";
import { chatWithBudget, rpcLedger } from "../../../ai/budget";
import { stepFacts } from "../../../ai/coach-day";
import { readDial } from "../../../ai/coach-dial";
import { contextWithoutRetired } from "../../../ai/coach-memory";
import { ASK_NEXT, readStuck, stuckAsksAi, type StuckTask, stuckStep } from "../../../ai/coach-stuck";
import { personClock, withFreshClock, withSaveRule } from "../../../ai/now";
import { markedAnswer } from "../../../ai/dose";
import { MarkError } from "../../../ai/dose-lines";
import { stuckRoute, stuckTask } from "../../../ai/stuck-dose";
import { retiredGuard, taskWithoutRetired, tellsRetired, withoutRetired } from "../../../ai/retired-guard";
import { liveProvider } from "../chat";
import type { Input } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";
import { askWithWords, ownWords, wordsUnavailable } from "./self";

/** A text from the input. Absent and null both mean "not given". Blank counts as not given too. */
function given(input: Input, key: string, longest: number): string | undefined {
  const value = input[key] ?? undefined;
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > longest) return fail("validation");
  return value.trim() ? value : undefined;
}
const needed = (input: Input, key: string, longest: number) => given(input, key, longest) ?? fail("validation");
function givenId(input: Input, key: string) {
  const id = given(input, key, 36)?.toLowerCase();
  return id === undefined || validId(id) ? id : fail("validation");
}

export const coach: AreaHandler = async ({ u, op, input, db }) => {
  if (op === "first_words" || op === "accept_first_words") return firstWords(u, input, op === "accept_first_words");
  const guard = retiredGuard(() => flowSql(db, "flow_coach", u, "retired", {}));
  if (op === "context") {
    const text = needed(input, "text", 8000);
    const context = await flowSql(db, "flow_coach", u, op, { text });
    const retired = await guard();
    if (!retired.wordings) return fail("unavailable");
    return contextWithoutRetired(context, retired);
  }
  if (op === "remember") {
    const replaces = givenId(input, "replaces");
    const content = needed(input, "content", 2000);
    return flowSql(db, "flow_coach", u, op, { content, ...(replaces ? { replaces } : {}) });
  }
  if (op !== "stuck") return fail("validation");

  // The steps so far travel in the text. Only the person's own words look for a task.
  const taskId = givenId(input, "taskId");
  const state = readStuck(given(input, "text", 20000) ?? "");
  if ((!taskId && !state.text) || state.text.length > 4000) return fail("validation");
  const { task, dial } = await flowSql(db, "flow_coach", u, op, { ...(taskId ? { taskId } : {}), text: state.text });
  const { wordings: out } = await guard();
  // With a first step the text is what the person writes now. After that it is an earlier text that the screen kept.
  const earlier = state.done.length + state.tooBig.length > 0;
  const guarded = {
    text: earlier && tellsRetired(state.text, out) ? "" : state.text,
    done: withoutRetired(state.done, out),
    tooBig: withoutRetired(state.tooBig, out),
    task: taskWithoutRetired(task as StuckTask | null, out),
    dial: readDial(dial),
  };
  const { own } = stuckRoute(guarded.text, guarded.task);
  if (own !== undefined) return { firstStep: own, minutes: 1, askNext: ASK_NEXT, alone: true };
  guarded.task = stuckTask(guarded.task);
  // Self area: the person's own words and rules, as in the chat. Read only when the AI is asked.
  const clockNow = personClock(db, u, input.timeZone);
  const clock = stuckAsksAi(guarded.task, guarded.text) ? clockNow : undefined;
  // Without old wordings the step can use only the current request. Report that omission
  // separately from a failed words query, which must still stop before the model call.
  const words = clock && out ? await ownWords(db, u, guard) : null;
  const step = await stuckStep({ ...guarded, now: clock }, async (asked) => askWithWords(words, asked, async (messages) => {
    const facts = await stepFacts((name, op, args) => flowSql(db, name, u, op, args), (await clockNow.zone()).zone, guard, process.env);
    const out = await chatWithBudget(
      { userId: u, intensity: "fast", json: true, messages: withSaveRule([...facts, ...messages]) },
      { ledger: rpcLedger(db), deps: withFreshClock(liveProvider(db, process.env), clockNow) }
    );
    return out.text;
  })).catch((error) => {
    if (!(error instanceof MarkError)) throw error;
    return { firstStep: markedAnswer(error.code, guarded.text || String((task as StuckTask | null)?.title ?? "")), minutes: 1, askNext: ASK_NEXT, alone: true as const };
  });
  if (!clock || out || step.alone) return step;
  return { ...step, words: "unavailable", firstStep: step.firstStep + "\n\n" + wordsUnavailable(state.text) };
};
