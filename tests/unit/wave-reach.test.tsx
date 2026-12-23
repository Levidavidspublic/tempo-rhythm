// Tests of the reach area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { reachReplies } from "../../apps/web/lib/ai/fakes/reach";
import { reach } from "../../apps/web/lib/server/ops/flow/reach";

test("reach sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await reach({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_reach", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(reachReplies)) expect(key).toStartWith("tool:reach-");
});
