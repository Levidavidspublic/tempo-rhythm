// Tests of the coach area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { coachReplies } from "../../apps/web/lib/ai/fakes/coach";
import { coach } from "../../apps/web/lib/server/ops/flow/coach";

test("coach sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await coach({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_coach", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(coachReplies)) expect(key).toStartWith("tool:coach-");
});
