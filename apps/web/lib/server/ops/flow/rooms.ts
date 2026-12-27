import "../../../ai/fakes/rooms";
import { fail } from "../../../insforge/flow/contract";
import { answerChange, reviewedTools } from "../room-apps";
import { type AreaHandler, flowSql } from "./proposals";

export const rooms: AreaHandler = async ({ u, op, input, db }) => {
  if (op.startsWith("_")) fail("validation");
  if (!["agent", "agent_save", "apps", "agent_rooms", "change", "answer_change"].includes(op))
    return flowSql(db, "flow_rooms", u, op, input);
  if (["u", "user", "user_id", "userId", "owner", "reviewed"].some((k) => k in input))
    fail("validation");
  const tools = reviewedTools();
  if (op === "answer_change") return answerChange({ u, db, tools }, input);
  return flowSql(
    db,
    "flow_rooms",
    u,
    op,
    op === "agent_save" || op === "apps" ? { ...input, reviewed: tools } : input
  );
};
