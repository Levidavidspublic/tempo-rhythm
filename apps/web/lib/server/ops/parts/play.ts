import { fail } from "../../../insforge/flow/contract";
import { concern } from "../../../ai/crisis";
import { command, decode, empty } from "../../../parts/play/book";
import { type AreaHandler, flowSql } from "../flow/proposals";

export const play: AreaHandler = async ({ u, op, input, db }) => {
  // Reject a tab left open through a sign-in change. Only the authenticated u selects a row.
  const { expectedUser, ...args } = input;
  if (expectedUser !== u) return fail("session");
  const cmd = command.safeParse({ ...args, op }).data;
  if (!cmd) return fail("validation");
  if (cmd.op === "save") {
    const seen = new Set<string>();
    for (const { id, word } of cmd.data.stamps) {
      if (seen.has(id) || (word && concern(word) === "clear")) return fail("validation");
      seen.add(id);
    }
  }
  const row = await flowSql(db, "flow_play", u, op, cmd);
  return decode({ ...row, data: row.data ?? empty });
};
