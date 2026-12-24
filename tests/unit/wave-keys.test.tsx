// Tests of the keys area. Its wave 3 branch adds to this file.
import { expect, test } from "bun:test";
import { keysReplies } from "../../apps/web/lib/ai/fakes/keys";
import { keys } from "../../apps/web/lib/server/ops/flow/keys";

test("keys sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await keys({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_keys", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(keysReplies)) expect(key).toStartWith("tool:keys-");
});
