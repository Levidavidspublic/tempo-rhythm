import { expect, test } from "bun:test";
import { createElement as h } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { JobSteps, orderedJobs } from "../../apps/web/components/flow/Jobs";
import { Context, type View } from "../../apps/web/components/flow/ui";

const plan = ["Read notes", { action: "actions", text: "Draft two small actions" }, "Check details"];
const draw = (completed: number, status: "running" | "waiting" | "paused") =>
  renderToStaticMarkup(
    h(Context.Provider, { value: {} as View }, h(JobSteps, { completed, plan, status }))
  );

test("the current step is in words and finished work starts folded", () => {
  const html = draw(1, "running");
  expect(html).toContain("Step 2 of 3");
  expect(html).toContain("Draft two small actions");
  expect(html).toContain("Check details");
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain("1 of 3 steps finished");
  expect(html).not.toContain("Read notes");
});

test("approval shows the plan in full and the last check never invents a fourth step", () => {
  const waiting = draw(0, "waiting");
  expect(waiting).toContain("Read notes");
  expect(waiting).toContain("Check details");
  expect(waiting).not.toContain("finished");
  expect(draw(3, "running")).toContain("Checking the draft");
  expect(draw(3, "paused")).not.toContain("Checking the draft");
  expect(draw(3, "paused")).toContain("3 of 3 steps finished");
});

test("show decisions before running work and history, with children only inside teams", () => {
  const rows = [
    { id: "past", status: "done" },
    { id: "live", status: "running" },
    { id: "team", status: "running" },
    { id: "child", parent: "team", asking: true, status: "paused" },
    { id: "plan", status: "waiting" },
    { id: "draft", status: "done" },
  ] as const;
  expect(orderedJobs([...rows], new Set(["draft"])).map(({ id }) => id)).toEqual([
    "team",
    "plan",
    "draft",
    "live",
    "past",
  ]);
});
