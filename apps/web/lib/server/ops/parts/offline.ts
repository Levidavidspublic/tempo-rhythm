import { concern } from "../../../ai/crisis";
import { fail } from "../../../insforge/flow/contract";
import { type AreaHandler, flowSql } from "../flow/proposals";

export const offline: AreaHandler = ({ db, op, u, input }) => {
  if (input.version !== 1 || (op !== "read" && op !== "save")) fail("validation");
  if (op === "save") {
    if (input.owner !== u) fail("session");
    const before = input.before;
    // flow_offline checks this exact title and status on the owner's locked row
    // before updating. A forged before can only produce a conflict, never an insert.
    const unchanged =
      input.kind === "task" &&
      before &&
      typeof before === "object" &&
      "words" in before &&
      before.words === input.words;
    if (typeof input.words !== "string") fail("validation");
    // Never trust a client flag as proof. These operations require SQL
    // verification, and older databases reject the unknown operation.
    if (input.kind === "task" && !before && typeof input.copyFrom === "string")
      return flowSql(db, "flow_offline", u, "copy", input);
    if (!unchanged && concern(input.words) === "clear") {
      if (input.kind === "task" && before && typeof input.undoOf === "string")
        return flowSql(db, "flow_offline", u, "restore", input);
      fail("validation");
    }
  }
  return flowSql(db, "flow_offline", u, op, op === "read" ? {} : input);
};
