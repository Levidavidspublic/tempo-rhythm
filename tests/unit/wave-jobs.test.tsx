// Tests of the jobs area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { jobsReplies } from "../../apps/web/lib/ai/fakes/jobs";
import { jobs } from "../../apps/web/lib/server/ops/flow/jobs";

test("jobs sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await jobs({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_jobs", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(jobsReplies)) expect(key).toStartWith("tool:jobs-");
});
