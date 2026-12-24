// Tests of the guide area. Its wave 3 branch adds to this file.
import { expect, test } from "bun:test";
import { guideReplies } from "../../apps/web/lib/ai/fakes/guide";
import { guide } from "../../apps/web/lib/server/ops/flow/guide";

test("guide sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await guide({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_guide", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(guideReplies)) expect(key).toStartWith("tool:guide-");
});
