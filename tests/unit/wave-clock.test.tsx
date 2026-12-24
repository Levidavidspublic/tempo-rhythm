// Proof of the coach clock: the line that is sent to the model, and the start card on Today.
import { describe, expect, test } from "bun:test";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { coach } from "../../apps/web/lib/server/ops/flow/coach";
import { mergeJob, planJob, workStep } from "../../apps/web/lib/harness/coach";
import { nowLine, pickZone } from "../../apps/web/lib/ai/now";
import { startStillOpen } from "../../apps/web/components/flow/Reach";
import type { ChatMessage, ProviderDeps } from "../../apps/web/lib/ai/provider";
import type { ReachItem } from "../../apps/web/lib/reach/types";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TASK = "30000000-0000-4000-8000-000000000001";
const NONE = { gone: [], live: [] };
/** 24 December 2026, 18:25 UTC. */
const NOW = Date.parse("2026-12-24T18:25:00.000Z");
const JERUSALEM =
  "Now for this person: Thursday, 24 December 2026, 20:25 (Asia/Jerusalem). Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. You do not know a shop's or an office's opening hours: say so, and say what is usual if that helps.";
const KOLKATA =
  "Now for this person: Thursday, 24 December 2026, 23:55 (Asia/Kolkata). Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. You do not know a shop's or an office's opening hours: say so, and say what is usual if that helps.";
const AUCKLAND =
  "Now for this person: Friday, 25 December 2026, 07:25 (Pacific/Auckland). Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. You do not know a shop's or an office's opening hours: say so, and say what is usual if that helps.";
const UNKNOWN =
  "Now for this person: Thursday, 24 December 2026, 18:25 (UTC). The person's own zone is not known: ask before you name a clock time. Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. You do not know a shop's or an office's opening hours: say so, and say what is usual if that helps.";
const AFTER_MIDNIGHT =
  "Now for this person: Friday, 25 December 2026, 00:30 (Asia/Jerusalem). Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. You do not know a shop's or an office's opening hours: say so, and say what is usual if that helps.";
const SUMMER =
  "Now for this person: Wednesday, 15 July 2026, 20:25 (Asia/Jerusalem). Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. You do not know a shop's or an office's opening hours: say so, and say what is usual if that helps.";

async function withClock<T>(ms: number, run: () => Promise<T> | T): Promise<T> {
  const real = Date.now;
  Date.now = () => ms;
  try {
    return await run();
  } finally {
    Date.now = real;
  }
}

function sentOf(messages: ChatMessage[]) {
  return messages.map((m) => m.content).join("\n");
}

function spyProvider(got: { sent: string }): ProviderDeps {
  return {
    env: { DEEPINFRA_API_KEY: "not-a-key", TEMPO_DEFAULT_MODEL: "zai-org/GLM-4.6" },
    sleep: async () => {},
    resolveUserEndpoint: async () => null,
    fetch: async (_url, init) => {
      const { messages } = JSON.parse(String(init?.body)) as { messages: ChatMessage[] };
      got.sent = sentOf(messages);
      const stuck = got.sent.includes("[[tool:coach-stuck-");
      const content = stuck ? '{"step":"Open it.","minutes":1}' : "Okay.";
      return Response.json({ choices: [{ message: { content } }], usage: {} });
    },
  };
}

function chatDb(zone: { saved?: boolean; timeZone?: string } | ((u: string) => { saved?: boolean; timeZone?: string })): Rpc {
  return async (name, args) => {
    if (name === "flow_reach" && args.op === "zone") {
      const row = typeof zone === "function" ? zone(String(args.u)) : zone;
      return row;
    }
    if (name === "flow_coach" && args.op === "retired") return NONE;
    if (name === "flow_coach" && args.op === "context") return { memories: [], tasks: [], notes: [], dial: 5 };
    if (name === "flow_coach" && args.op === "stuck") return { task: null, dial: 5 };
    if (name === "flow_coach" && args.op === "clean") return { keep: [] };
    if (name === "chat_thread" && args.op === "save") return { id: "20000000-0000-4000-8000-000000000001" };
    if (name === "source_context") return { hits: [] };
    return {};
  };
}

