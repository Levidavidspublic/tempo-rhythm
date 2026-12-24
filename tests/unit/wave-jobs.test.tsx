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

import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { Jobs } from "../../apps/web/components/flow/Jobs";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { jobsTick } from "../../apps/web/lib/server/ops/flow/jobs";
import { parsePlan } from "../../apps/web/lib/harness/coach";

test("Jobs asks for a goal and offers a plan first", () => {
  const html = renderToStaticMarkup(
    createElement(Context.Provider, { value: {} as View }, createElement(Jobs))
  );
  expect(html).toContain("What can I work on?");
  expect(html).toContain("Plan this job");
  expect(html).not.toContain("Approve plan");
});

test("plans have one to five short, nonempty steps", () => {
  for (const steps of [[], [" "], [123], ["x".repeat(301)], Array(6).fill("Read")])
    expect(() => parsePlan({ steps })).toThrow();
  for (const n of [1, 5]) expect(parsePlan({ steps: Array(n).fill(" Read ") })).toEqual(Array(n).fill("Read"));
});

test("planning uses the session and ignores a supplied plan, status and owner", async () => {
  const calls: unknown[] = [];
  await jobs({
    u: "owner", op: "start",
    input: { goal: " Draft a list ", plan: ["save"], status: "running", u: "other" },
    db: async (name, args) => {
      if (name === "flow_jobs") calls.push(args);
      return {};
    },
  });
  expect(calls).toEqual([{ u: "owner", op: "start", a: {
    goal: "Draft a list", plan: JSON.parse(jobsReplies["tool:jobs-plan"]).steps
  } }]);
});

test("invalid goals and private tick operations never reach SQL from a browser", async () => {
  for (const op of ["start", "_claim", "_save", "_finish", "_pause"]) {
    await expect(jobs({ u: "owner", op, input: { goal: " " }, db: async () => ({}) }))
      .rejects.toMatchObject({ code: "validation" });
  }
});

test("tick reads context as the claimed owner and discards a stopped worker's reply", async () => {
  const calls: string[] = [];
  await jobsTick(1000, async (name, args) => {
    calls.push(name === "flow_jobs" ? String(args.op) : name);
    if (args.op === "_claim") return { work: [{
      owner: "a", id: "run", goal: "List ideas", plan: ["Find", "Write"], results: [], lease: "lease"
    }] };
    if (name === "source_context") expect(args.u).toBe("a");
    if (args.op === "_save") return { error: "stale" };
    return {};
  });
  expect(calls).toEqual(["_claim", "source_context", "ai_budget", "_save"]);
});

import { FAKE_REPLIES } from "../../apps/web/lib/ai/fake-replies";

for (const [reply, reason] of [
  ['{"complete":false,"reason":"Missing a date."}', "Missing a date."],
  ['{"complete":true,"body":', "I couldn’t read the draft"],
]) {
  test(`a failed check preserves the last answer and explains the pause: ${reason}`, async () => {
    const calls: string[] = [];
    const results: string[] = [];
    let pause = "";
    const tick = () => jobsTick(1000, async (name, args) => {
      calls.push(name === "flow_jobs" ? String(args.op) : name);
      if (args.op === "_claim") return { work: [{
        owner: "a", id: "run", goal: "Draft", plan: ["Write"], results: [...results], lease: "l"
      }] };
      const input = args.a as Record<string, string>;
      if (args.op === "_save") results.push(input.result);
      if (args.op === "_pause") pause = input.reason;
      return {};
    });
    try {
      Object.assign(FAKE_REPLIES, { "tool:jobs-merge": reply });
      await expect(tick()).rejects.toMatchObject({ code: "unavailable" });
      expect(calls).toEqual(["_claim", "source_context", "ai_budget", "_save", "ai_budget", "_pause"]);
      expect(pause).toContain(reason);
      expect(results).toEqual([JSON.parse(jobsReplies["tool:jobs-step"]).result]);
    } finally {
      Object.assign(FAKE_REPLIES, jobsReplies);
    }
    calls.length = 0;
    await tick();
    expect(calls).toEqual(["_claim", "ai_budget", "_finish"]);
  });
}
