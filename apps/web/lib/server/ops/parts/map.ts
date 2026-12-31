import { concern } from "../../../ai/crisis";
import { fail } from "../../../insforge/flow/contract";
import { change, type Action, type Saved } from "../../../parts/map/model";
import { flowSql, type AreaHandler } from "../flow/proposals";

// Read under the authenticated identity. Only send the derived board to SQL,
// where the version, admission and linked write are checked together.
export const map: AreaHandler = async ({ db, u, op, input }) => {
  const version = input.version;
  if (op === "read") return flowSql(db, "flow_map", u, "read", {});
  if (!Number.isSafeInteger(version)) fail("validation");
  if (op === "undo") return flowSql(db, "flow_map", u, op, { version });
  const board = (await flowSql(db, "flow_map", u, "read", {})) as unknown as Saved;
  if (board.version !== version) fail("stale");
  const action = { ...input, op } as Action;
  const text = op === "link" ? board.nodes.find((n) => n.id === input.id)?.text : input.text;
  if (typeof text === "string" && concern(text) === "clear") return { help: true };
  const next = change(board, action);
  return flowSql(db, "flow_map", u, "save", { version, ...next });
};