async function askChat(
  text: string,
  extra: Input = {},
  zone: { saved?: boolean; timeZone?: string } = { saved: true, timeZone: "Asia/Jerusalem" },
  u = A,
) {
  const got = { sent: "" };
  await withClock(NOW, () =>
    chatOp(u, { op: "ask", text, ...extra }, {
      db: chatDb(zone),
      env: { DEEPINFRA_API_KEY: "not-a-key", TEMPO_DEFAULT_MODEL: "zai-org/GLM-4.6" },
      provider: spyProvider(got),
      ledger: { spentToday: async () => 0, record: async () => {} },
    }),
  );
  return got.sent;
}

async function withJobsEnv<T>(run: () => Promise<T>): Promise<T> {
  const env = { ...process.env };
  const real = globalThis.fetch;
  const set = {
    AI_PROVIDER: "deepinfra",
    DEEPINFRA_API_KEY: "not-a-key",
    TEMPO_DEFAULT_MODEL: "zai-org/GLM-4.6",
    NODE_ENV: "production",
  };
  Object.assign(process.env, set);
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
    for (const key of Object.keys(set))
      if (env[key] === undefined) delete process.env[key];
      else Object.assign(process.env, { [key]: env[key] });
  }
}

function jobsDb(got: { sent: string }, zone: { saved?: boolean; timeZone?: string } = { saved: true, timeZone: "Asia/Jerusalem" }): Rpc {
  return async (name, args) => {
    if (name === "flow_reach" && args.op === "zone") return zone;
    if (name === "ai_budget" && args.op === "reserve") return { ok: true, hold: "h" };
    if (name === "ai_budget") return { ok: true };
    if (name === "source_context") return { hits: [] };
    return {};
  };
}

describe("the clock line", () => {
  test("names weekday, date, local time and zone in one line", () => {
    expect(nowLine(NOW, "Asia/Jerusalem")).toBe(JERUSALEM);
    expect(nowLine(NOW, "Asia/Kolkata")).toBe(KOLKATA);
    expect(nowLine(NOW, "Pacific/Auckland")).toBe(AUCKLAND);
    expect(nowLine(NOW, "Asia/Jerusalem").includes("\n")).toBe(false);
  });
  test("after midnight the day is the person's day, not UTC's", () => {
    expect(nowLine(Date.parse("2026-12-24T22:30:00.000Z"), "Asia/Jerusalem")).toBe(AFTER_MIDNIGHT);
  });
  test("a summer-time day uses the summer offset", () => {
    expect(nowLine(Date.parse("2026-07-15T17:25:00.000Z"), "Asia/Jerusalem")).toBe(SUMMER);
  });
  test("a wrong zone string is ignored", () => {
    expect(pickZone({ saved: false, timeZone: null }, "Not/AZone")).toEqual({ zone: "UTC", known: false });
    expect(nowLine(NOW, "UTC", false)).toBe(UNKNOWN);
  });
  test("a saved zone wins, a default UTC row does not when the browser says otherwise", () => {
    expect(pickZone({ saved: true, timeZone: "Asia/Jerusalem" }, "UTC")).toEqual({
      zone: "Asia/Jerusalem",
      known: true,
    });
    expect(pickZone({ saved: true, timeZone: "UTC" }, "Asia/Jerusalem")).toEqual({
      zone: "Asia/Jerusalem",
      known: true,
    });
    expect(pickZone({ saved: false, timeZone: null }, "Asia/Kolkata")).toEqual({
      zone: "Asia/Kolkata",
      known: true,
    });
    expect(pickZone({ saved: true, timeZone: "UTC" }, null)).toEqual({ zone: "UTC", known: false });
  });
});

