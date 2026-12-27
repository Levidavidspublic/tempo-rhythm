import { parseLayout } from "../../../dash/layout";
import { fail } from "../../../insforge/flow/contract";
import { type AreaHandler, flowSql } from "./proposals";

export const dash: AreaHandler = async ({ u, op, input, db }) => {
  // Detect a tab still open after another person signed in. Only the session supplies u.
  const { expected, ...fields } = input;
  if (expected !== u) return fail("session");
  if (op === "read" && !Object.keys(fields).length) return flowSql(db, "flow_dash", u, op, {});
  const layout = parseLayout(fields);
  if (op !== "save" || !layout) return fail("validation");
  const { preset, orders, version } = layout;
  return flowSql(db, "flow_dash", u, op, { preset, orders, version });
};
