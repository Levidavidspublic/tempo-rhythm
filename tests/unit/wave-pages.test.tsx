// Tests of the pages area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { pagesReplies } from "../../apps/web/lib/ai/fakes/pages";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";

test("pages sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await pages({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_pages", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(pagesReplies)) expect(key).toStartWith("tool:pages-");
});