describe.serial("every coach call sends the line", () => {
  test("plain chat sends the line, and a message that says it is 9 does not change it", async () => {
    const sent = await askChat("what time is it now for me, and is the bank still open?");
    expect(sent).toContain(JERUSALEM);
    const lying = await askChat("it is 9 in the morning");
    expect(lying).toContain(JERUSALEM);
    expect(lying).not.toContain("09:00");
  });
  test("chat stuck sends the line", async () => {
    const sent = await askChat("I'm stuck on the report");
    expect(sent).toContain(JERUSALEM);
    expect(sent).toContain("Give exactly one next step");
  });
  test("the stuck operation sends the line", async () => {
    const got = { sent: "" };
    const env = { ...process.env };
    const real = globalThis.fetch;
    Object.assign(process.env, {
      AI_PROVIDER: "deepinfra",
      DEEPINFRA_API_KEY: "not-a-key",
      TEMPO_DEFAULT_MODEL: "zai-org/GLM-4.6",
      NODE_ENV: "production",
    });
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const { messages } = JSON.parse(String(init?.body)) as { messages: ChatMessage[] };
      got.sent = sentOf(messages);
      return Response.json({ choices: [{ message: { content: '{"step":"Open it.","minutes":1}' } }], usage: {} });
    }) as unknown as typeof fetch;
    try {
      await withClock(NOW, () =>
        coach({
          u: A,
          op: "stuck",
          input: { text: "the report", timeZone: "Asia/Jerusalem" },
          db: async (name, args) => {
            if (name === "ai_budget" && args.op === "reserve") return { ok: true, hold: "h" };
            if (name === "ai_budget") return { ok: true };
            return chatDb({ saved: true, timeZone: "Asia/Jerusalem" })(name, args);
          },
        }),
      );
    } finally {
      globalThis.fetch = real;
      for (const key of ["AI_PROVIDER", "DEEPINFRA_API_KEY", "TEMPO_DEFAULT_MODEL", "NODE_ENV"])
        if (env[key] === undefined) delete process.env[key];
        else Object.assign(process.env, { [key]: env[key] });
    }
    expect(got.sent).toContain(JERUSALEM);
    expect(got.sent).toContain("Give exactly one next step");
  });
  test("the jobs planner sends the line", async () => {
    const got = { sent: "" };
    await withJobsEnv(async () => {
      globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
        const { messages } = JSON.parse(String(init?.body)) as { messages: ChatMessage[] };
        got.sent = sentOf(messages);
        return Response.json({
          choices: [{ message: { content: '{"steps":["Draft two small actions"]}' } }],
          usage: {},
        });
      }) as unknown as typeof fetch;
      await withClock(NOW, () => planJob(jobsDb(got), A, { goal: "Water the plants" }));
    });
    expect(got.sent).toContain(JERUSALEM);
  });
  test("a jobs step sends the line", async () => {
    const got = { sent: "" };
    await withJobsEnv(async () => {
      globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
        const { messages } = JSON.parse(String(init?.body)) as { messages: ChatMessage[] };
        got.sent = sentOf(messages);
        return Response.json({
          choices: [{ message: { content: '{"result":"Water if dry."}' } }],
          usage: {},
        });
      }) as unknown as typeof fetch;
      await withClock(NOW, () =>
        workStep(jobsDb(got), {
          owner: A,
          id: "run",
          goal: "Water",
          plan: ["Draft two small actions"],
          results: [],
          lease: "l",
          timeZone: "Asia/Jerusalem",
        }),
      );
    });
    expect(got.sent).toContain(JERUSALEM);
  });
  test("a jobs merge sends the line", async () => {
    const got = { sent: "" };
    await withJobsEnv(async () => {
      globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
        const { messages } = JSON.parse(String(init?.body)) as { messages: ChatMessage[] };
        got.sent = sentOf(messages);
        return Response.json({
          choices: [{ message: { content: '{"complete":true,"body":"Done."}' } }],
          usage: {},
        });
      }) as unknown as typeof fetch;
      await withClock(NOW, () =>
        mergeJob(jobsDb(got), {
          owner: A,
          id: "run",
          goal: "Water",
          plan: ["Draft two small actions"],
          results: ["Water if dry."],
          lease: "l",
          timeZone: "Asia/Jerusalem",
        }),
      );
    });
    expect(got.sent).toContain(JERUSALEM);
  });
  test("a wrong browser zone falls back, and two accounts keep their own zones", async () => {
    const wrong = await askChat("hello", { timeZone: "Not/AZone" }, { saved: false });
    expect(wrong).toContain(UNKNOWN);
    const a = await askChat("hello", { timeZone: "Pacific/Auckland" }, (u) =>
      u === A ? { saved: true, timeZone: "Asia/Jerusalem" } : { saved: true, timeZone: "Pacific/Auckland" },
    );
    const bGot = { sent: "" };
    await withClock(NOW, () =>
      chatOp(B, { op: "ask", text: "hello", timeZone: "Asia/Jerusalem" }, {
        db: chatDb((u) =>
          u === B ? { saved: true, timeZone: "Pacific/Auckland" } : { saved: true, timeZone: "Asia/Jerusalem" },
        ),
        env: { DEEPINFRA_API_KEY: "not-a-key", TEMPO_DEFAULT_MODEL: "zai-org/GLM-4.6" },
        provider: spyProvider(bGot),
        ledger: { spentToday: async () => 0, record: async () => {} },
      }),
    );
    expect(a).toContain(JERUSALEM);
    expect(a).not.toContain("Pacific/Auckland");
    expect(bGot.sent).toContain(AUCKLAND);
    expect(bGot.sent).not.toContain("Asia/Jerusalem");
  });
  test("the line holds no email and no other account", async () => {
    const sent = await askChat("hello");
    expect(sent).toContain(JERUSALEM);
    expect(sent).not.toMatch(/@/);
    expect(JERUSALEM).not.toContain(A);
    expect(JERUSALEM).not.toContain(B);
  });
});

