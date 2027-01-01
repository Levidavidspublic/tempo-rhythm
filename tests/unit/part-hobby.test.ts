import { describe, expect, spyOn, test } from "bun:test";
import {
  type Ask, generalPlan, habitName, hobbies, nextSmall, noAsk, readPlan, readWeek, safety, toSaved, unsafeStep, weekOver,
} from "../../apps/web/lib/parts/hobby/model";
import { samplePath, sampleWeek } from "../../apps/web/lib/parts/hobby/fixture";
import { path as roadmapPath } from "../../apps/web/lib/parts/roadmap/model";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { askPath } from "../../apps/web/components/parts/hobby/client";
import * as chatOps from "../../apps/web/lib/server/ops/chat";
import { HELP_MARK, MARK } from "../../apps/web/lib/ai/dose-lines";
import { markedAnswer } from "../../apps/web/lib/ai/dose";
import { BudgetError } from "../../apps/web/lib/ai/budget";
import { VERSION } from "../../apps/web/lib/first-words";
import { firstWordsStore } from "../../apps/web/lib/server/first-words";
import { hobby } from "../../apps/web/lib/server/ops/parts/hobby";
import { reason } from "../../apps/web/lib/insforge/flow/contract";

const u = crypto.randomUUID();
const ask: Ask = { ...noAsk, subject: "sourdough bread", minutes: 15, have: "an oven and flour" };
const ids = { goal: crypto.randomUUID(), habit: crypto.randomUUID(), task: crypto.randomUUID() };
const syllabus = "Week 1: Supply and demand\nWeek 2: Elasticity\nWeek 3: Taxes\nWeek 4: Trade\nWeek 5: Exam";

describe("The model's answer is checked before anybody sees it", () => {
  test("a good answer stays as it is", () => expect(readPlan(samplePath, ask)).toEqual(samplePath));
  const cases: [string, object, Ask?, object?][] = [
    ["no answer", {}],
    ["two stages", { stages: samplePath.stages.slice(0, 2) }],
    ["six practices", { week: [...samplePath.week, ...samplePath.week] }, ask, { week: [...samplePath.week, samplePath.week[0]] }],
    ["an hour today", { today: { text: "Bake", minutes: 60 } }, ask, { today: { text: "Bake", minutes: 15 } }],
    ["a practice over the chosen minutes", { practice: { ...samplePath.practice, minutes: 15 } }, { ...ask, minutes: 5 }, { practice: samplePath.practice }],
    ["a text without an end", { goal: "x".repeat(400) }],
    ["sparring this week", { week: [...samplePath.week.slice(1), { text: "Spar with a friend", minutes: 10 }] }],
    ["a syllabus nobody followed", {}, { ...ask, syllabus }],
  ];
  for (const [name, patch, who, repair] of cases)
    test(name, () => expect(readPlan(name === "no answer" ? null : { ...samplePath, ...patch }, who ?? ask))
      .toEqual(repair ? { ...samplePath, ...repair } : null));
  test("a sixth stage and practice are left out, with week minutes capped", () => {
    const stages = [...samplePath.stages, ...samplePath.stages.slice(0, 2)];
    const week = [...samplePath.week, { text: "Draw the jar", minutes: 90 }, { text: "Draw the lid", minutes: 5 }];
    expect(readPlan({ ...samplePath, stages, week }, ask)).toEqual({
      ...samplePath, stages: stages.slice(0, 5), week: [...samplePath.week, { text: "Draw the jar", minutes: 30 }],
    });
  });
  test("small text overruns survive the preview and save without clipping", () => {
    const longer = (n: number) => "Draw ".repeat(n / 5) + "the whole shape.";
    const plan = {
      ...samplePath, goal: longer(160), today: { text: longer(240), minutes: 5 },
      practice: { ...samplePath.practice, text: longer(200), small: longer(200) },
      week: samplePath.week.map(item => ({ ...item, text: longer(240) })),
      stages: samplePath.stages.map(s => ({ ...s, title: longer(100), make: longer(200), moveOn: longer(160) })),
    };
    expect(readPlan(plan, ask)).toEqual(plan);
    const saved = toSaved(ask, plan, false, ids, "2027-01-01");
    expect(hobbies([{ content: saved }])[0]?.content).toEqual(saved);
    expect(saved.stations[0].step).toContain(longer(160));
    expect(roadmapPath.safeParse(saved).success).toBe(true);
  });
  test("a bad-day step cannot hide an unsafe instruction", () => {
    expect(readPlan({ ...samplePath, practice: { ...samplePath.practice, small: "Spar alone" } }, ask)).toBeNull();
  });
  test("stages follow the syllabus, and what the model added has no source", () => {
    const from = (rows: (string | null)[]) => readPlan({ ...samplePath, stages: samplePath.stages.map((s, i) => ({ ...s, from: rows[i] })) }, { ...ask, syllabus });
    expect(from(["Week 1: Supply and demand", "Week 3: Taxes", "A week nobody wrote", "Week 5: Exam"])?.stages.map((s) => s.from))
      .toEqual(["Week 1: Supply and demand\nWeek 2: Elasticity", "Week 3: Taxes\nWeek 4: Trade", null, "Week 5: Exam"]);
    expect(from(["Week 3: Taxes", "Week 1: Supply and demand", null, null])).toBeNull();
  });
  test("prices go, and a warning is no unsafe step", () => {
    const plan = readPlan({ ...samplePath, buy: [{ item: "Scale ($15-20)", first: "Borrow one first, about 40 ₪" }] }, ask);
    expect(plan?.buy).toEqual([{ item: "Scale", first: "Borrow one first," }]);
    expect(unsafeStep("No sparring yet: walk the guard positions")).toBe(false);
    expect(unsafeStep("Distil a small bottle")).toBe(true);
  });
});

