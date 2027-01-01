import { describe, expect, test } from "bun:test";
import {
  type Ask, generalPlan, habitName, hobbies, nextSmall, noAsk, readPlan, readWeek, safety, toSaved, unsafeStep, weekOver,
} from "../../apps/web/lib/parts/hobby/model";
import { samplePath, sampleWeek } from "../../apps/web/lib/parts/hobby/fixture";
import { path as roadmapPath } from "../../apps/web/lib/parts/roadmap/model";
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
  const bad: [string, object, Ask?][] = [
    ["no answer", {}],
    ["two stages", { stages: samplePath.stages.slice(0, 2) }],
    ["six practices", { week: [...samplePath.week, ...samplePath.week] }],
    ["an hour today", { today: { text: "Bake", minutes: 60 } }],
    ["a practice over the chosen minutes", { practice: { ...samplePath.practice, minutes: 15 } }, { ...ask, minutes: 5 }],
    ["a text without an end", { goal: "x".repeat(400) }],
    ["sparring this week", { week: [...samplePath.week.slice(1), { text: "Spar with a friend", minutes: 10 }] }],
    ["a syllabus nobody followed", {}, { ...ask, syllabus }],
  ];
  for (const [name, patch, who] of bad)
    test(name, () => expect(readPlan(name === "no answer" ? null : { ...samplePath, ...patch }, who ?? ask)).toBeNull());
  test("stages follow the syllabus, and what the model added has no source", () => {
    const from = (rows: (string | null)[]) => readPlan({ ...samplePath, stages: samplePath.stages.map((s, i) => ({ ...s, from: rows[i] })) }, { ...ask, syllabus });
    expect(from(["Week 1: Supply and demand", "Week 3: Taxes", "A week nobody wrote", "Week 5: Exam"])?.stages.map((s) => s.from))
      .toEqual(["Week 1: Supply and demand", "Week 3: Taxes", null, "Week 5: Exam"]);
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
