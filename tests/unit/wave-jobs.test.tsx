import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Tests of the jobs area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { jobsReplies } from "../../apps/web/lib/ai/fakes/jobs";
import { jobs } from "../../apps/web/lib/server/ops/flow/jobs";

test("stop all stops this person's waiting and running jobs and leaves paused ones", async () => {
  const left = new Map([
    ["wait", { id: "wait", status: "waiting", version: 1 }],
    ["run", { id: "run", status: "running", version: 2 }],
    ["pause", { id: "pause", status: "paused", version: 3 }],
  ]);
  const calls: string[] = [];
  const out = await jobs({
    u: "owner",
    op: "stopAll",
    input: {},
    db: async (name, args) => {
      calls.push(`${name}:${args.op}`);
      expect(args.u).toBe("owner");
      expect(args.op).toBe("stopAll");
      for (const [id, run] of left) {
        if (run.status === "waiting" || run.status === "running") left.set(id, { ...run, status: "stopped" });
      }
      return { stopped: true, jobs: 2 };
    },
  });
  expect(calls).toEqual(["flow_jobs:stopAll"]);
  expect(left.get("wait")?.status).toBe("stopped");
  expect(left.get("run")?.status).toBe("stopped");
  expect(left.get("pause")?.status).toBe("paused");
  expect(String((out as { message?: string }).message)).toContain("Each job has Resume");
});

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
    goal: "Draft a list", plan: ordinarySteps, limitation: fixed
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

async function planned(goal: string, replies: unknown[] = []) {
  let calls = 0;
  let saved: unknown;
  const setReply = () => {
    if (replies[calls]) Object.assign(FAKE_REPLIES, { "tool:jobs-plan": JSON.stringify(replies[calls]) });
  };
  try {
    setReply();
    await jobs({
      u: "owner", op: "start", input: { goal },
      db: async (name, args) => {
        if (name === "ai_budget") {
          // Fake mode records usage before the provider reads this attempt's reply.
          if (args.op === "record") {
            setReply();
            calls++;
            return { ok: true };
          }
          calls++;
          setReply();
        }
        if (name === "flow_jobs") saved = args.a;
        return {};
      },
    });
    return { calls, saved };
  } finally {
    Object.assign(FAKE_REPLIES, jobsReplies);
  }
}

const fixed = "I can use your Tempo chats and sources, draw on what I know, and write drafts for you to review. I can’t go online, use other apps, pay, send messages or open files you haven’t shared.";
const webLimit = fixed + "\nI can’t look things up online. I can make a checklist from what you know.";
const replies: string[] = JSON.parse(jobsReplies["tool:jobs-plan"]).steps;
const ordinarySteps = [{ action: "lookup", text: replies[0] }, { action: "actions", text: replies[1] }];
const checklist = { action: "checklist", text: "Draft a checklist from the details you shared" };

test("current flat listings get an honest alternative before approval", async () => {
  const goal = "find current flat listings in my town";
  const { saved } = await planned(goal, [{ steps: replies, missing: ["web"] }]);
  expect(saved).toMatchObject({ goal, limitation: webLimit });
  expect(saved).toMatchObject({ plan: [...ordinarySteps, checklist] });
});

test("listings with a refused web action keep only the approved steps", async () => {
  const goal = "find current flat listings in my town";
  const bad = { steps: [...replies, { action: "web", text: "Open a bill" }] };
  expect(await planned(goal, [bad, bad])).toEqual({
    calls: 2, saved: { goal, plan: ordinarySteps, limitation: webLimit },
  });
});

test("Friday packing keeps the original steps without a retry or warning", async () => {
  const goal = "plan my packing for Friday";
  expect(await planned(goal)).toEqual({ calls: 1, saved: { goal, plan: ordinarySteps, limitation: fixed } });
});

test("a fake web step is retried once and removed even when labelled as knowledge", async () => {
  const goal = "Help me move";
  const bad = { steps: [replies[0], "Search the web for current listings", replies[1]] };
  const again = { steps: [replies[0], { tool: "knowledge", text: "Browse the web" }, replies[1]] };
  expect(await planned(goal, [bad, again])).toEqual({
    calls: 2, saved: { goal, plan: ordinarySteps, limitation: fixed },
  });
});