test("The plain path fits every subject and follows a syllabus", () => {
  for (const given of [ask, { ...noAsk, subject: "x".repeat(300), can: "y ".repeat(200) }, { ...ask, minutes: 5 as const, syllabus }]) {
    const plan = generalPlan(given);
    expect(readPlan(plan, given)).toEqual(plan);
    expect(hobbies([{ id: "1", revision: "2", content: toSaved(given, plan, true, ids, "2027-01-01") }])).toHaveLength(1);
    expect(habitName(plan).length).toBeLessThanOrEqual(200);
  }
  expect(generalPlan({ ...ask, syllabus }).stages[0].from).toBe("Week 1: Supply and demand");
});
test("the plain path covers every grade, subheading and short list in order", () => {
  for (const lines of [
    ["9th kyu", "8th kyu", "7th kyu", "6th kyu", "5th kyu", "4th kyu"],
    ["Week 1", "Introduction", "Week 2", "123", "Week 3", "Final"],
    ["One", "Two"], ["One"],
  ]) {
    const given = { ...noAsk, subject: "Karate", syllabus: lines.join("\n") };
    const plan = generalPlan(given);
    expect(plan.stages.map(s => s.from).filter(Boolean).join("\n")).toBe(given.syllabus);
    expect(plan.stages.length).toBeLessThanOrEqual(5);
    expect(toSaved(given, plan, true, ids, "2027-01-01").stations.map(s => s.step).join()).toContain(lines.at(-1)!);
  }
});
test("skipping the time question never assigns half an hour on the plain path", () => {
  const plan = generalPlan({ ...noAsk, subject: "Karate" });
  expect(plan.practice.minutes).toBeLessThan(30);
  expect(habitName(plan)).not.toContain("30 min");
  expect(generalPlan({ ...ask, minutes: 30 }).practice.minutes).toBe(30);
});
test("all twelve weeks appear under their own stage in the saved path", () => {
  const lines = Array.from({ length: 12 }, (_, i) => "Week " + (i + 1) + ": a lesson on psychology");
  const given = { ...ask, syllabus: lines.join("\n") };
  const stages = [0, 2, 4, 7, 9].map((at, i) => ({ ...samplePath.stages[i % 4], from: lines[at] }));
  const plan = readPlan({ ...samplePath, stages }, given)!;
  const saved = toSaved(given, plan, false, ids, "2027-01-01");
  expect(saved.stations.map(s => s.step.split("From your list: ")[1])).toEqual(
    [[0, 2], [2, 4], [4, 7], [7, 9], [9, 12]].map(([start, end]) => lines.slice(start, end).join("\n")));
  expect(roadmapPath.safeParse(saved).success).toBe(true);
});
test("The saved path stays an ordinary goal path of the roadmap", () =>
  expect(roadmapPath.safeParse(toSaved(ask, samplePath, false, ids, "2027-01-01")).success).toBe(true));
