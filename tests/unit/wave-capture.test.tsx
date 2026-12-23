// Tests of the capture area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { captureReplies } from "../../apps/web/lib/ai/fakes/capture";
import { capture } from "../../apps/web/lib/server/ops/flow/capture";

test("capture sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await capture({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_capture", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(captureReplies)) expect(key).toStartWith("tool:capture-");
});
