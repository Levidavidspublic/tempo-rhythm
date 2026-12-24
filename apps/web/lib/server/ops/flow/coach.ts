// Operations of the coach area (docs/contracts/tempo-wave.md section 6): stuck, context, remember.
// SQL: insforge/migrations/20261223140000_coach-memory.sql.
import "../../../ai/fakes/coach";
import { chatWithBudget, rpcLedger } from "../../../ai/budget";
import { readDial } from "../../../ai/coach-dial";
import { readStuck, type StuckTask, stuckStep } from "../../../ai/coach-stuck";
import { liveProvider } from "../chat";
import { type AreaHandler, flowSql } from "./proposals";

export const coach: AreaHandler = async ({ u, op, input, db }) => {
  if (op !== "stuck" || (input.text !== undefined && typeof input.text !== "string"))
    return flowSql(db, "flow_coach", u, op, input);
  // The steps so far travel in the text. Only the person's own words look for a task.
  const state = readStuck((input.text as string | undefined) ?? "");
  const { task, dial } = await flowSql(db, "flow_coach", u, op, { ...input, text: state.text });
  return stuckStep({ ...state, task: task as StuckTask | null, dial: readDial(dial) }, async (messages) => {
    const out = await chatWithBudget(
      { userId: u, intensity: "fast", json: true, messages },
      { ledger: rpcLedger(db), deps: liveProvider(db, process.env) }
    );
    return out.text;
  });
};
