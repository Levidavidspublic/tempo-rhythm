import { fail } from "../../../insforge/flow/contract";
import { coachStyle, valid } from "../../../parts/looks/model";
import type { Rpc } from "../connect";
import { type AreaHandler, flowSql } from "../flow/proposals";

export const looks: AreaHandler = async ({ u, op, input, db }) => {
  if (op === "read" && !Object.keys(input).length) return flowSql(db, "flow_looks", u, op, {});
  if (op !== "save" || Object.keys(input).length !== 2 || !valid(input.before) || !valid(input.value))
    return fail("validation");
  return flowSql(db, "flow_looks", u, op, { before: input.before, value: input.value });
};

// Read only after the common safety checks. Never include a person's text in this instruction.
export async function savedStyle(db: Rpc, uid: string) {
  const value = await flowSql(db, "flow_looks", uid, "read", {}).catch(() => null);
  return valid(value) ? coachStyle(value) : null;
}
