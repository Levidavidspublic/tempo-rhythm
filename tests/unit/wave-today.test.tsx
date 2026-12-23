// Tests of the today area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { todayReplies } from "../../apps/web/lib/ai/fakes/today";
import { today } from "../../apps/web/lib/server/ops/flow/today";

test("today sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await today({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_today", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(todayReplies)) expect(key).toStartWith("tool:today-");
});