describe("the start card", () => {
  const start = (more: Partial<ReachItem> & Record<string, unknown> = {}): ReachItem & Record<string, unknown> => ({
    id: "s1",
    kind: "start",
    body: "Time to start",
    dueAt: NOW - 3 * 3600_000,
    sentAt: NOW - 3 * 3600_000,
    state: "sent",
    targetId: TASK,
    endsAtMs: NOW + 10 * 60_000,
    startsAtMs: NOW - 20 * 60_000,
    startDueMs: NOW - 20 * 60_000,
    blockStatus: "planned",
    blockGone: false,
    ...more,
  });
  test("a block that still runs keeps its card", () => {
    expect(startStillOpen(start(), NOW)).toBe(true);
  });
  test("once the block has ended the card is gone", () => {
    expect(startStillOpen(start({ endsAtMs: NOW - 1 }), NOW)).toBe(false);
  });
  test("a moved, done, skipped or deleted block loses the card", () => {
    expect(startStillOpen(start({ startsAtMs: NOW + 3600_000, startDueMs: NOW - 20 * 60_000 }), NOW)).toBe(false);
    expect(startStillOpen(start({ blockStatus: "done" }), NOW)).toBe(false);
    expect(startStillOpen(start({ blockStatus: "skipped" }), NOW)).toBe(false);
    expect(startStillOpen(start({ blockGone: true }), NOW)).toBe(false);
  });
  test("when the end cannot be known the card stays", () => {
    const bare: ReachItem = {
      id: "s1",
      kind: "start",
      body: "Time to start",
      dueAt: NOW,
      sentAt: NOW,
      state: "sent",
      targetId: TASK,
    };
    expect(startStillOpen(bare, NOW)).toBe(true);
  });
});
