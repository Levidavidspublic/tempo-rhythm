// Operations of the coach area (docs/contracts/tempo-wave.md section 6): stuck, context, remember.
// Every other name is refused here, also the ones our own server code uses in SQL (clean, retired).
// SQL: insforge/migrations/20261223140000_coach-memory.sql.
import "../../../ai/fakes/coach";
import { fail, validId } from "../../../insforge/flow/contract";
import { chatWithBudget, rpcLedger } from "../../../ai/budget";
import { readDial } from "../../../ai/coach-dial";
import { readStuck, type StuckTask, stuckStep } from "../../../ai/coach-stuck";
import { retiredGuard, taskWithoutRetired, withoutRetired } from "../../../ai/retired-guard";
import { liveProvider } from "../chat";
import type { Input } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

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
  const guard = retiredGuard(() => flowSql(db, "flow_coach", u, "retired", {}));
  if (op === "context") {
    const text = needed(input, "text", 8000);
    const found = await flowSql(db, "flow_coach", u, op, { text });
    const { memories, tasks, notes } = found;
    const out = await guard(found);
    const kept = (rows: unknown) => (Array.isArray(rows) ? withoutRetired(rows, out) : rows);
    return { memories, tasks: kept(tasks), notes: kept(notes) };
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
  const found = await flowSql(db, "flow_coach", u, op, { ...(taskId ? { taskId } : {}), text: state.text });
  const { task, dial } = found;
  const out = await guard(found);
  const guarded = {
    text: state.text,
    done: withoutRetired(state.done, out),
    tooBig: withoutRetired(state.tooBig, out),
    task: taskWithoutRetired(task as StuckTask | null, out),
    dial: readDial(dial),
  };
  return stuckStep(guarded, async (messages) => {
    const out = await chatWithBudget(
      { userId: u, intensity: "fast", json: true, messages },
      { ledger: rpcLedger(db), deps: liveProvider(db, process.env) }
    );
    return out.text;
  });
};
