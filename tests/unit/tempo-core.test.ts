import { expect, test } from "bun:test";
import { createFlow, signIn, tasksFor, todayThree, type Task, type Session, type Send } from "../../packages/core";
import { todayLists } from "../../apps/web/lib/today/order";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";

const task: Task = { _id: "a", title: "Read", priority: "medium", status: "todo", createdAt: 1, updatedAt: 2 };

test("verification and approval are separate", async () => {
  const auth = signIn({
    requestInsforgeOtp: async email => ({ status: email ? "requested" : "invalid-email" }),
    verifyInsforgeOtp: async (_, code) => ({ status: code ? "verified" : "invalid-code" }),
  });
  expect(await auth.requestCode("reader@example.invalid")).toEqual({ status: "requested" });
  expect(await auth.verifyCode("reader@example.invalid", "")).toEqual({ status: "invalid-code" });
  expect(() => tasksFor({ status: "signedOut" })).toThrow();
});

test("task writes use only the restored account and the web patch", async () => {
  const calls: unknown[] = [];
  const session = (id: string): Session => ({
    status: "approved",
    account: { user: { id, email: "", emailVerified: true }, profile: null, premium: false,
      access: { status: "approved", isAdmin: false, email: "", paid: false } },
    client: {
      list: async uid => uid === "one" ? [task] : [],
      update: async (...args) => { calls.push(args); return args[2]; },
    },
  });
  const first = session("one");
  if (first.status !== "approved") throw Error();
  expect(() => tasksFor({ status: "restricted", account: first.account })).toThrow();
  expect(await tasksFor(session("two")).list()).toEqual([]);
  const tasks = tasksFor(first);
  await tasks.tick(task, 42);
  await tasks.tick({ ...task, status: "done" }, 43);
  expect(calls).toEqual([
    ["one", "tasks", "a", { status: "done", completedAt: 42 }],
    ["one", "tasks", "a", { status: "todo", completedAt: null }],
  ]);
});

test("Today, capture, decisions, stuck and chat use the web envelopes", async () => {
  const calls: unknown[] = [];
  const send: Send = async (path, init) => {
    expect(init.method).toBe("POST");
    expect(init.headers["x-tempo-session"]).toBe("1");
    expect(init.headers["content-type"]).toBe("application/json");
    calls.push([path, JSON.parse(init.body), init.headers["x-tempo-zone"]]);
    return { ok: true, json: async () => ({ proposals: [], later: [] }) };
  };
  const flow = createFlow(send, "UTC");
  await flow.openDay("2026-12-27");
  await flow.undoFresh("2026-12-27", 42);
  await flow.split("Read");
  expect(calls).toHaveLength(3);
  await flow.accept("capture", "p", { title: "Edited" });
  await flow.undo("capture", "p");
  await flow.reject("coach", "q");
  await flow.stuck({ taskId: "a" });
  await flow.ask({ text: "What is next?" });
  expect(calls).toEqual([
    ["/api/flow/today", { op: "open_day", date: "2026-12-27" }, "UTC"],
    ["/api/flow/today", { op: "start_fresh", date: "2026-12-27", undo: 42 }, "UTC"],
    ["/api/flow/capture", { op: "split", text: "Read", timeZone: "UTC" }, undefined],
    ["/api/flow/capture", { op: "proposals.accept", id: "p", payload: { title: "Edited" } }, undefined],
    ["/api/flow/capture", { op: "proposals.undo", id: "p" }, undefined],
    ["/api/flow/coach", { op: "proposals.reject", id: "q" }, undefined],
    ["/api/flow/coach", { op: "stuck", taskId: "a" }, undefined],
    ["/api/chat", { op: "ask", text: "What is next?", timeZone: "UTC", model: "tempo-default",
      intensity: "fast", history: [], chatId: null }, undefined],
  ]);
});

test("no retries and no transport details in failures", async () => {
  for (const error of ["approval", "rate-limit", "other"]) {
    const flow = createFlow(async () => ({ ok: false, json: async () => ({ error }) }), "UTC");
    await expect(flow.startFresh("2026-12-27")).rejects.toEqual({
      code: error === "other" ? "unavailable" : error, retryable: error !== "approval",
    });
  }
  await expect(createFlow(async () => { throw Error(); }, "UTC").split("Read"))
    .rejects.toEqual({ code: "unavailable", retryable: true });
});

test("the three match web across local midnight, kept rows and focus", () => {
  const cal = calendar("Asia/Tokyo");
  const midnight = Date.parse("2026-12-27T15:00Z");
  const tasks: Task[] = [task, { ...task, _id: "b", status: "done", completedAt: midnight },
    { ...task, _id: "c", doOn: "2026-12-27" }, { ...task, _id: "d", dueAt: midnight },
    { ...task, _id: "e", flexibility: "fixed" }, { ...task, _id: "f", priority: "high" }];
  for (const opened of [midnight - 1, midnight]) {
    for (const kept of [[], ["b", "c", "d"]]) {
      const input = { tasks, top: ["f"], day: cal.date(opened), cal, opened, focus: "a", kept };
      expect(todayThree({ ...input, date: cal.date })).toEqual(todayLists(input).three);
    }
  }
});

test("the web route accepts core requests and binds each one to its authenticated owner", async () => {
  const { NextRequest } = await import("../../apps/web/node_modules/next/server");
  const { flowRoute } = await import("../../apps/web/lib/server/ops/flow/proposals");
  const { today } = await import("../../apps/web/lib/server/ops/flow/today");
  const queries: unknown[] = [];
  const forOwner = (owner: string | null) => createFlow(async (path, init) => {
    const req = new NextRequest("https://example.invalid" + path, init);
    return flowRoute(req, today, async (name, args) => {
      queries.push([name, args]);
      return { tasks: args.u === "a" ? [{ id: "1", title: "Read" }] : [] };
    }, async () => owner);
  }, "UTC");
  const day = "2026-12-27";
  expect((await forOwner("a").openDay(day)).tasks).toEqual([{ id: "1", title: "Read" }]);
  expect((await forOwner("b").openDay(day)).tasks).toEqual([]);
  await expect(forOwner(null).openDay(day)).rejects.toEqual({ code: "session", retryable: false });
  expect(queries).toEqual(["a", "b"].map(u => ["flow_today", { u, op: "open_day", a: { date: day } }]));
});

test("capture and coach keep fixed help intact and never accept a card on their own", async () => {
  const ops: string[] = [];
  const flow = createFlow(async (_, init) => {
    const { op } = JSON.parse(init.body);
    ops.push(op);
    const data = op === "split" ? { help: "Fixed help", later: [], proposals: [] }
      : { firstStep: "Fixed help", minutes: 1, alone: true, askNext: "" };
    return { ok: true, json: async () => data };
  }, "UTC");
  expect((await flow.split("Question")).help).toBe("Fixed help");
  expect((await flow.stuck({ taskId: "a" })).alone).toBe(true);
  expect(ops).toEqual(["split", "stuck"]);
});
