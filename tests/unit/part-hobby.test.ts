import { afterAll, describe, expect, spyOn, test } from "bun:test";
import {
  type Ask, generalPlan, habitName, hobbies, nextSmall, noAsk, readPlan, readWeek, safety, toSaved, unsafeStep, weekOver,
} from "../../apps/web/lib/parts/hobby/model";
import { samplePath, sampleWeek } from "../../apps/web/lib/parts/hobby/fixture";
import { path as roadmapPath } from "../../apps/web/lib/parts/roadmap/model";
import { expect as check, type Browser } from "@playwright/test";
import { launchChrome } from "./launch-chrome";
import { fixtureScript } from "./fixture-script";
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
      let interrupted = false;
      const out = await askPath(u, input, () => { interrupted = true; });
      return { requests, calls, out, interrupted, ms, timers, lines: log.mock.calls.slice(), browserAborted: browser.mock.calls[0]?.[1]?.signal?.aborted };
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
      const { requests, calls, out, interrupted, browserAborted, ms } = await tap(() => completion(null), ask, failure);
      expect(interrupted).toBe(true);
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

// Both screens use their real form and draft store. The browser never leaves this fixture.
describe.serial("Coach and hobby waiting screens", () => {
  let browser: Browser | undefined;
  let bundle: string;
  afterAll(async () => { await browser?.close(); });

  async function screen(kind: "hobby" | "coach", fallback = false, saved?: ReturnType<typeof toSaved>) {
    if (!browser) {
      const fixture = `
        import {createRoot} from "react-dom/client";
        import {Context} from "@/components/flow/ui";
        import {Coach} from "@/components/flow/Coach";
        import {Drafts,openDrafts} from "@/components/flow/Pages";
        import Hobby from "@/components/parts/hobby/Hobby";
        import {calendar} from "@/lib/insforge/flow/dates";
        const cal=calendar("UTC");
        const view={uid:"local",id:"",mock:false,cal,day:cal.date(),rows:{coach_settings:[]},client:{list:async()=>[]}};
        createRoot(document.querySelector("main")).render(<Context.Provider value={view}>
          <Drafts.Provider value={openDrafts(view.uid)}>{location.pathname==="/coach" ? <Coach/> : <Hobby/>}</Drafts.Provider>
        </Context.Provider>);
      `;
      const built = Bun.spawnSync([process.execPath, "-e", String.raw`
        const contents = await Bun.stdin.text();
        const result = await Bun.build({
          entrypoints:["./app/(tempo)/hobby/page.tsx"], target:"browser", minify:true, loader:{".css":"text"},
          define:{"process.env": JSON.stringify({NODE_ENV:"production"})},
          plugins:[{name:"forms",setup(b){b.onLoad({filter:/hobby\/page\.tsx$/},()=>({loader:"tsx",contents}))}}],
        });
        if (!result.success) throw Error(result.logs.join("\n"));
        await Bun.write(Bun.stdout,result.outputs[0]);
      `], { cwd: import.meta.dir + "/../../apps/web", stdin: Buffer.from(fixture) });
      if (!built.success) throw Error(built.stderr.toString());
      bundle = built.stdout.toString();
      browser = await launchChrome({ args: ["--no-sandbox"] });
    }
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(4000);
    let sends = 0;
    await page.route("**/*", route => {
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      if (route.request().method() !== "POST") return route.abort();
      const input = route.request().postDataJSON();
      if (input.op === "ask" || input.op === "path") {
        sends++;
        if (!fallback) return;
        return route.fulfill({ json: { general: true, plan: generalPlan(input) } });
      }
      return route.fulfill({ json: { items: saved ? [{ id: "path", revision: "1", content: saved }] : [], models: [], chats: [] } });
    });
    await page.clock.install({ time: new Date("2027-01-01T10:00:00Z") });
    await page.clock.pauseAt(new Date("2027-01-01T10:01:00Z"));
    await page.goto("https://example.invalid/" + kind);
    await fixtureScript(page, bundle);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const field = page.getByLabel("What do you want to get into?");
    const can = page.getByLabel("What would “I can do this” look like?");
    return { page, button, field, can, sends: () => sends };
  }

  for (const kind of ["coach", "hobby"] as const) {
    for (const [subject, line] of [["Karate", "Still working on your answer."], ["קראטה", "עדיין מכינים את התשובה שלך."]]) {
      test(kind + " updates one live line at twenty seconds and Stop keeps " + subject, async () => {
        const { page, button, field, can, sends } = await screen(kind);
        try {
          const box = kind === "coach" ? page.getByRole("textbox", { name: "Message", exact: true }) : can;
          if (kind === "hobby") {
            await field.fill(subject);
            await button("Next").click();
          }
          await box.fill(subject);
          await button(kind === "coach" ? "Send" : "Make my path").click();
          await check(button("Stop")).toBeVisible();
          const status = page.getByRole("status").filter({ hasText: line });
          await page.clock.fastForward(19_999);
          expect(await status.count()).toBe(0);
          await page.clock.fastForward(1);
          await check(status).toHaveCount(1, { timeout: 1200 });
          await check(status).toBeVisible();
          await status.evaluate(el => new MutationObserver(() => el.setAttribute("data-repeated", "yes"))
            .observe(el, { childList: true, characterData: true, subtree: true }));
          await page.clock.fastForward(20_000);
          expect(await status.getAttribute("data-repeated")).toBeNull();
          await button("Stop").click();
          await check(box).toHaveValue(subject);
          expect(await status.count()).toBe(0);
          expect(sends()).toBe(1);
        } finally { await page.close(); }
      }, 20000);
    }
  }

  test("new Coach text restarts the twenty seconds without losing that text", async () => {
    const { page, button } = await screen("coach");
    try {
      await page.evaluate(() => {
        const original = window.fetch;
        window.fetch = (url, init) => {
          if (!init?.body || JSON.parse(String(init.body)).op !== "ask") return original(url, init);
          const body = new ReadableStream({
            start(controller) {
              window.addEventListener("preview", () => controller.enqueue(new TextEncoder().encode('{"preview":"Start here."}\n')));
            },
          });
          return Promise.resolve(new Response(body, { headers: { "content-type": "application/x-ndjson" } }));
        };
      });
      await page.getByRole("textbox", { name: "Message", exact: true }).fill("Karate");
      await button("Send").click();
      await check(page.getByText("Answering…")).toBeVisible();
      await page.clock.fastForward(15_000);
      await page.evaluate(() => window.dispatchEvent(new Event("preview")));
      await check(page.getByText("Start here.")).toBeVisible();
      await page.clock.fastForward(19_999);
      const status = page.getByRole("status").filter({ hasText: "Still working on your answer." });
      expect(await status.count()).toBe(0);
      await page.clock.fastForward(1);
      await check(status).toBeVisible({ timeout: 1200 });
      await check(page.getByText("Start here.", { exact: true })).toBeVisible();
      await button("Stop").click();
    } finally { await page.close(); }
  }, 15000);

  test("a long list stays whole when the saved path reopens", async () => {
    const lines = Array.from({ length: 10 }, (_, n) => "Lesson " + n + " " + "name ".repeat(45) + "end " + n);
    const given = { ...ask, syllabus: lines.join("\n") };
    const saved = toSaved(given, generalPlan(given), true, ids, "2027-01-01");
    expect(roadmapPath.safeParse(saved).success).toBe(true);
    const { page } = await screen("hobby", false, hobbies([{ content: saved }])[0].content);
    try {
      const road = page.locator(".hobby-road");
      await check(road).toBeVisible();
      const names = await road.locator("p").allTextContents();
      expect(names.filter(s => s.includes("Lesson")).map(s => s.replace("From your list: ", ""))).toEqual(lines);
    } finally { await page.close(); }
  }, 15000);

  test("the example fits any subject in both languages", async () => {
    const { page, field, can, button } = await screen("hobby");
    try {
      for (const subject of ["Karate", "Psychology", "Japan", "יפן"]) {
        await field.fill(subject);
        await button("Next").click();
        expect(await can.getAttribute("placeholder")).toBe(subject === "יפן" ? "אני יכול להסביר את הצעד הראשון לחבר" : "I can explain the first step to a friend");
        await button("Back").click();
      }
    } finally { await page.close(); }
  }, 15000);

  test("an unusable answer explains the plain path and keeps the words for retry", async () => {
    const { page, field, can, button, sends } = await screen("hobby", true);
    try {
      await field.fill("Karate");
      await button("Next").click();
      await can.fill("Show one kata");
      await button("Make my path").click();
      await check(button("Yes, start")).toBeVisible();
      const notice = page.getByRole("status").filter({ hasText: "plain path" });
      await page.addStyleTag({ content: ".hobby output { display:block; width:338px; font:18px/30px Arial,sans-serif }" });
      expect(await notice.evaluate(el => el.clientHeight)).toBe(30);
      expect(await notice.textContent()).toBe("The answer didn’t fit. Here’s a plain path.");
      await button("Try again").click();
      await button("Change my answers").click();
      await check(can).toHaveValue("Show one kata");
      expect(sends()).toBe(2);
    } finally { await page.close(); }
  }, 15000);
});