test("a corrected retry keeps the explanation and uses the corrected steps", async () => {
  const goal = "Help me move";
  const result = await planned(goal, [{ steps: [{ action: "web", text: "Check prices" }] }, { steps: [replies[1]] }]);
  expect(result).toEqual({ calls: 2, saved: { goal, plan: [ordinarySteps[1]], limitation: webLimit } });
});

test("an unsupported app alone leaves one feasible step", async () => {
  const result = await planned("Organize my week", [{ steps: [{ tool: "calendar", text: "Add an event" }] }]);
  expect(result.calls).toBe(2);
  expect(result.saved).toMatchObject({
    plan: [checklist],
    limitation: fixed,
  });
});

test("the model can flag a missing tool without offering a blocked step", async () => {
  const { calls, saved } = await planned("Help me move", [{ steps: [], missing: ["web"] }]);
  expect(calls).toBe(1);
  expect(saved).toMatchObject({ limitation: webLimit, plan: [checklist] });
});

test("writing a message for the person to send needs no outside app", async () => {
  const goal = "Draft a message for me to send on Friday";
  expect(await planned(goal)).toEqual({ calls: 1, saved: { goal, plan: ordinarySteps, limitation: fixed } });
});

for (const goal of [
  "pay my electricity bill",
  "make a payment for rent",
  "read the file I never uploaded",
  "read the file /tmp/never-given.txt that I never uploaded",
  "open taxes.pdf from my computer",
  "sending mail to my landlord",
  "email my landlord the photos",
  "google the cheapest flights",
  "open a new packing list",
  "write a text summary of Friday",
  "bill of materials for the shelf",
  "text my landlord the photos",
  "whatsapp the landlord about the leak",
  "summarize my notes from this week",
  "Call the landlord and book a viewing",
  "find current flat listings in my town",
]) {
  test("shows only the fixed limits before approval for " + goal, async () => {
    expect(await planned(goal)).toEqual({ calls: 1, saved: { goal, plan: ordinarySteps, limitation: fixed } });
  });
}

for (const [action, reason] of [
  ["web", "I can’t look things up online."],
  ["apps", "I can’t use other apps."],
  ["payments", "I can’t make payments."],
  ["messages", "I can’t send messages or email."],
  ["files", "I can’t open files you haven’t shared."],
]) {
  const goal = "open a new packing list";
  const limitation = fixed + "\n" + reason + " I can make a checklist from what you know.";
  test("missing names exactly " + action, async () => {
    const reply = { steps: replies, missing: [action] };
    expect(await planned(goal, [reply])).toEqual({
      calls: 1, saved: { goal, plan: [...ordinarySteps, checklist], limitation },
    });
  });
  test("refused action names exactly " + action, async () => {
    const reply = { steps: [{ action, text: "Send a bill online" }] };
    expect(await planned(goal, [reply, reply])).toEqual({
      calls: 2, saved: { goal, plan: [checklist], limitation },
    });
  });
}

test("unrecognized signals and unrelated fields give no specific reason", async () => {
  const goal = "Help me move";
  const reply = { steps: [{ action: "calls", tool: "web" }], missing: ["open files", "calls", "constructor"] };
  expect(await planned(goal, [reply, reply])).toEqual({
    calls: 2, saved: { goal, plan: [checklist], limitation: fixed },
  });
});

test("a rejected call is not explained as an app", async () => {
  const bad = { steps: ["Call the landlord and book a viewing"] };
  const { saved } = await planned("Help me move", [bad, bad]);
  expect(saved).toMatchObject({
    plan: [checklist],
    limitation: fixed,
  });
});

test("SQL and the planner approve exactly the same actions and text", async () => {
  const sql = await Bun.file("insforge/migrations/20261224160100_jobs-actions.sql").text();
  const { actions } = await import("../../apps/web/lib/harness/planner");
  expect(JSON.parse(sql.split("$actions$")[1])).toEqual(actions);
});
