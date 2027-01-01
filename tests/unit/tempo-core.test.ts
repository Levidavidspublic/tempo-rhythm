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
  const access = first.account.access!;
  for (const status of ["pending", "revoked"] as const) {
    expect(() => tasksFor({ ...first, account: { ...first.account, access: { ...access, status } } })).toThrow();
  }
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
    let calls = 0;
    const flow = createFlow(async () => {
      calls++;
      return { ok: false, json: async () => ({ error }) };
    }, "UTC");
    await expect(flow.startFresh("2026-12-27")).rejects.toEqual({
      code: error === "other" ? "unavailable" : error, retryable: error !== "approval",
    });
    expect(calls).toBe(1);
  }
  let attempts = 0;
  await expect(createFlow(async () => { attempts++; throw Error(); }, "UTC").split("Read"))
    .rejects.toEqual({ code: "unavailable", retryable: true });
  expect(attempts).toBe(1);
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

test("web checks track core sources even without a package manifest", async () => {
  const turbo = await Bun.file(new URL("../../turbo.json", import.meta.url)).json();
  const web = await Bun.file(new URL("../../apps/web/package.json", import.meta.url)).json();
  expect(turbo.globalDependencies).toContain("packages/core/**/*.ts");
  expect(web.scripts.lint.split(/\s+/)).toContain("../../packages/core");
});

test("date-only deadlines stay local, a deadline today wins, then priority decides", () => {
  const cal = calendar("America/New_York");
  const day = "2026-12-28";
  const opened = cal.at(day, "09:00");
  const tasks: Task[] = [
    { ...task, _id: "medium", doOn: day },
    { ...task, _id: "high", priority: "high", doOn: day },
    { ...task, _id: "due", doOn: "2026-12-30", dueOn: day, dueAt: Date.parse("2026-12-27T23:00Z"),
      flexibility: "fixed" },
    { ...task, _id: "tomorrow", dueOn: "2026-12-29", dueAt: cal.at(day, "18:00"), flexibility: "fixed" },
  ];
  const three = todayThree({ tasks, day, date: cal.date });
  expect(three.map(t => t._id)).toEqual(["due", "high", "medium"]);
  expect(three).toEqual(todayLists({ tasks, day, cal, opened, top: [] }).three);
});

test("an unlabelled access refusal stops retries but explicit approval errors survive", async () => {
  for (const status of [401, 403]) {
    const flow = createFlow(async () => ({ status, ok: false, json: async () => { throw Error(); } }), "UTC");
    await expect(flow.openDay("2026-12-27")).rejects.toEqual({ code: "session", retryable: false });
    await expect(flow.ask({ text: "Next?" })).rejects.toEqual({ code: "session", retryable: false });
  }
  const denied = createFlow(async () => ({
    status: 403, ok: false, json: async () => ({ error: "approval" }),
  }), "UTC");
  await expect(denied.waiting()).rejects.toEqual({ code: "approval", retryable: false });
});

test("chat sends the last twenty turns in order and returns a structured error", async () => {
  const history = Array.from({ length: 25 }, (_, i) => ({ role: "user" as const, content: String(i) }));
  const error = { code: "provider", error: "Please try again." };
  let body;
  const flow = createFlow(async (_, init) => {
    body = JSON.parse(init.body);
    return { status: 502, ok: false, json: async () => error };
  }, "UTC");
  expect(await flow.ask({ text: "Next?", chatId: "chat", cards: true, history })).toEqual(error);
  expect(body).toMatchObject({ history: history.slice(5), chatId: "chat", cards: true });
  expect(history).toHaveLength(25);
});

test("an overlap is a conflict for both scheduling writes", async () => {
  const flow = createFlow(async () => ({ ok: true, json: async () => ({ overlap: {} }) }), "UTC");
  await expect(flow.move({ id: "x", kind: "event", version: 1, startsAtMs: 1, endsAtMs: 2 })).rejects.toMatchObject({ code: "conflict" });
  await expect(flow.accept("today", "x")).rejects.toMatchObject({ code: "conflict" });
});
