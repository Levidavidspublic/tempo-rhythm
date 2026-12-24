// Tests of the updates area. Its wave 3 branch adds to this file.
import { expect, test } from "bun:test";
import { updatesReplies } from "../../apps/web/lib/ai/fakes/updates";
import { updates } from "../../apps/web/lib/server/ops/flow/updates";

test("updates sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await updates({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_updates", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(updatesReplies)) expect(key).toStartWith("tool:updates-");
});