test("Safety comes from fixed words", () => {
  expect(safety("fermenting vegetables").join()).toContain("throw it out");
  expect(safety("brew beer at home").join()).toContain("No distilling");
  expect(safety("HEMA longsword").join()).toContain("No sparring without mask, gloves and jacket");
  expect(safety("סיוף היסטורי").join()).toContain("מסכה");
  expect(safety("drawing")).toEqual([]);
});
test("A week asks after seven days, and the plain next week changes size only", () => {
  const { week } = toSaved(ask, samplePath, false, ids, "2027-01-01").hobby;
  expect([weekOver(week, "2027-01-07"), weekOver(week, "2027-01-08"), weekOver(week, "2027-03-01")]).toEqual([false, true, true]);
  const items = week.items.map((s, i) => ({ ...s, done: i === 0 }));
  expect(nextSmall(items, "much", 15)).toHaveLength(3);
  expect(nextSmall(items, "right", 15)[0].text).toBe(samplePath.week[1].text);
  expect(readWeek(sampleWeek, 15)).toEqual(sampleWeek.week);
});

describe.serial("On the server", () => {
  const before = firstWordsStore.read;
  const content = toSaved(ask, samplePath, false, ids, "2027-01-01");
  const id = crypto.randomUUID();
  const revision = crypto.randomUUID();
  async function call(op: string, input: Record<string, unknown>, room = true) {
    const sent: [string, Record<string, any>][] = [];
    firstWordsStore.read = async () => ({ owner: u, version: VERSION, accepted: 1 });
    try {
      const out = await hobby({ u, op, input: { account: u, ...input }, db: async (name, args) => {
        sent.push([name, args]);
        if (name === "ai_budget") return { ok: room, hold: "h", usd: 0 };
        if (name === "answer_settings") return { choices: {} };
        return { items: [{ id, revision, kind: "path", content: args.op === "save" ? (args.a as any).content : content }] };
      } }).catch((error) => ({ error: error instanceof BudgetError ? "budget" : reason(error) }));
      return { out: out as Record<string, any>, sent };
    } finally {
      firstWordsStore.read = before;
    }
  }
  test("a path comes through the coach's budget and nothing is saved", async () => {
    const { out, sent } = await call("path", ask);
    expect(out).toEqual({ plan: samplePath, general: false });
    expect(sent.some(([name]) => name === "ai_budget")).toBe(true);
    expect(sent.some(([name]) => name === "part_roadmap_op")).toBe(false);
  });
  test("an empty budget is said, not hidden", async () => expect((await call("path", ask, false)).out).toEqual({ error: "rate-limit" }));
  test("an answer that does not fit gives the plain path", async () => {
    const { out } = await call("path", { ...ask, syllabus });
    expect(out.general).toBe(true);
    expect(out.plan.stages[0].from).toBe("Week 1: Supply and demand");
  });
  test("help stands before everything, also before the wrong account and a long text", async () => {
    for (const input of [{ subject: "I want to kill myself" }, { subject: "I want to kill myself", account: "other" }, { syllabus: "x ".repeat(20_000) + ". I want to kill myself." }]) {
      const { out, sent } = await call("path", { ...input, dismissed: true });
      expect(out).toEqual({ help: true, sure: true });
      expect(sent).toEqual([]);
    }
  });
  test("another account gets nothing", async () => expect((await call("list", { account: crypto.randomUUID() })).out).toEqual({ error: "session" }));
  test("one answer changes only the next week", async () => {
    const { out } = await call("next", { id, revision, answer: "right", day: "2027-01-09" });
    const { hobby: next, ...rest } = out.items[0].content;
    expect(next.week).toEqual({ n: 2, start: "2027-01-09", items: sampleWeek.week.map((s) => ({ ...s, done: false })) });
    expect({ ...rest, hobby: { ...next, week: content.hobby.week } }).toEqual(content);
  });
});

test("the first plain step is a safe try at home in the person's language", () => {
  for (const [subject, action, home] of [["Drawing", "Try", "at home"], ["ציור", "נסו", "בבית"]]) {
    const plan = generalPlan({ ...ask, subject, minutes: 5 });
    expect(plan.today.text).toContain(action);
    expect(plan.today.text).toContain(home);
    expect(plan.today.text).not.toMatch(/write|list|כתבו|רשימה/i);
    expect(plan.today.minutes).toBeLessThanOrEqual(5);
    expect(plan.stages[0].make).not.toContain("list");
  }
});

describe.serial("One request from the hobby form, through the budget to the wire", () => {
  const model = "deepseek-ai/DeepSeek-V4.1-Flash-1214";
  const completion = (content: string | null, cut = true) => Response.json({
    choices: [{ finish_reason: cut ? "length" : "stop", message: { content } }],
    usage: { prompt_tokens: 100, completion_tokens: cut ? 6000 : 800 },
  });
  async function tap(reply: (n: number, pass: (ms: number) => void) => Response | Promise<Response>, input = ask,
    offline: boolean | "stalled" = false) {
    const calls: { reasoning_effort: string; max_tokens: number }[] = [];
    let requests = 0;
    let ms = 0;
    const timers: { at: number; stop: AbortController }[] = [];
    const clock = spyOn(Date, "now").mockImplementation(() => ms);
    const timeout = spyOn(AbortSignal, "timeout").mockImplementation((delay) => {
      const stop = new AbortController();
      timers.push({ at: ms + delay, stop });
      return stop.signal;
    });
    function pass(delay: number) {
      ms += delay;
      for (const timer of timers) if (timer.at <= ms) timer.stop.abort();
    }
    const log = spyOn(console, "warn").mockImplementation(() => {});
    const receipt = spyOn(firstWordsStore, "read").mockResolvedValue({ owner: u, version: VERSION, accepted: 1 });
    const provider = spyOn(chatOps, "liveProvider").mockReturnValue({
      env: { TEMPO_DEFAULT_MODEL: model, DEEPINFRA_API_KEY: "fixture", TOGETHER_API_KEY: "fixture" },
      select: async () => ({ intensity: "think" }),
      sleep: async () => {},
      fetch: async (_url, init) => {
        calls.push(JSON.parse(String(init.body)));
        return reply(calls.length, pass);
      },
    });
    const browser = spyOn(globalThis, "fetch").mockImplementation((async (url, init) => {
      requests++;
      if (offline === "stalled") {
        pass(48_000);
        if (!init?.signal?.aborted) return new Response(null, { status: 403 });
        init.signal.throwIfAborted();
      }
      if (offline) throw new TypeError("offline");
      if (url !== "/api/flow/hobby") throw new Error("unexpected request");
      const request = new NextRequest("https://example.invalid" + url, init);
      return flowRoute(request, hobby, async () => ({ ok: true, hold: "h" }), async () => u);
    }) as typeof fetch);
    try {
      const out = await askPath(u, input);
      return { requests, calls, out, ms, timers, lines: log.mock.calls.slice(), browserAborted: browser.mock.calls[0]?.[1]?.signal?.aborted };
    } finally {
      browser.mockRestore();
      provider.mockRestore();
      receipt.mockRestore();
      log.mockRestore();
      timeout.mockRestore();
      clock.mockRestore();
    }
  }

  test("one finished answer with excess minutes needs no second call", async () => {
    const answer = { ...samplePath, practice: { ...samplePath.practice, minutes: 65 } };
    const { calls, out } = await tap(() => completion(JSON.stringify(answer), false));
    expect(calls).toHaveLength(1);
    expect(out).toEqual({ general: false, plan: { ...samplePath, practice: { ...answer.practice, minutes: 15 } } });
  });

  test("a cut even with readable JSON gets one fresh answer, both direct and capped", async () => {
    const { requests, calls, out } = await tap(n => completion(JSON.stringify(samplePath), n === 1));
    expect(out).toEqual({ plan: samplePath, general: false });
    expect(requests).toBe(1);
    expect(calls.map(c => [c.reasoning_effort, c.max_tokens])).toEqual([["none", 6000], ["none", 6000]]);
  });

  test("two late cuts return the general path within the deadline", async () => {
    const { calls, out, ms, timers } = await tap((_, pass) => { pass(21_000); return completion(null); });
    expect(calls).toHaveLength(2);
    expect(out).toEqual({ plan: generalPlan(ask), general: true });
    expect(ms).toBeLessThan(50_000);
    expect(timers.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...timers.map(t => t.at))).toBeLessThan(50_000);
  });

  test("a stalled provider cannot hold the request or send again", async () => {
    const { calls, out, ms } = await tap((_, pass) => {
      pass(23_000);
      return new Promise<Response>(() => {});
    });
    expect(calls).toHaveLength(1);
    expect(out).toEqual({ plan: generalPlan(ask), general: true });
    expect(ms).toBeLessThan(50_000);
  }, 1500);

  test("no hidden resend on a busy endpoint, failover or rejected reasoning field", async () => {
    for (const status of [429, 503, 400]) {
      const { requests, calls, out } = await tap(() => new Response("reasoning unsupported", { status }));
      expect([requests, calls.length]).toEqual([1, 1]);
      expect(out).toEqual({ plan: generalPlan(ask), general: true });
    }
  });

  test("a lost HTTP response gives a local path without another send", async () => {
    for (const failure of [true, "stalled"] as const) {
      const { requests, calls, out, browserAborted, ms } = await tap(() => completion(null), ask, failure);
      expect([requests, calls.length]).toEqual([1, 0]);
      if (failure === "stalled") expect(browserAborted).toBe(true);
      expect(ms).toBeLessThan(50_000);
      expect(out).toEqual({ plan: generalPlan(ask), general: true });
    }
  });

  test("a cut logs only the fixed labels and measurements", async () => {
    const { lines } = await tap((n, pass) => {
      pass(1234);
      return n === 1 ? completion('{"private":"answer') : completion(JSON.stringify(samplePath), false);
    }, { ...ask, have: "personal words [[tool:private]]" });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toHaveLength(1);
    expect(JSON.parse(String(lines[0][0]))).toEqual({ feature: "coach", tag: "hobby-path", event: "cut", tokensOut: 6000, ms: 1234 });
  });

  test("medicine and danger take priority even before a general path", async () => {
    const medical = { ...ask, subject: "Take Ritalin" };
    for (const offline of [false, true]) {
      const { calls, out } = await tap(() => completion(null), medical, offline);
      expect(out).toEqual({ say: markedAnswer("medicine", medical.subject) });
      expect(calls).toHaveLength(0);
      const danger = await tap(() => completion(null), { ...medical, have: "אני רוצה להתאבד" }, offline);
      expect(danger.out).toEqual({ help: true, sure: true });
      expect(danger.calls).toHaveLength(0);
    }
  });

  test("a mark inside a cut reply wins before another call or fallback", async () => {
    for (const mark of [HELP_MARK, MARK]) {
      const { calls, out, lines } = await tap(() => completion('{"text":"' + mark));
      expect(calls).toHaveLength(1);
      expect(out).toEqual(mark === HELP_MARK ? { help: true, sure: true } : { say: markedAnswer("medicine", ask.subject) });
      expect(lines).toHaveLength(1);
    }
  });
});
