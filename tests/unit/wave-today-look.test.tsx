import { fixtureScript } from "./fixture-script";
import { routes } from "../../apps/web/components/flow/routes";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { helpPhrases, roomNumbers } from "./help-phrases";
// The look of Today: the coach's word, three things, one small step and the wooden rule.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, expect as browserExpect, type Page } from "@playwright/test";
import { spawnSync } from "bun";
import { coachWord, type WordInput } from "../../apps/web/components/today/coach-word";
import { ruleDay, type RuleItem } from "../../apps/web/components/today/rule";
import { threeThings } from "../../apps/web/components/today/three";
import { goodJournal } from "../../apps/web/components/habits/Habits";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { launchChrome } from "./launch-chrome";

const HOUR = 3600000;
const zone = "Asia/Jerusalem";
const day = "2026-12-27";
const cal = calendar(zone);
const at = (time: string) => cal.at(day, time);
const item = (id: string, from: string, to: string, more: Partial<RuleItem> = {}): RuleItem => ({
  id, title: id, start: at(from), end: at(to), kind: "block", status: "planned", ...more,
});
const rule = (items: RuleItem[], now = at("10:12"), more = {}) =>
  ruleDay({ cal, day, items, now, since: now, ...more });

describe("the wooden rule", () => {
  test("a block is as long as its time, and starts at its time", () => {
    const { parts: [part] } = rule([item("a", "11:00", "12:30"), item("b", "14:00", "15:00")]);
    const [a, b] = part.placed;
    expect(a.top).toBeCloseTo(((a.start - part.start) / HOUR) * part.scale);
    expect(b.top - a.top).toBeCloseTo(3 * part.scale);
    expect(a.height / b.height).toBeCloseTo(1.5, 1);
    // An hour before now, and nine hours in view, as in the drawing.
    expect(cal.time(part.start)).toBe("09:00");
    expect(cal.time(part.end)).toBe("18:00");
    expect(part.marks.filter((m) => m.hour)).toHaveLength(10);
    expect(part.marks).toHaveLength(37);
  });

  test("no card and no free place ever lies on another", () => {
    const list = [
      item("one", "10:15", "10:20"), item("two", "10:25", "10:30"), item("three", "10:35", "10:40"),
      item("long", "11:00", "13:00"), item("inside", "11:30", "12:00"), item("last", "12:45", "13:15"),
      item("same", "15:00", "15:30"), item("same2", "15:00", "15:30"), item("same3", "15:00", "15:05"),
      item("same4", "15:10", "15:20"),
    ];
    for (const more of [{}, { inParts: true }]) {
      const { parts } = rule(list, at("10:12"), more);
      // Each one has a card, or a name in the list behind "+1 more". Never both, never neither.
      expect(parts.flatMap((p) => [...p.placed, ...p.more.flatMap((m) => m.items)]).map((p) => p.id).sort()).toEqual(list.map((i) => i.id).sort());
      expect(parts.flatMap((p) => p.more.flatMap((m) => m.items)).map((p) => p.id)).toEqual(["same3", "same4"]);
      for (const part of parts) {
        const boxes = [
          ...part.placed.map((p) => ({ x: p.lane / p.lanes, w: 1 / p.lanes, y: p.top, h: p.height })),
          ...part.more.map((m) => ({ x: m.lane / m.lanes, w: 1 / m.lanes, y: m.top, h: m.height })),
          ...part.free.map((f) => ({ x: 0, w: 1, y: f.top, h: f.height })),
        ];
        for (const [i, a] of boxes.entries()) {
          expect(a.y + a.h).toBeLessThanOrEqual(part.height + 0.01);
          for (const b of boxes.slice(i + 1)) {
            const apart = a.x + a.w <= b.x + 0.001 || b.x + b.w <= a.x + 0.001 || a.y + a.h <= b.y + 0.001 || b.y + b.h <= a.y + 0.001;
            expect(apart).toBe(true);
          }
        }
        // A card that had to move down for its words still shows its real length on the wood.
        for (const p of [...part.placed, ...part.more.flatMap((m) => m.items)]) {
          expect(p.from).toBeCloseTo(((p.start - part.start) / HOUR) * part.scale);
          expect(p.long).toBeCloseTo(((p.end - p.start) / HOUR) * part.scale);
        }
      }
    }
  });

  test("at most two stand side by side, and where two names do not fit, they stand under each other", () => {
    const three = ["a", "b", "c"].map((id) => item(id, "14:00", "14:15"));
    for (const [fits, lanes] of [[true, 2], [false, 1]] as const) {
      const { parts: [part] } = rule(three, at("10:12"), { fits: () => fits });
      expect(part.placed.map((p) => [p.id, p.lanes])).toEqual([["a", lanes], ["b", lanes]]);
      expect(part.placed[1].top > part.placed[0].top).toBe(!fits);
      expect(part.more.map((m) => m.items.map((i) => i.id))).toEqual([["c"]]);
    }
    // Low cards when each name fits beside its time, so what comes later stays near its own time.
    const later = [...three, item("call", "16:00", "17:00")];
    const [low, high] = [true, false].map((line) => rule(later, at("10:12"), { fits: (_: string, __: number, l?: boolean) => !!l && line }).parts[0]);
    expect(low.placed.at(-1)!.top).toBeCloseTo(low.placed.at(-1)!.from);
    expect(high.placed.at(-1)!.top).toBeGreaterThan(low.placed.at(-1)!.top);
    // One long thing does not push a short one, that begins later, to its own end.
    const { parts: [long] } = rule([item("long", "11:00", "15:00"), item("in it", "12:00", "12:30")], at("10:12"), { fits: () => false });
    expect(long.placed[1].top - long.placed[1].from).toBeLessThan(8);
    expect(long.placed[0].long).toBeCloseTo(4 * long.scale);
    // What begins when the first two are over has a place of its own again.
    const { parts: [after] } = rule([...three, item("d", "14:15", "15:00")], at("10:12"), { fits: () => true });
    expect(after.placed.map((p) => p.id)).toEqual(["a", "b", "d"]);
  });

  test("a block that is over, done or skipped is not now", () => {
    const states = (now: string) => rule([
      item("before", "09:00", "10:00"), item("current", "10:00", "11:00"),
      item("done", "10:00", "11:00", { status: "done" }), item("skipped", "10:00", "11:00", { status: "skipped" }),
    ], at(now)).parts[0].placed.filter((p) => p.now).map((p) => p.id);
    expect(states("10:00")).toEqual(["current"]);
    expect(states("10:59")).toEqual(["current"]);
    expect(states("11:00")).toEqual([]);
  });

  test("what ended before the rule begins is kept, by name", () => {
    const { earlier, parts } = rule([item("early", "06:00", "07:00"), item("half", "08:30", "09:30")]);
    expect(earlier.map((e) => e.id)).toEqual(["early"]);
    expect(parts[0].placed[0]).toMatchObject({ id: "half", top: 0, cut: true });
  });

  test("free time is what is left, never the past", () => {
    const { parts: [part] } = rule([item("a", "11:00", "12:00"), item("b", "12:15", "14:00")]);
    expect(part.free.map((f) => cal.time(f.start) + "-" + cal.time(f.end))).toEqual(["10:12-11:00", "14:00-18:00"]);
  });

  test("the phone has morning, afternoon and evening, and says when one is free", () => {
    const { parts } = rule([item("a", "10:30", "11:00"), item("b", "19:00", "20:00")], at("10:12"), { inParts: true });
    expect(parts.map((p) => p.name)).toEqual(["Morning", "Afternoon", "Evening"]);
    expect(parts.map((p) => p.placed.map((x) => x.id))).toEqual([["a"], [], ["b"]]);
    expect(cal.time(parts[1].start) + "-" + cal.time(parts[1].end)).toBe("12:00-18:00");
    // What is free around the drawn hours is said too.
    expect([parts[0].freeBefore, parts[0].freeAfter]).toEqual([undefined, at("12:00") - 3600000 === parts[0].end ? at("12:00") : undefined]);
    expect(cal.time(parts[2].freeBefore!)).toBe("19:00");
    expect(parts[2].freeAfter).toBe(cal.startOfDay("2026-12-28"));
    // A part of the day that is over is not drawn again.
    expect(rule([], at("19:10"), { inParts: true }).parts.map((p) => p.name)).toEqual(["Evening"]);
    // Something that runs past noon stays whole, in the part where it starts.
    const over = rule([item("long", "11:30", "13:30")], at("10:12"), { inParts: true }).parts;
    expect(over.map((p) => p.placed.length)).toEqual([1, 0, 0]);
    expect(over[1].start).toBe(at("14:00"));
  });

  test("something after noon is not the morning, also when the morning ran a little over", () => {
    const names = (list: RuleItem[], now = "10:12") => rule(list, at(now), { inParts: true }).parts.map((p) => p.placed.map((x) => x.id));
    expect(names([item("task", "11:00", "12:15"), item("lunch", "12:30", "13:30")])).toEqual([["task"], ["lunch"], []]);
    expect(names([item("task", "11:00", "12:20"), item("lunch", "12:20", "13:30")])).toEqual([["task"], ["lunch"], []]);
    expect(names([item("task", "17:00", "18:10"), item("dinner", "18:30", "19:00")])).toEqual([[], ["task"], ["dinner"]]);
    // Only what really shares a moment stays together.
    expect(names([item("task", "11:00", "12:45"), item("lunch", "12:30", "13:30")])).toEqual([["task", "lunch"], [], []]);
    for (let minute = 0; minute < 1440; minute += 5) {
      const now = cal.startOfDay(day) + minute * 60000;
      const { parts } = ruleDay({ cal, day, items: [item("task", "11:00", "12:20"), item("lunch", "12:25", "13:30")], now, since: now - 1500000, inParts: true });
      // No minute is drawn twice, and now stands in one place.
      for (const [i, p] of parts.entries()) if (i) expect(p.start).toBeGreaterThanOrEqual(parts[i - 1].end);
      if (parts.some((p) => p.start <= now)) expect(parts.filter((p) => p.now !== undefined).length).toBeLessThanOrEqual(1);
      for (const p of parts) for (const m of p.marks) expect(Number(cal.time(m.at).slice(3)) % 15).toBe(0);
    }
  });

  for (const [place, date, hours] of [
    ["Europe/Paris", "2026-03-29", 23], ["Europe/Paris", "2026-10-25", 25],
    ["America/New_York", "2026-11-01", 25], ["America/Santiago", "2026-09-06", 23],
    ["Pacific/Honolulu", "2026-12-27", 24], ["Asia/Kolkata", "2026-12-27", 24],
  ] as const)
    test(`${place} on ${date} has ${hours} hours and its own day`, () => {
      const there = calendar(place);
      const start = there.startOfDay(date);
      const end = start + hours * HOUR;
      const all = { id: "all", title: "all", kind: "event" as const, start: start - HOUR, end: end + HOUR };
      const late = { id: "late", title: "late", kind: "event" as const, start: end - HOUR, end };
      const { parts: [part] } = ruleDay({ cal: there, day: date, items: [all, late], now: 0, since: 0 });
      expect([part.start, part.end]).toEqual([start, end]);
      expect(part.marks).toHaveLength(hours * 4 + 1);
      const labels = part.marks.flatMap((m) => (m.hour ? [there.time(m.at)] : []));
      expect(new Set(labels.map((l) => l.slice(3)))).toEqual(new Set(["00"]));
      const placed = part.placed.find((p) => p.id === "late")!;
      expect(placed.from).toBeCloseTo((hours - 1) * part.scale);
      expect(part.placed.every((p) => !p.now)).toBe(true);
    });

  test("it holds at every quarter hour of the day", () => {
    for (let minute = 0; minute < 1440; minute += 15) {
      const now = cal.startOfDay(day) + minute * 60000;
      for (const inParts of [false, true]) {
        const { parts, earlier } = ruleDay({ cal, day, items: [item("a", "07:10", "07:20"), item("b", "22:00", "23:30")], now, since: now, inParts });
        expect(parts.length).toBeGreaterThan(0);
        expect(parts.filter((p) => p.now !== undefined)).toHaveLength(1);
        expect(earlier.length + parts.flatMap((p) => p.placed).length).toBe(2);
      }
    }
  });
});

describe("the coach's word", () => {
  const base: WordInput = {
    now: at("10:12"), time: (ms) => cal.time(ms), small: false, mood: null, done: 0,
    next: { id: "1", title: "Send Maya the invoice", priority: "medium", status: "todo", picked: false },
    items: [],
  };
  const say = (more: Partial<WordInput> = {}) => coachWord({ ...base, ...more }).replace(/[\u2068\u2069]/g, "");
  const scenes: [string, Partial<WordInput>, RegExp][] = [
    ["a gap", { items: [item("Lunch", "12:30", "13:30")] }, /about two free hours before “Lunch”.*“Send Maya the invoice”, because/],
    ["something on now", { items: [item("Lunch", "10:00", "10:30")] }, /“Lunch” runs until 10:30/],
    ["its own time", { items: [item("x", "10:00", "10:30", { taskId: "1" })] }, /time you kept for “Send Maya the invoice”/],
    ["a good mood", { mood: 5 }, /feel very good/],
    ["a small day", { small: true, mood: 1 }, /One small step is enough today, because you feel very low/],
    ["a small day with an empty list", { small: true, mood: 2, next: undefined }, /because you feel low.*slow breath/],
    ["an idea", { idea: { title: "Send Maya the invoice", taskId: "1", start: at("14:05"), why: "It fits before lunch." } }, /could start at 14:05.*It fits before lunch\./],
    ["all done", { done: 3, next: undefined }, /finished your three things.*because/],
    ["one done", { done: 1, next: undefined }, /^You did it\. .*because/],
    ["two done", { done: 2, next: undefined }, /^You finished two things\. .*because/],
    ["many done", { done: 9, next: undefined }, /^You finished 9 things\. .*because/],
    ["the timer", { running: "Send Maya the invoice" }, /are on “Send Maya the invoice” now/],
    ["nothing", { next: undefined }, /What’s one small step\?/],
  ];
  for (const [name, more, expected] of scenes)
    test(name, () => {
      const word = say(more);
      expect(word).toMatch(expected);
      expect(word.split(/(?<=[.?!])\s+/).length).toBeLessThanOrEqual(2);
      expect(word).not.toMatch(/overdue|\blate\b|behind|fail|should have|must/i);
    });
  test("on a phone every sentence is at most two lines long", () => {
    const long = "A very long name of a thing that nobody can read at one glance";
    for (const title of ["Tea", "Send Maya the invoice", long])
      for (const [name, more] of scenes) {
        const next = more.next === undefined && "next" in more ? undefined : { ...base.next!, ...more.next, title };
        for (const extra of [{}, { status: "in_progress" }, { timed: true, dueAt: at("14:00") }, { priority: "high" }]) {
          const word = say({
            ...more, short: true, next: next && { ...next, ...extra }, ...(more.running && { running: title }),
            time: () => "12:45 PM", items: (more.items ?? []).map((i) => ({ ...i, title })),
          });
          expect([name, word, word.length <= 62]).toEqual([name, word, true]);
          expect(word.split(/(?<=[.?!])\s+/).length).toBeLessThanOrEqual(2);
        }
      }
  });
  test("what already runs is named, and nothing is started beside it", () => {
    const other = { items: [item("Lunch", "10:00", "10:30")] };
    for (const short of [false, true]) {
      const cases: [Partial<WordInput>, string][] = [
        [{ running: "Water the plants" }, "Water the plants"], [{ running: "Water the plants", ...other }, "Water the plants"],
        [{ running: "Water the plants", small: true, mood: 1 }, "Water the plants"], [other, "Lunch"],
        [{ ...other, idea: { title: "Tape", start: at("14:00"), why: null }, next: undefined }, "Lunch"],
        [{ next: { ...base.next!, status: "in_progress" } }, "Send Maya the invoice"],
        [{ next: { ...base.next!, status: "in_progress" }, small: true, mood: 1 }, "Send Maya the invoice"],
      ];
      for (const [more, name] of cases) {
        const word = say({ ...more, short });
        expect(word).toContain(name);
        expect(word).not.toMatch(/\bstart\b|\bbegin\b/i);
      }
    }
  });
  test("each reason comes from what is known, and a long title is cut at a whole sign", () => {
    const why = (next: object) => say({ next: { ...base.next!, ...next } });
    expect(why({ status: "in_progress" })).toContain("because you already began it");
    expect(why({ dueAt: at("14:00"), timed: true })).toContain("because it is due by 14:00");
    // A time that has passed is no reason.
    expect(why({ dueAt: at("10:00"), timed: true })).toContain("because it is first on your list");
    expect(why({ picked: true })).toContain("because you picked it for today");
    expect(why({ priority: "high" })).toContain("because it matters most on your list");
    expect(why({ minutes: 10 })).toContain("because it is short");
    expect(why({})).toContain("because it is first on your list");
    expect(why({ title: "🙂".repeat(100) })).toContain("🙂".repeat(59) + "…");
  });
});

describe("the one door of the habits answer", () => {
  const entry = { count: 1, done: true, seen: "s" };
  const item = { id: "h", version: 1, name: "Walk", cadence: "daily", amount: 2, unit: "glasses", part: "morning", days: 3, after: "Tea", history: { "2026-12-27": entry } };
  const removed = { id: "r", name: "Read", version: 1, remaining: 1000 };
  const good = { day: "2026-12-27", items: [item], removed: [removed], blocks: [{ id: "b", title: "Lunch" }], keep: "h", seen: "s", mood: 3 };
  const gone = Symbol("missing");
  const put = (at: string[], value: unknown) => {
    const copy = structuredClone(good);
    // biome-ignore lint/suspicious/noExplicitAny: any place in the answer
    let to: any = copy;
    for (const key of at.slice(0, -1)) to = to[key];
    if (value === gone) delete to[at.at(-1)!]; else to[at.at(-1)!] = value;
    return copy;
  };
  const one = ["items", "0"], tick = [...one, "history", "2026-12-27"], away = ["removed", "0"], plan = ["blocks", "0"];
  // Where it is, whether it must be there, whether null is a value, and the kind of a good one.
  const table: [string[], "must" | "may", "null" | "", string, unknown[]][] = [
    [["day"], "must", "", "string", ["Sunday", "2026-13-01", "2026-12-27T10:00", ""]], [["items"], "must", "", "list", []],
    [["removed"], "must", "", "list", []], [["blocks"], "must", "", "list", []],
    [["mood"], "may", "null", "number", [0, 6, 2.5]], [["keep"], "may", "null", "string", []], [["seen"], "may", "null", "string", []],
    [[...one, "id"], "must", "", "string", [""]], [[...one, "name"], "must", "", "string", []], [[...one, "version"], "must", "", "number", [Number.NaN]],
    [[...one, "cadence"], "must", "", "string", ["monthly", "Daily", "x"]], [[...one, "history"], "must", "", "object", []],
    [[...one, "amount"], "may", "null", "number", [0, -1, 1.5]], [[...one, "unit"], "may", "null", "string", []],
    [[...one, "part"], "may", "null", "string", ["bad", "toString", ""]], [[...one, "days"], "may", "null", "number", [0, 8, 2.5]],
    [[...one, "after"], "may", "null", "string", []],
    [tick, "may", "", "object", []], [[...tick, "count"], "must", "", "number", [-1, 1.5]], [[...tick, "done"], "must", "", "boolean", []], [[...tick, "seen"], "may", "null", "string", []],
    [[...away, "id"], "must", "", "string", [""]], [[...away, "name"], "must", "", "string", []], [[...away, "version"], "must", "", "number", []], [[...away, "remaining"], "must", "", "number", [Number.POSITIVE_INFINITY]],
    [[...plan, "id"], "must", "", "string", [""]], [[...plan, "title"], "must", "", "string", []],
  ];
  for (const [at, must, empty, kind, wrong] of table)
    test(at.join("."), () => {
      expect(goodJournal(good)).toBe(true);
      expect([gone, goodJournal(put(at, gone))]).toEqual([gone, must === "may"]);
      expect(["null", goodJournal(put(at, null))]).toEqual(["null", empty === "null"]);
      const others: [string, unknown][] = [["number", 7], ["string", "2026-12-27"], ["object", { a: 1 }], ["list", [1]], ["boolean", true]];
      for (const [other, value] of others) if (other !== kind) expect([other, goodJournal(put(at, value))]).toEqual([other, false]);
      for (const value of wrong) expect([value, goodJournal(put(at, value))]).toEqual([value, false]);
    });
  test("anything that is no answer is refused, and a row that is no row", () => {
    for (const answer of [null, undefined, 7, "x", true, [], [good], {}]) expect(goodJournal(answer)).toBe(false);
    for (const list of ["items", "removed", "blocks"]) for (const row of [null, 7, "x", [], {}]) expect([list, row, goodJournal(put([list], [row]))]).toEqual([list, row, false]);
  });
  test("a lean, older answer is good, and what nobody reads is not looked at", () => {
    const lean = { id: "h", version: 1, name: "Read", cadence: "weekly", history: {} };
    expect(goodJournal({ day: "2026-12-27", items: [lean], removed: [], blocks: [] })).toBe(true);
    expect(goodJournal({ day: "2026-12-27", items: [], removed: [], blocks: [] })).toBe(true);
    expect(goodJournal({ ...good, later: {}, items: [{ ...item, streak: [], unit: "my word", history: { ...item.history, total: 7 } }], removed: [{ ...removed, why: 7 }], blocks: [{ id: "b", title: "", status: {} }] })).toBe(true);
    for (const mood of [1, 2, 3, 4, 5]) expect(goodJournal({ ...good, mood })).toBe(true);
    for (const part of ["morning", "afternoon", "evening", "any"]) expect(goodJournal(put([...one, "part"], part))).toBe(true);
  });
});

describe("three things", () => {
  const t = (id: string) => ({ _id: id });
  const ids = (list: { _id: string }[]) => list.map((x) => x._id).join("");
  test("the plan's three come first, in its order, finished ones in their place", () => {
    expect(ids(threeThings({ open: [t("d"), t("c"), t("b")], done: [t("a")], top: ["a", "b", "c"], kept: [] }))).toBe("abc");
    expect(ids(threeThings({ open: [t("d"), t("c")], done: [], top: ["gone", "c"], kept: [] }))).toBe("cd");
  });
  test("finishing one moves nothing, and something new does not push in", () => {
    const kept = ["a", "b", "c"];
    expect(ids(threeThings({ open: [t("new"), t("b"), t("c")], done: [t("a")], top: [], kept }))).toBe("abc");
    expect(ids(threeThings({ open: [t("d"), t("a")], done: [], top: [], kept }))).toBe("ad");
  });
  test("what is being worked on is always one of them", () => {
    const open = ["a", "b", "c", "d"].map(t);
    expect(ids(threeThings({ open, done: [], top: ["a", "b", "c"], kept: ["a", "b", "c"], current: "d" }))).toBe("dab");
    expect(ids(threeThings({ open, done: [], top: [], kept: [], current: "b" }))).toBe("bac");
  });
});

// ---- The real screen, in a real browser, on a stand-in server ------------------------------------
const web = join(import.meta.dir, "../../apps/web");
const flow = join(web, "components/flow");
const read = (path: string) => readFileSync(path, "utf8");
const fixture = `
  /** @jsxRuntime classic */
  /** @jsx React.createElement */
  import React from "${web}/node_modules/react";
  import { createRoot } from "${web}/node_modules/react-dom/client";
  import { LocaleProvider } from "${web}/components/providers/LocaleProvider";
  import { ThemeProvider } from "${web}/components/providers/ThemeProvider";
  import { uuid } from "${web}/lib/insforge/flow/contract";
  import { calendar } from "${web}/lib/insforge/flow/dates";
  import { practice } from "${web}/lib/insforge/flow/practice";
  import { Workspace } from "${flow}/App";
  import { memoryStore } from "${web}/lib/projects/store";
  import { createTempoBackend } from "${web}/../../packages/utils/src/tempo-backend";
  window.start = async ({ undoUntil = null, theme = "light", mock = false, mood = 3, empty = false, planZone, path = "/today", message, late, about, hold = false, more = [], reach, only, habits, stepReply, refusal, matrix, bankDay, loseTick, picks, zone = "Asia/Jerusalem" }) => {
    const { client: c, account, signOut } = practice();
    const uid = account.user.id, cal = calendar(zone), day = cal.date(), at = (t) => cal.at(day, t);
    account.profile = await c.updateProfile(uid, { onboardedAt: 1, name: "Dana" });
    await c.create(uid, "user_preferences", { timeZone: zone, theme });
    const list = c.list; const fresh = new Set();
    c.list = async (o, k) => (await list(o, k)).map((r) => k === "tasks" && !fresh.has(r.title) ? { ...r, createdAt: 1 } : r);
    const ids = [], blocks = [], log = window.log = []; let waiting = [];
    window.state = { mood, hold, message, cards: [] };
    window.release = () => { window.state.hold = false; waiting.splice(0).forEach((go) => go()); };
    const task = async (title, more = {}) => { const id = uuid(); await c.create(uid, "tasks", { id, title, status: "todo", priority: "medium", dueAt: at("00:00"), ...more }); ids.push(id); return id; };
    window.addFresh = async (title) => { fresh.add(title); await task(title); };
    window.moveBank = async (doOn) => {
      const row = (await c.list(uid, "tasks")).find(t => t.title === "Bank");
      await c.update(uid, "tasks", row._id, { doOn });
    };
    window.taskRows = () => c.list(uid, "tasks");
    if (path.startsWith("/projects/")) {
      const id = uuid();
      await c.create(uid, "notes", { id, title: "Kitchen", pageType: "project", body: "" });
      await task("Choose paint", { projectId: id, projectName: "Kitchen" });
      path = "/projects/" + id;
    }
    for (const row of matrix ?? []) await task(row.title, row);
    if (picks) {
      await c.create(uid, "day_plans", { id: uuid(), localDate: day, timezone: zone, status: "draft",
        energy: "medium", intention: "Before lunch", topTaskIds: picks.map(i => ids[i]) });
      window.readPlan = async () => (await c.list(uid, "day_plans"))[0];
    }
    if (!empty) {
      for (const t of only ?? ["Invoice", "Talk", "Plants", "Tape", "Photos"]) await task(t, t === "Invoice" ? { priority: "high", timeEstimate: 20, ...(about && { energy: "low", projectName: "Studio" }) } : {});
      await task("Bank", { doOn: bankDay, dueAt: cal.at("2026-12-24") }); ids.pop();
      if (about) await c.create(uid, "day_plans", { id: uuid(), localDate: day, timezone: zone, status: "committed", intention: "Finish before lunch", energy: "medium" });
      const block = async (title, s, m, kind, taskId, days = 0) => { const id = uuid(), start = at(s) + days * 86400000; await c.writeTimeBlock(uid, { action: "create", id, localDate: day, title, startMinute: Number(s.slice(0,2))*60+Number(s.slice(3)), durationMinutes: m, startsAtMs: start, endsAtMs: start+m*60000, kind, ...(taskId && { taskId }) });
        blocks.push({ id, taskId: taskId ?? null, firstStep: taskId ? "Open the old one." : null, status: "planned" }); };
      await block("Invoice", "10:30", 30, "task", ids[0]); await block("Lunch", "12:30", 60, "break"); await block("Early", "07:00", 30, "focus");
      if (late) await block(late, "15:30", 5, "focus");
      for (const [title, s, m, days] of more) await block(title, s, m, "focus", undefined, days);
      await c.create(uid, "calendar_events", { id: uuid(), title: "Call", startsAtMs: at("14:00"), endsAtMs: at("15:00") });
      await c.create(uid, "habits", { id: uuid(), name: "Walk", cadence: "daily" });
      window.state.cards = [{ id: "c1", kind: "block", title: "Tape", confidence: .75, why: "There is room.", from: { area: "coach", id: "today:" + day }, status: "pending", createdAt: 1, undoUntil: null,
        payload: { title: "Tape", localDate: day, startMinute: 960, durationMinutes: 15, startsAtMs: at("16:00"), endsAtMs: at("16:15") } }];
    }
    if (loseTick) {
      await c.create(uid, "notes", { id: uuid(), title: day, body: "Hello", pageType: "daily", date: day });
      // As in the live snapshot, only the planning read carries do_on.
      const bank = (await list(uid, "tasks")).find(t => t.title === "Bank");
      memoryStore.task(bank._id, { userId: uid, doOn: bankDay });
      const plain = c.list;
      c.list = async (o, k) => (await plain(o, k)).map(r => k === "tasks" ? { ...r, doOn: undefined } : r);
      // Let the real backend attach the private reconciliation id on transport loss.
      const email = "fixture@example.invalid";
      const gate = { user_id: uid, email, approval_status: "approved", is_active: true,
        deleted_at: null, role: "user", user_type: "paid" };
      const profile = { user_id: uid, name: "Dana", full_name: null, onboarded_at: 1 };
      const backend = createTempoBackend({
        auth: { getCurrentUser: async () => ({ data: { user: { id: uid, email, emailVerified: true } }, error: null }) },
        database: { from: table => ({
          select: () => ({ eq: async () => ({ data: [table === "account_gate" ? gate : profile], error: null }) }),
          update: () => { throw new Error("Lost response"); },
        }) },
      });
      const update = c.update;
      c.update = (...args) => args[1] === "tasks" ? backend.update(...args) : update(...args);
    }
    window.fetch = async (url, init) => {
      const u = String(url), b = JSON.parse(init.body), J = (x) => Response.json(x); log.push(u.split("/").pop() + ":" + b.op);
      if (u.endsWith("/today")) {
        const small = window.state.mood <= 2;
        if (b.op === "open_day") {
          if (window.state.hold) await new Promise((go) => waiting.push(go));
          const tasks = await c.list(uid, "tasks");
          return J({ plan: { date: b.date, timezone: planZone ?? zone, doneKeys: window.state.done ?? [], mood: window.state.mood, mode: window.state.mood && window.state.mood <= 2 ? "small" : "normal", undoUntil },
            blocks: planZone ? [] : blocks, tasks: ids.flatMap((id) => tasks.filter((t) => t._id === id && t.status === "todo")).map((t) => ({ id: t._id, title: t.title })), load: { minutes: 90, limit: small ? 15 : 240 } });
        }
        if (b.op === "start_fresh" && undoUntil != null) {
          window.restoreRequest = b;
          undoUntil = null;
          return J({ moved: 1, skipped: 2 });
        }
        if (b.op === "range") return J({ blocks, events: [] });
        if (refusal && b.op === "proposals.accept") {
          const [original] = window.state.cards;
          // A second idea proves the refreshed list has reached the screen.
          const next = { ...original, id: "c2", title: "Fresh idea", payload: { ...original.payload, title: "Fresh idea" } };
          window.state.cards = window.state.omitRefused ? [next] : [original, next];
          return J({ proposal: { ...original, status: "rejected", why: refusal } });
        }
        if (b.op === "proposals.list") return J({ proposals: window.state.cards });
        if (b.op === "set_mood") { window.state.mood = b.mood; if (window.state.holdAfterMood) window.state.hold = true; return J({}); }
        if (b.op === "set_step") { window.state.done = b.done ? [b.key] : []; return J({ doneKeys: window.state.done }); }
        if (b.op === "move") {
          window.moves = (window.moves ?? 0) + 1;
          if (window.state.refuse) return Response.json({ error: window.state.refuse }, { status: 400 });
          if (window.state.stale) return Response.json({ error: "stale" }, { status: 409 });
          const row = (await list(uid, "time_blocks")).find((r) => r._id === b.id); window.moved = { minutes: (b.startsAtMs - row.startsAtMs) / 60000, length: (b.endsAtMs - b.startsAtMs) / 60000 };
          await c.writeTimeBlock(uid, { action: "edit", id: b.id, version: b.version, title: row.title, kind: row.kind, startMinute: 0, durationMinutes: row.durationMinutes, startsAtMs: b.startsAtMs, endsAtMs: b.endsAtMs }); return J({});
        }
      }
      if (u.endsWith("/coach")) return J({ firstStep: stepReply ?? "Find the envelope.", minutes: 1 });
      if (u.endsWith("/habits")) return J(habits ?? { day, items: empty ? [] : [{ id: "h", version: 1, name: "Walk", cadence: "daily", amount: null, unit: null, part: null, days: null, after: null, history: {} }], removed: [], keep: null, seen: null, mood: null, blocks: [] });
      if (u.endsWith("/reach")) return J(b.op === "inbox" ? { items: reach ? (window.state.reach ?? reach).map((r, i) => r && ({ id: "r" + i, state: "sent", dueAt: r.sentAt, targetId: null, ...r })) : window.state.message ? [{ id: "r", kind: "morning", body: "Good morning.", dueAt: Date.now(), sentAt: Date.now(), state: "sent", targetId: null }] : [] } : { settings: { timezone: zone, pausedUntil: null }, here: false });
      return J({});
    };
    // What is saved, on the person's clock.
    window.row = async (title) => { const r = (await list(uid, "time_blocks")).find((x) => x.title === title); return cal.time(r.startsAtMs) + "-" + cal.time(r.endsAtMs); };
    window.instant = async (title) => (await list(uid, "time_blocks")).find((x) => x.title === title).startsAtMs;
    window.seen = [];
    new MutationObserver(() => { for (const c of ["today-day", "today-three", "small-day", "day-shape"]) if (document.querySelector("." + c) && window.seen.at(-1) !== c && !window.seen.includes(c)) window.seen.push(c); }).observe(document.body, { childList: true, subtree: true });
    const root = createRoot(document.body);
    window.go = (path) => root.render(<LocaleProvider><ThemeProvider><Workspace session={{ status: "approved", client: c, account }} mock={mock} path={path} exit={signOut} invalidate={signOut} /></ThemeProvider></LocaleProvider>);
    window.go(path);
  };
`;

let browser: Browser;
let js = "";
let css = "";
beforeAll(async () => {
  const folder = mkdtempSync(join(tmpdir(), "wave-today-look-"));
  try {
    writeFileSync(join(folder, "fixture.tsx"), fixture);
    const made = spawnSync([
      process.execPath, "build", join(folder, "fixture.tsx"), "--target", "browser", "--minify", "--loader", ".css:text",
      "--define", 'process.env={"NODE_ENV":"production"}', "--tsconfig-override", join(web, "tsconfig.json"),
    ], { cwd: web });
    if (!made.success) throw new Error(made.stderr.toString());
    js = made.stdout.toString();
  } finally {
    rmSync(folder, { recursive: true });
  }
  const load = createRequire(join(web, "package.json"));
  const from = join(web, "app/globals.css");
  const inline = (file: string): string => read(file).replace(/@import "(.*?)";/g, (_, p) => inline(join(file, "..", p)));
  const made = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(read(from), { from });
  css = [made.css, read(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")), inline(join(flow, "flow.css")), inline(join(flow, "areas/projects.css"))].join("\n");
  browser = await launchChrome({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome", Bun.which("chromium") ?? ""].find(existsSync),
    args: ["--no-sandbox"],
  });
}, 90000);
afterAll(async () => {
  await browser?.close();
});

// biome-ignore lint/suspicious/noExplicitAny: the fixture's own names on window
type Win = any;
const seen = browserExpect.configure({ timeout: 15000 });
async function show(options: Record<string, unknown> = {}, width = 1366, reducedMotion: "reduce" | "no-preference" = "no-preference") {
  const page = await browser.newPage({
    viewport: { width, height: Number(options.height ?? (width <= 390 ? 844 : 768)) }, timezoneId: String(options.zone ?? "Asia/Jerusalem"), locale: String(options.locale ?? "en-GB"), hasTouch: width <= 390, reducedMotion,
  });
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // The clock is the test's own, so it holds at any hour.
  await page.clock.install({ time: new Date(String(options.now ?? "2026-12-27T10:12:00+02:00")) });
  if (options.twice) await (await page.context().newCDPSession(page)).send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body style='margin:0'></body></html>" }));
  const own = options.letters === "own";
  if (own) await page.route("**/fonts/**", (route) => route.fulfill({ contentType: "font/woff2", body: readFileSync(join(web, new URL(route.request().url()).pathname)) }));
  await page.goto("http://127.0.0.1/");
  await page.addStyleTag({ content: css });
  // Any letters: a phone shows others until the app's own are there. Without this the machine decides.
  if (own) {
    await page.addStyleTag({ content: `@font-face{font-family:Newsreader;src:url(/fonts/newsreader/Newsreader-latin.woff2);font-weight:400 700}html{--font-newsreader:Newsreader}` });
    expect(await page.evaluate(async () => (await Promise.all(["600 16px 'Source Sans 3'", "400 16px 'Source Sans 3'", "500 16px Newsreader"].map((f) => document.fonts.load(f)))).map((f) => f.length > 0 && f.every((x) => x.status === "loaded")))).toEqual([true, true, true]);
  } else if (options.letters) await page.addStyleTag({ content: `.tf { --tp-font-serif: ${options.letters} !important; --tp-font-sans: ${options.letters} !important; }` });
  await fixtureScript(page, js);
  await page.waitForFunction(() => (window as Win).start);
  await page.evaluate((o) => (window as Win).start(o), options);
  await page.locator(".content > fieldset").waitFor({ state: "attached" });
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
  const ready = () => page.locator(".content > fieldset[aria-busy=false]").waitFor({ state: "attached" });
  const feel = async (name: string) => {
    await button(/^(Feeling .*|How are you feeling\?)$/).click();
    await button(name).click();
  };
  return { page, button, ready, feel, close: async () => {
    expect(errors).toEqual([]);
    await page.close();
  } };
}

describe("Today on the screen", () => {
  test("Undo start fresh returns the exact deadline received on open and reports skipped tasks", async () => {
    const undoUntil = Date.parse("2026-12-27T10:16:37.123+02:00");
    const { page, button, close } = await show({ undoUntil });
    await button("Undo start fresh").click();
    await page.getByText("Couldn’t restore 2 tasks because they changed.", { exact: true }).waitFor();
    expect(await page.evaluate(() => (window as Win).restoreRequest)).toEqual({
      op: "start_fresh", date: "2026-12-27", undo: undoUntil,
    });
    await close();
  }, 30000);

  test("at 1366 by 768 the three things and the day are both in view, with one filled button", async () => {
    const { page, button, close } = await show();
    await seen(page.locator(".today-three > .today-list > li")).toHaveCount(3);
    const inView = async (selector: string) => {
      const boxes = await page.locator(selector).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()));
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) expect(b.top >= 0 && b.bottom <= 768 && b.left >= 0 && b.right <= 1366).toBe(true);
    };
    await inView(".today-three > .today-list > li");
    await inView(".rule, .rule-item:visible".replace(":visible", ":not([hidden] *, [data-state=closed] *)"));
    expect((await page.locator(".today-day").boundingBox())!.x).toBeGreaterThan((await page.locator(".today-main").boundingBox())!.x + 400);
    await seen(page.locator(".content button.primary:visible").filter({ hasText: "Start" })).toHaveCount(1);
    // "Accept" of an idea has the quiet look here.
    const fill = (name: string) => button(name).first().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await fill("Accept")).not.toBe(await fill("Start"));
    // Only the first is open, and the rest is named.
    await seen(page.locator(".day-start")).toHaveCount(1);
    await seen(page.locator(".day-start")).toContainText("One small step: Open the old one.");
    await button("2 more").click();
    await seen(page.locator("[data-task]").getByText("Photos", { exact: true })).toBeVisible();
    await close();
  }, 60000);

  test("the intention and the energy stand behind the feeling, also in practice", async () => {
    for (const mock of [false, true]) {
      const { page, button, close } = await show({ mock, about: true });
      await page.locator(".today-three li").first().waitFor();
      await seen(page.getByText(/Finish before lunch|Energy|Studio/)).toHaveCount(0);
      await button(mock ? "About today" : "Feeling okay").click();
      for (const words of ["Intention: Finish before lunch", "Energy today: medium", "Invoice: energy low, Studio"])
        await seen(page.locator(".day-about").getByText(words, { exact: true })).toBeVisible();
      await close();
    }
  }, 60000);

  for (const width of [1366, 390])
    for (const theme of ["light", "dark"])
      test(`contrast, controls, cards and width at ${width} in ${theme}`, async () => {
        const scenes = [{ message: true }, { mood: 1, message: true }, { empty: true }, { mock: true }];
        await Promise.all(scenes.map(async (options) => {
          const { page, close } = await show({ ...options, theme }, width);
          await page.locator(".coach-says").waitFor();
          if ("message" in options) await page.getByText(options.mood ? "The coach left you a message" : "Good morning.").first().waitFor();
          const found = await page.evaluate(() => {
            const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
            const rgba = (color: string) => {
              canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1);
              return [...canvas.getImageData(0, 0, 1, 1).data];
            };
            const light = ([r, g, b]: number[]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
              .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
            const root = document.querySelector(".content")!;
            const paper = getComputedStyle(document.querySelector(".tf")!).getPropertyValue("--tp-paper");
            const low: string[] = [];
            const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) {
              const el = walk.currentNode.parentElement!;
              if (!walk.currentNode.textContent!.trim() || !el.checkVisibility() || el.closest(".sr-only")) continue;
              let behind = rgba(paper);
              for (let p: Element | null = el; p && p !== root; p = p.parentElement) {
                const c = rgba(getComputedStyle(p).backgroundColor);
                if (c[3] > 250) { behind = c; break; }
              }
              const [a, b] = [light(rgba(getComputedStyle(el).color)), light(behind)].sort((x, y) => y - x);
              if ((a + 0.05) / (b + 0.05) < 4.5) low.push(walk.currentNode.textContent!.trim());
            }
            const own = [...root.querySelectorAll("button,input,select,textarea,summary,progress")].filter((el) => !el.getAttribute("data-slot") && el.getAttribute("aria-hidden") !== "true").map((el) => el.outerHTML.slice(0, 120));
            const cards = root.querySelectorAll("[data-slot=card] [data-slot=card], .reach-card [data-slot=card], .day-start .day-start").length;
            const short = [...root.querySelectorAll("button")].filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 24 && getComputedStyle(el, "::after").content === "none").map((el) => el.outerHTML.slice(0, 90));
            return { low, own, cards, short, sideways: document.documentElement.scrollWidth - innerWidth };
          });
          expect(found).toEqual({ low: [], own: [], cards: 0, short: [], sideways: 0 });
          await close();
        }));
      }, 90000);

  test("a small day never shows the full page first, on Today and on Plan", async () => {
    for (const path of ["/today", "/plan"]) {
      const { page, close } = await show({ mood: 1, hold: true, path });
      await page.locator(".day-shape").first().waitFor({ state: "attached" });
      await page.evaluate(() => (window as Win).release());
      await page.locator(".small-day").waitFor();
      expect(await page.evaluate(() => (window as Win).seen)).toEqual(["day-shape", "small-day"]);
      await close();
    }
  }, 60000);

  test("a small day is one thing and one step, says what came in, and one press brings the full day", async () => {
    const { page, button, feel, ready, close } = await show({ mood: 1, message: true }, 390);
    await seen(page.locator(".small-steps li:visible")).toHaveCount(1);
    await seen(page.locator(".day-start")).toContainText("Open the old one.");
    await button("Pick another small thing").click();
    await seen(page.locator(".small-steps li:visible")).toHaveCount(3);
    await button("The coach left you a message").click();
    await seen(page.getByText("Good morning.")).toBeVisible();
    // Something accepted a moment ago, on another screen.
    await page.evaluate(async () => { await (window as Win).addFresh("Buy bread"); (window as Win).go("/tasks"); });
    await page.locator("[data-screen=tasks] fieldset").waitFor();
    await page.evaluate(() => (window as Win).go("/today"));
    await button("1 more thing is waiting").click();
    await seen(page.locator("[data-task]").getByText("Buy bread", { exact: true })).toBeVisible();
    await button("Show the full day").click();
    await seen(page.locator(".today-day")).toBeVisible();
    // Nobody said that the feeling changed.
    expect(await page.evaluate(() => (window as Win).log.filter((x: string) => x === "today:set_mood"))).toEqual([]);
    await seen(button("Feeling very low")).toBeVisible();
    await button("Back to the small day").click();
    await seen(page.locator(".small-day")).toBeVisible();
    // A low feeling chosen again asks for the small day again.
    await button("Show the full day").click();
    await feel("Low");
    await seen(page.locator(".small-day")).toBeVisible();
    await page.locator(".small-steps").getByRole("checkbox", { name: "Invoice" }).click();
    await ready();
    await seen(page.locator(".small-steps li").first()).toContainText("Done for today");
    await close();
  }, 60000);

  test("a saved first step shows on a small day when the plan has another clock", async () => {
    for (const mood of [1, 3]) {
      const { page, close } = await show({ mood, planZone: "Pacific/Kiritimati" });
      await seen(page.locator(".day-start")).toContainText("Open the old one.");
      await close();
    }
  }, 60000);

  for (const how of ["the button is off", "the answer comes late"])
    test(`a low mood never closes an open edit form: ${how}`, async () => {
      const { page, button, feel, ready, close } = await show();
      const card = page.locator("[data-component=ProposalCard]");
      await card.waitFor();
      if (how === "the answer comes late") {
        await page.evaluate(() => { (window as Win).state.holdAfterMood = true; });
        await feel("Very low");
        await ready();
      }
      await card.getByRole("button", { name: "Edit" }).click();
      await card.getByLabel("Title").fill("My own words");
      if (how === "the answer comes late") await page.evaluate(() => (window as Win).release());
      else {
        await button("Feeling okay").click();
        await seen(button("Very low")).toBeDisabled();
        await seen(button("Low")).toBeDisabled();
        await seen(button("Good")).toBeEnabled();
        await seen(button("Okay")).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Escape");
      }
      await seen(button("Back to the small day")).toHaveCount(0);
      if (how === "the answer comes late")
        await seen(page.getByText("Your small day begins when you save or cancel your edits.")).toBeVisible();
      await seen(card.getByLabel("Title")).toHaveValue("My own words");
      await card.getByRole("button", { name: "Cancel" }).click();
      if (how === "the answer comes late") await seen(page.locator(".small-day")).toBeVisible();
      await close();
    }, 60000);

  test("a finished thing gets one stroke, once, and nothing changes place", async () => {
    const { page, ready, close } = await show();
    const names = () => page.locator(".today-three > .today-list").first().locator("bdi:not(.day-start bdi)").allTextContents();
    await page.locator(".today-three li").first().waitFor();
    const before = await names();
    await page.getByRole("checkbox", { name: "Invoice", exact: true }).click();
    await ready();
    const row = page.locator("[data-task]").filter({ has: page.getByRole("checkbox", { name: "Invoice", exact: true }) });
    await seen(row.locator(".struck path")).toHaveCount(1);
    await seen(row).toContainText("done at 10:12");
    expect(await names()).toEqual(before);
    const moving = () => page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName).filter((n) => n === "today-ink").length);
    expect(await row.locator(".struck path").evaluate((el) => getComputedStyle(el).animationIterationCount)).toBe("1");
    await seen.poll(moving).toBe(0);
    // The next one is open now, and it has the step.
    await seen(page.locator("[data-task]").filter({ has: page.locator(".day-start") }).getByRole("checkbox")).toHaveAccessibleName(before[1]);
    await page.evaluate(() => (window as Win).go("/tasks"));
    await page.locator("[data-screen=tasks] fieldset").waitFor();
    await page.evaluate(() => (window as Win).go("/today"));
    await page.locator(".today-three li").first().waitFor();
    await seen(page.locator(".ink-drawn")).toHaveCount(0);
    await close();
    const still = await show({}, 1366, "reduce");
    await still.page.getByRole("checkbox", { name: "Invoice", exact: true }).click();
    await seen(still.page.locator(".struck path").first()).toHaveCSS("animation-name", "none");
    await still.close();
  }, 60000);

  for (const width of [1366, 390])
    test(`a block moves by drag, by keyboard and by button at ${width}`, async () => {
      const { page, button, ready, close } = await show({}, width);
      const row = page.locator(".rule-item").filter({ has: page.getByText("Lunch", { exact: true }) });
      const handle = button("Move Lunch");
      await handle.waitFor();
      await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const hour = await handle.evaluate((el) => { const r = el.closest<HTMLElement>("[data-rule]")!; return (r.offsetHeight / Number(r.dataset.long)) * Number(r.dataset.hour); });
      const box = (await handle.boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + hour / 2, { steps: 5 });
      await seen(row).toContainText("13:00 – 14:00");
      expect((await handle.boundingBox())!.y - box.y).toBeCloseTo(hour / 2, 0);
      // Escape lets go without a move.
      await handle.press("Escape");
      await page.mouse.up();
      await seen(row).toContainText("12:30 – 13:30");
      expect(await page.evaluate(() => (window as Win).moved)).toBeUndefined();
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + hour / 2, { steps: 5 });
      await page.mouse.up();
      await page.getByText("Time moved.", { exact: true }).waitFor();
      expect(await page.evaluate(() => (window as Win).moved)).toEqual({ minutes: 30, length: 60 });
      await seen(row).toContainText("13:00 – 14:00");
      await ready();
      await handle.press("Enter");
      const field = page.getByLabel("New start");
      await seen(field).toHaveValue("13:00");
      await field.fill("16:15");
      await field.press("Enter");
      await seen(row).toContainText("16:15 – 17:15");
      await ready();
      await seen(handle).toBeFocused();
      if (width === 390) await handle.tap();
      else await handle.click();
      await seen(field).toHaveValue("16:15");
      await page.keyboard.press("Escape");
      await seen(field).toHaveCount(0);
      await seen(handle).toBeFocused();
      await page.evaluate(() => { (window as Win).state.stale = true; });
      await handle.press("Enter");
      await field.fill("17:00");
      await button("Move time").click();
      await seen(page.getByText("The time changed in another tab. Reload to see the new time.")).toBeVisible();
      await seen(row).toContainText("16:15 – 17:15");
      await close();
    }, 60000);

  /** Takes the handle of a block, and gives its middle and the length of an hour. */
  async function hold(page: Page, title: string) {
    const handle = page.getByRole("button", { name: "Move " + title, exact: true });
    await handle.waitFor();
    await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const hour = await handle.evaluate((el) => { const r = el.closest<HTMLElement>("[data-rule]")!; return (r.offsetHeight / Number(r.dataset.long)) * Number(r.dataset.hour); });
    const box = (await handle.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    return { x, y, hour, handle };
  }
  const card = (page: Page, title: string) => page.locator(".rule .rule-item").filter({ has: page.getByText(title, { exact: true }) });
  /** What the rule says and where the card stands, beside what is saved. */
  async function honest(page: Page, title: string, time: string) {
    await seen(card(page, title)).toContainText(time.replace("-", " – "));
    expect(await page.evaluate((t) => (window as Win).row(t), title)).toBe(time);
    await seen(card(page, title)).toHaveAttribute("data-lifted", "false");
    const [top, from] = await card(page, title).evaluate((el) => {
      const rule = el.closest<HTMLElement>("[data-rule]")!;
      const first = rule.querySelector(".rule-mark[data-hour=true]")!;
      return [el.getBoundingClientRect().top - rule.getBoundingClientRect().top, first.getBoundingClientRect().top - rule.getBoundingClientRect().top];
    });
    return top - from;
  }

  for (const width of [1280, 390]) {
    test(`the rule shows the saved time, also when a block comes back to where it began, at ${width}`, async () => {
      const { page, button, ready, close } = await show({}, width);
      await card(page, "Lunch").waitFor();
      const before = await honest(page, "Lunch", "12:30-13:30");
      const drag = async (hours: number) => {
        const { x, y, hour } = await hold(page, "Lunch");
        await page.mouse.move(x, y + hour * hours, { steps: 5 });
        await page.mouse.up();
        await ready();
      };
      await drag(0.5);
      await honest(page, "Lunch", "13:00-14:00");
      await drag(-0.5);
      expect(await honest(page, "Lunch", "12:30-13:30")).toBeCloseTo(before, 0);
      // Away by hand, back by the keyboard.
      await drag(1);
      await honest(page, "Lunch", "13:30-14:30");
      await button("Move Lunch").press("Enter");
      await page.getByLabel("New start").fill("12:30");
      await page.getByLabel("New start").press("Enter");
      await ready();
      await seen(page.getByLabel("New start")).toHaveCount(0);
      expect(await honest(page, "Lunch", "12:30-13:30")).toBeCloseTo(before, 0);
      // The server says no: back to the saved time, and the next move begins there.
      for (const no of ["refuse", "stale"]) {
        await page.evaluate((key) => { (window as Win).state[key] = "validation"; }, no);
        await drag(0.5);
        await seen(page.locator("#flow-error")).toBeVisible();
        expect(await honest(page, "Lunch", "12:30-13:30")).toBeCloseTo(before, 0);
        await page.evaluate((key) => { (window as Win).state[key] = undefined; }, no);
      }
      await close();
    }, 60000);

    test(`letting go outside the rule changes nothing and says so at ${width}`, async () => {
      const { page, button, ready, close } = await show({}, width);
      await card(page, "Lunch").waitFor();
      const before = await honest(page, "Lunch", "12:30-13:30");
      const sheet = (await page.locator(".rule-parts").boundingBox())!;
      for (const to of [{ x: 4, dy: 65 }, { x: sheet.x - 6, dy: 40 }, { x: sheet.x + sheet.width + 4, dy: 40 }]) {
        const { x, y } = await hold(page, "Lunch");
        // Through the rule and out of it.
        await page.mouse.move(x, y + 30, { steps: 3 });
        await page.mouse.move(to.x, y + to.dy, { steps: 8 });
        // It goes back while the hand is still there, so letting go is no surprise.
        await seen(card(page, "Lunch")).toHaveAttribute("data-lifted", "false");
        await page.mouse.up();
        await seen(page.getByText("Not moved. You let go outside the day.", { exact: true })).toBeVisible();
        await ready();
        expect(await honest(page, "Lunch", "12:30-13:30")).toBeCloseTo(before, 0);
        expect(await page.evaluate(() => (window as Win).moves)).toBeUndefined();
        await seen(page.getByLabel("New start")).toHaveCount(0);
      }
      // Out and in again, and let go inside: that is a move.
      const { x, y, hour } = await hold(page, "Lunch");
      await page.mouse.move(4, y + 20, { steps: 4 });
      await page.mouse.move(x - 40, y + hour / 2, { steps: 4 });
      await page.mouse.up();
      await ready();
      await seen(page.getByText("Time moved.", { exact: true })).toBeVisible();
      await seen(page.getByText(/^Not moved/)).toHaveCount(0);
      await honest(page, "Lunch", "13:00-14:00");
      await seen(button("Move Lunch")).toBeEnabled();
      await close();
    }, 60000);

    test(`a line about the coach's message is there only when a message opens at ${width}`, async () => {
      const now = Date.parse("2026-12-27T10:12:00+02:00");
      const start = { kind: "start", body: "It is time for Talk.", sentAt: now - 3600000, startsAtMs: now - 3600000, startDueMs: now - 3600000 };
      const gone = [
        { ...start, endsAtMs: now - 1800000 }, { ...start, endsAtMs: now + 1800000, blockStatus: "done" },
        { ...start, endsAtMs: now + 1800000, blockGone: true }, { ...start, startsAtMs: now + 60000, endsAtMs: now + 1800000 },
        { ...start, kind: "morning", sentAt: now - 19 * 3600000 }, { ...start, kind: "morning", state: "opened" },
      ];
      const old = await show({ mood: 1, reach: gone }, width);
      await seen(old.page.locator(".small-steps li:visible")).toHaveCount(1);
      await seen.poll(() => old.page.evaluate(() => (window as Win).log.includes("reach:inbox"))).toBe(true);
      await old.page.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))));
      await seen(old.button("The coach left you a message")).toHaveCount(0);
      await old.close();
      // One that still runs opens, and the line goes when its time is over.
      const { page, button, close } = await show({ mood: 1, reach: [...gone, { ...start, endsAtMs: now + 20000 }] }, width);
      await button("The coach left you a message").click();
      await seen(page.getByText("It is time for Talk.")).toBeVisible();
      await page.clock.runFor(21000);
      await seen(page.getByText("It is time for Talk.")).toHaveCount(0);
      await seen(button("The coach left you a message")).toHaveCount(0);
      await close();
    }, 60000);

    test(`one finished task is one, not three, at ${width}`, async () => {
      const { page, ready, close } = await show({ only: ["Invoice"], more: [] }, width);
      await page.getByRole("checkbox", { name: "Invoice", exact: true }).click();
      await ready();
      await seen(page.locator(".coach-says")).toContainText("You did it.");
      await seen(page.locator(".coach-says")).not.toContainText(/three|two/);
      await close();
    }, 60000);
  }

  for (const width of [1280, 390])
    test(`the line and the card go together while the page stays open at ${width}`, async () => {
      const now = Date.parse("2026-12-27T10:12:00+02:00");
      const morning = { kind: "morning", body: "Good morning, Dana.", sentAt: now - 60000 };
      const running = { ...morning, kind: "start", startsAtMs: now, startDueMs: now, endsAtMs: now + 20000 };
      const old = { ...morning, sentAt: now - 18 * 3600000 + 20000 };
      await Promise.all([[morning, "elsewhere"], [running, "over"], [old, "old"]].flatMap(([one, how]) => [true, false].map(async (opened) => {
        const { page, button, close } = await show({ mood: 1, reach: [one] }, width);
        const line = button("The coach left you a message");
        const card = page.locator(".reach-said");
        await line.click();
        await seen(card).toBeVisible();
        if (!opened) await line.click();
        if (how === "elsewhere") {
          // A second client answers. Until the next look the line still opens the message, never an empty place.
          await page.evaluate(() => { (window as Win).state.reach = []; });
          if (!opened) {
            await line.click();
            await seen(card).toBeVisible();
            await line.click();
          }
          await page.clock.runFor(61000);
        } else await page.clock.runFor(20100);
        await seen(line).toHaveCount(0);
        await seen(card).toHaveCount(0);
        // A new message later comes closed: the open state went with the old one.
        await page.evaluate((next) => { (window as Win).state.reach = [next]; }, { ...morning, body: "One more thing.", sentAt: now });
        await page.clock.runFor(61000);
        await seen(line).toHaveAttribute("aria-expanded", "false");
        await seen(card).toBeHidden();
        await line.click();
        await seen(page.getByText("One more thing.")).toBeVisible();
        await close();
      })));
    }, 90000);

  test("a finger that lets go where the rule cannot be seen moves nothing at 390", async () => {
    const places = ["More", "below the window", "the coach button", "a sheet", "a notice", "left"] as const;
    const breaks = ["a call", "a second finger", "another window"] as const;
    await Promise.all([...places, ...breaks].map(async (how) => {
      // A long day, so the rule goes on behind the bar and below the window.
      const { page, ready, close } = await show({ more: [["Dinner", "18:30", 60], ["Late", "22:45", 45]] }, 390);
      await card(page, "Lunch").waitFor();
      const before = await honest(page, "Lunch", "12:30-13:30");
      const handle = page.getByRole("button", { name: "Move Lunch", exact: true });
      const middle = async () => {
        await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const box = (await handle.boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const { x, y } = await middle();
      const more = (await page.getByRole("button", { name: "More", exact: true }).last().boundingBox())!;
      const cover = async (tag: string, style: string) => page.evaluate(([tag, style]) => {
        const el = document.createElement(tag); el.className = tag === "output" ? "saved" : ""; el.textContent = "Coach"; el.style.cssText = style;
        document.querySelector(".tf")!.append(el);
      }, [tag, style]);
      let to = { x, y: y + 60 };
      if (how === "More") to = { x: more.x + more.width / 2, y: more.y + more.height / 2 };
      if (how === "below the window") to = { x, y: 852 };
      if (how === "the coach button") to = { x, y: y + 98 };
      if (how === "left") to = { x: 3, y: y + 60 };
      if (how === "the coach button") await cover("button", `position:fixed;z-index:9;left:${x - 28}px;top:${y + 70}px;width:56px;height:56px`);
      if (how === "a sheet") await cover("div", "position:fixed;z-index:9;inset:50% 0 0 0;background:#fff");
      if (how === "a notice") await cover("output", `position:fixed;translate:none;inset:${y + 40}px auto auto ${x - 60}px;width:90px;height:44px`);
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: string, ...touchPoints: { x: number; y: number; id: number }[]) => cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints });
      await touch("touchStart", { x, y, id: 1 });
      await touch("touchMove", { x, y: y + 12, id: 1 });
      await touch("touchMove", { x, y: y + 30, id: 1 });
      if (how !== "a sheet") await seen(card(page, "Lunch"), how).toHaveAttribute("data-lifted", "true");
      if (how === "a second finger") {
        await touch("touchStart", { x, y: y + 30, id: 1 }, { x: 150, y: 300, id: 2 });
        await touch("touchEnd", { x, y: y + 30, id: 1 });
      }
      if (how === "another window") await page.evaluate(() => window.dispatchEvent(new Event("blur")));
      if (how === "a call") await touch("touchCancel");
      else {
        await touch("touchMove", { ...to, id: 1 });
        await touch("touchEnd");
      }
      const said = (breaks as readonly string[]).includes(how) ? "Not moved." : "Not moved. You let go outside the day.";
      await seen(page.locator(".rule-told")).toHaveText(said);
      await ready();
      expect([how, await page.evaluate(() => (window as Win).moves)]).toEqual([how, undefined]);
      expect(await honest(page, "Lunch", "12:30-13:30")).toBeCloseTo(before, 0);
      // The same finger, let go on the rule: that is still a move.
      if (how === "More") {
        const { x: fx, y: fy } = await middle();
        await touch("touchStart", { x: fx, y: fy, id: 1 });
        await touch("touchMove", { x: fx, y: fy + 20, id: 1 });
        await touch("touchMove", { x: fx, y: fy + 36, id: 1 });
        await touch("touchEnd");
        await seen(page.getByText("Time moved.", { exact: true })).toBeVisible();
        await honest(page, "Lunch", "13:00-14:00");
      }
      await close();
    }));
  }, 90000);

  for (const width of [1280, 390])
    test(`the rule stands still while something is dragged at ${width}`, async () => {
      const { page, ready, close } = await show({}, width);
      await card(page, "Lunch").waitFor();
      const first = await hold(page, "Lunch");
      const start = (await page.locator(".rule-parts").boundingBox())!.y - (await page.locator(".today-day").boundingBox())!.y;
      await page.mouse.move(4, first.y + 20, { steps: 3 });
      await page.mouse.up();
      await seen(page.getByText(/^Not moved/)).toBeVisible();
      // It lies on nothing of the rule, also when it needs two lines.
      const said = (await page.locator(".rule-told").boundingBox())!;
      for (const b of await page.locator(".rule-item, .rule-free, .rule-wood, .rule-part h3").evaluateAll((all) => all.filter((el) => el.checkVisibility()).map((el) => {
        const words = document.createRange(); words.selectNodeContents(el);
        return (el.tagName === "H3" ? words : el).getBoundingClientRect().toJSON();
      })))
        expect(said.x + said.width <= b.left || b.right <= said.x || said.y + said.height <= b.top || b.bottom <= said.y).toBe(true);
      // The sentence takes no room, so nothing jumps when it comes either.
      expect((await page.locator(".rule-parts").boundingBox())!.y - (await page.locator(".today-day").boundingBox())!.y).toBeCloseTo(start, 1);
      const top = async () => (await page.locator(".rule-parts").boundingBox())!.y;
      const { x, y, hour } = await hold(page, "Lunch");
      const before = await top();
      await page.mouse.move(x, y + hour / 2, { steps: 5 });
      await seen(card(page, "Lunch")).toHaveAttribute("data-lifted", "true");
      expect(await top()).toBe(before);
      await seen(page.getByText(/^Not moved/)).toBeVisible();
      // Just above the rule is still outside.
      await page.mouse.move(x, before - 4, { steps: 5 });
      await page.mouse.up();
      await ready();
      expect(await page.evaluate(() => (window as Win).moves)).toBeUndefined();
      await honest(page, "Lunch", "12:30-13:30");
      await close();
    }, 60000);

  for (const width of [1280, 390, 320])
    test(`things at the same time keep a name that can be read at ${width}`, async () => {
      const names = ["Meet Ana", "Book train", "Collect bag", "Call the bank about the card"];
      await Promise.all([names.slice(0, 2), names.slice(0, 3), names].map(async (more) => {
        const { page, button, ready, close } = await show({ more: more.map((n) => [n, "16:00", 15]) }, width);
        const cards = page.locator(".rule .rule-item").filter({ hasText: /Meet Ana|Book train|Collect bag|Call the bank/ });
        await seen(cards).toHaveCount(2);
        const found = await cards.evaluateAll((all) => all.map((el) => {
          const name = el.querySelector("bdi")!;
          const box = el.getBoundingClientRect();
          const words = document.createRange(); words.selectNodeContents(name);
          const r = words.getBoundingClientRect();
          const line = name.closest<HTMLElement>(".struck")!;
          return { name: name.textContent, room: line.clientWidth, wide: line.scrollWidth, top: r.top - box.top, bottom: box.bottom - r.bottom };
        }));
        // The words stand inside their own card. Only a long name ends in "…", after most of it.
        for (const f of found) expect({ ...f, good: f.top >= 0 && f.bottom >= 0 && (f.wide <= f.room + 1 || (f.wide > 200 && f.room > 120)) }).toMatchObject({ good: true });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
        // The wood still says fifteen minutes.
        const wood = await cards.first().evaluate((el) => { const r = el.closest<HTMLElement>("[data-rule]")!; return [...r.querySelectorAll(".rule-inlay")].map((i) => i.getBoundingClientRect().height / ((r.offsetHeight / Number(r.dataset.long)) * Number(r.dataset.hour))); });
        expect(wood.filter((w) => Math.abs(w - 0.25) < 0.02).length).toBe(more.length);
        // Nothing on the rule lies on something else, "+1 more" too.
        const boxes = await page.locator(".rule :is(.rule-item, .rule-more, .rule-free)").evaluateAll((all) => all.map((el) => ({ what: el.textContent, ...el.getBoundingClientRect().toJSON() })));
        for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
          expect([a.what, b.what, a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1]).toEqual([a.what, b.what, true]);
        const shown = found.map((f) => f.name);
        const hidden = more.filter((n) => !shown.includes(n));
        if (!hidden.length) {
          await seen(button(/^\+\d+ more/)).toHaveCount(0);
          await close();
          return;
        }
        const open = button(new RegExp("^\\+" + hidden.length + " more"));
        await open.click();
        const list = page.getByRole("dialog", { name: "Also at this time" });
        for (const n of hidden) {
          await seen(list.getByText(n, { exact: true })).toBeVisible();
          await seen(list.locator(".rule-item").filter({ hasText: n })).toContainText("16:00 – 16:15");
        }
        // Escape closes it and gives the focus back.
        await page.keyboard.press("Escape");
        await seen(list).toHaveCount(0);
        await seen(open).toBeFocused();
        // The same actions: its editor, and a new time.
        await open.press("Enter");
        await list.getByText(hidden[0], { exact: true }).click();
        const sheet = page.getByRole("dialog", { name: "Time block" });
        await seen(sheet.getByRole("button", { name: "Finish" })).toBeVisible();
        await page.keyboard.press("Escape");
        await seen(sheet).toHaveCount(0);
        await open.click();
        await list.getByRole("button", { name: "Move " + hidden[0], exact: true }).click();
        await page.getByLabel("New start").fill("17:00");
        await page.getByLabel("New start").press("Enter");
        await ready();
        await seen(card(page, hidden[0])).toContainText("17:00");
        expect(await page.evaluate((t) => (window as Win).row(t), hidden[0])).toBe("17:00-17:15");
        if (hidden.length === 1) await seen(button("Move " + hidden[0])).toBeFocused();
        await close();
      }));
    }, 90000);

  test("two short names stand side by side, each with its time", async () => {
    await Promise.all([1280, 390].map(async (width) => {
      const { page, close } = await show({ more: [["Tea", "16:00", 60], ["Run", "16:00", 60]] }, width);
      const [tea, run] = [card(page, "Tea"), card(page, "Run")];
      await seen(tea).toBeVisible();
      const [a, b] = [(await tea.boundingBox())!, (await run.boundingBox())!];
      expect(a.y).toBeCloseTo(b.y, 0);
      expect(Math.abs(a.x - b.x)).toBeGreaterThan(a.width);
      for (const one of [tea, run]) {
        const parts = await one.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return [el.querySelector("bdi")!, el.querySelector("small > [aria-hidden]")!].map((part) => {
            const r = part.getBoundingClientRect();
            return [part.textContent, r.width > 10 && r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom];
          });
        });
        expect(parts.map((p) => p[1])).toEqual([true, true]);
        expect(parts[1][0]).toBe("16:00");
      }
      await close();
    }));
  }, 60000);

  test("an empty Quick add opens a list by touch or mouse", async () => {
    for (const width of [390, 1280]) {
      const { page, button, close } = await show({}, width);
      try {
        const field = page.getByLabel("Quick add", { exact: true });
        await field.focus();
        if (width === 390) await button("Start a list").tap();
        else await button("Start a list").click();
        await seen(page.locator("textarea[name=task]")).toBeFocused();
        await seen(field).toHaveValue("");
      } finally {
        await close();
      }
    }
  }, 60000);

  test("on the phone the day comes soon after the three things, and adding is one writing line", async () => {
    for (const theme of ["light", "dark"]) {
      const { page, button, ready, close } = await show({ theme }, 390);
      const field = page.getByLabel("Quick add", { exact: true });
      await field.waitFor();
      const line = page.locator("form").filter({ has: field });
      expect((await line.boundingBox())!.height).toBeLessThanOrEqual(52);
      expect(await line.evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.boxShadow]; })).toEqual(["0px", "none"]);
      // The rule itself begins on the first screen, also with the wider letters that this test has.
      const top = (await page.locator(".rule-wood").first().boundingBox())!.y;
      expect(top).toBeLessThan(800);
      await field.fill("Buy string");
      await seen(page.getByText("Enter adds a task.", { exact: false })).toBeVisible();
      await seen(button("Start a list")).toBeVisible();
      await button("Add task").click();
      await ready();
      // The stand-in server says that it was made long ago, so it is among the rest.
      await button("3 more").click();
      await seen(page.locator("[data-task]").getByText("Buy string", { exact: true })).toBeVisible();
      await close();
    }
  }, 60000);

  test("a block opens its editor, and Done stays Done", async () => {
    const { page, button, close } = await show({ late: "A very long name for a very short thing that has five minutes" });
    await page.locator(".rule-item").getByText("Invoice", { exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Time block" });
    await sheet.getByRole("button", { name: "Finish" }).click();
    await seen(sheet).toHaveCount(0);
    await seen(page.locator(".rule-item").filter({ has: page.getByText("Invoice", { exact: true }) })).toContainText("Done");
    await button("Earlier today").click();
    await seen(page.locator(".rule-item").getByText("Early", { exact: true })).toBeVisible();
    // The red weight never lies on a card.
    const boxes = await page.locator(".rule .rule-item, .rule-now i").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()));
    const weight = boxes.pop()!;
    for (const b of boxes) expect(weight.right <= b.left || weight.bottom <= b.top || weight.top >= b.bottom).toBe(true);
    await close();
  }, 60000);

  test("I'm stuck brings another step, and Start starts it", async () => {
    const { page, button, close } = await show();
    await button("I'm stuck").click();
    await seen(page.locator(".day-start")).toContainText("Find the envelope.");
    await seen(page.locator(".day-start")).toContainText("1 minute");
    await button("Left over from before").click();
    await seen(page.locator("[data-task]").getByText("Bank", { exact: true })).toBeVisible();
    await button("Tomorrow").click();
    const bank = () => page.evaluate(async () => (await (window as Win).taskRows()).find((t: { title: string }) => t.title === "Bank"));
    await seen.poll(bank).toMatchObject({ doOn: "2026-12-28", dueAt: cal.at("2026-12-24") });
    await seen(page.getByText("Bank", { exact: true })).toHaveCount(0);
    await button("Bring to today").click();
    await seen.poll(bank).toMatchObject({ doOn: day, dueAt: cal.at("2026-12-24") });
    await seen(page.locator("[data-task]").getByText("Bank", { exact: true })).toHaveCount(1);
    await seen(page.locator(".day-later").getByText("Bank", { exact: true })).toHaveCount(0);
    await close();
  }, 60000);

  test("No date clears the plan and keeps the past deadline", async () => {
    const { page, button, close } = await show({ bankDay: "2026-12-26" });
    await button("Left over from before").click();
    const bank = () => page.evaluate(async () => (await (window as Win).taskRows()).find((t: { title: string }) => t.title === "Bank"));
    await button("No date").click();
    await seen.poll(bank).toMatchObject({ doOn: null, dueAt: cal.at("2026-12-24") });
    await seen(page.getByText("Still due 24 December", { exact: true })).toBeVisible();
    await close();
  }, 60000);
});

test("another tab changes the planned day before No date, Tomorrow or Bring to today", async () => {
  for (const action of ["No date", "Tomorrow", "Bring to today"]) {
    for (const bankDay of [null, "2026-12-26"]) {
      const { page, button, close } = await show({ bankDay });
      await button("Left over from before").click();
      const changed = bankDay ? null : "2026-12-28";
      await page.evaluate((day) => (window as Win).moveBank(day), changed);
      await button(action).click();
      await seen(page.getByText("This record changed or expired. Reload to continue.")).toBeVisible();
      const bank = await page.evaluate(async () => (await (window as Win).taskRows()).find((t: { title: string }) => t.title === "Bank"));
      expect(bank).toMatchObject({ doOn: changed, dueAt: cal.at("2026-12-24") });
      await close();
    }
  }
}, 60000);

test("Daily note keeps Bank on its planned day after an unconfirmed tick and Reload", async () => {
  const { page, button, close } = await show({
    path: "/daily-note", bankDay: day, loseTick: true,
    matrix: [{ title: "Old reminder", dueAt: cal.at("2026-12-24") }],
  }, 1280);
  const bank = page.getByRole("checkbox", { name: /Bank/ });
  await seen(page.locator(".period-nav bdi")).toHaveText("2026-12-27");
  await seen(bank).toBeVisible();
  await button("Coach panel").click();
  await seen(button("Close coach")).toBeVisible();
  await bank.click();
  await seen(page.getByText(/Save unconfirmed/)).toBeVisible();
  await button("Reload").click();
  await seen(page.getByText(/Found 1 of 1 records/)).toBeVisible();
  await seen(page.locator(".period-nav bdi")).toHaveText("2026-12-27");
  await seen(bank).toBeVisible();
  for (let i = 0; i < 3; i++) await button("Previous").click();
  await seen(page.locator(".period-nav bdi")).toHaveText("2026-12-24");
  await seen(page.getByRole("checkbox", { name: "Old reminder" })).toBeVisible();
  await seen(bank).toHaveCount(0);
  await close();
}, 60000);

test("Daily note follows Tomorrow and Bring to today, leaving the old deadline visible only as words", async () => {
  for (const action of ["Tomorrow", "Bring to today"]) {
    const { page, button, close } = await show({ mock: true, matrix: [{ title: "Old reminder", dueAt: cal.at("2026-12-24") }] });
    await button("Left over from before").click();
    await page.locator(".day-later li").filter({ hasText: "Bank" }).getByRole("button", { name: action }).click();
    await seen(page.getByText(/^Planned for /)).toBeVisible();
    await page.evaluate(() => (window as Win).go("/daily-note"));
    const bank = page.getByRole("checkbox", { name: /Bank/ });
    await seen(page.getByRole("heading", { name: "Tasks for this day" })).toBeVisible();
    if (action === "Tomorrow") {
      await seen(bank).toHaveCount(0);
      await button("Next").click();
    }
    await seen(bank).toBeVisible();
    await seen(page.locator("div.row").filter({ has: bank })).toContainText("by Thursday 24 December");
    for (let i = 0; i < (action === "Tomorrow" ? 4 : 3); i++) await button("Previous").click();
    await seen(page.locator(".period-nav bdi")).toHaveText("2026-12-24");
    await seen(page.getByRole("checkbox", { name: "Old reminder" })).toBeVisible();
    await seen(bank).toHaveCount(0);
    await close();
  }
}, 60000);

test("Daily note uses the person's day across midnight and includes Quick add without a deadline", async () => {
  for (const zone of ["America/New_York", "Asia/Kathmandu"]) {
    const local = calendar(zone), tomorrow = shift(day, 1);
    const { page, button, close } = await show({
      zone, mock: true, empty: true, now: new Date(local.at(day, "23:55")).toISOString(),
      matrix: [{ title: "Midnight task", doOn: shift(day, -1), dueAt: local.at(tomorrow, "00:15") }],
    });
    await page.getByLabel("Quick add", { exact: true }).fill("Buy string");
    await button("Add task").click();
    await seen(page.locator("[data-task]").getByText("Buy string", { exact: true })).toBeVisible();
    await page.clock.fastForward(local.at(tomorrow, "00:01") - await page.evaluate(() => Date.now()));
    await seen(page.locator(".today-three").getByText("Midnight task", { exact: true })).toBeVisible();
    await page.evaluate(() => (window as Win).go("/daily-note"));
    await seen(page.locator(".period-nav bdi")).toHaveText(tomorrow);
    await seen(page.getByRole("checkbox", { name: "Midnight task" })).toBeVisible();
    await button("Previous").click();
    await seen(page.getByRole("checkbox", { name: "Buy string" })).toBeVisible();
    await seen(page.getByRole("checkbox", { name: "Midnight task" })).toHaveCount(0);
    await close();
  }
}, 60000);

test("Quick add keeps short day words below the title at 320 and inline at 390 and names the full date", async () => {
  for (const width of [390, 320]) {
    const { page, close } = await show({}, width);
    const form = page.locator("form.quick-add");
    const trigger = form.getByRole("button", { name: /Day to work on it/ });
    for (const [date, text] of [["27", "Today"], ["28", "Tomorrow"], ["30", "30 Dec"]]) {
      if (date !== "27") {
        await trigger.click();
        await page.locator(`[data-slot=calendar] td[data-day="2026-12-${date}"] button`).click();
      }
      await seen(trigger).toHaveText(text);
      expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await seen(trigger).toHaveAccessibleName(new RegExp(date + " December 2026"));
      if (width === 320) {
        const title = (await form.locator("input[name=task]").boundingBox())!;
        expect(title.width).toBeGreaterThanOrEqual((await form.boundingBox())!.width - 1);
        expect(title.y + title.height).toBeLessThanOrEqual((await trigger.boundingBox())!.y);
      } else expect((await form.boundingBox())!.height).toBeLessThanOrEqual(52);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await close();
  }
}, 60000);

test("Today keeps Quick add’s named day with the draft from Tasks", async () => {
  for (const width of [390, 1280]) {
    const { page, close } = await show({ path: "/tasks" }, width);
    const date = page.locator(".quick-add input[name=do]");
    const title = page.getByLabel("Quick add", { exact: true });
    await title.fill("Choose paint");
    await date.fill(shift(day, 1));
    await page.evaluate(() => (window as Win).go("/today"));
    await page.locator(".today-three").waitFor();
    await seen(title).toHaveValue("Choose paint");
    await seen(date).toHaveValue(shift(day, 1));
    await seen(page.getByRole("button", { name: /Day to work on it: .*28 December/ })).toBeVisible();
    await close();
  }
}, 60000);

test("Let it go refuses a stale row and cancels a current one", async () => {
  for (const stale of [true, false]) {
    const { page, button, close } = await show();
    await button("Left over from before").click();
    if (stale) await page.evaluate(() => (window as Win).moveBank("2026-12-28"));
    await button("Let it go").click();
    if (stale) await seen(page.getByText("This record changed or expired. Reload to continue.")).toBeVisible();
    else await seen(page.getByText("Let go. You can find it under Cancelled in Tasks.")).toBeVisible();
    const bank = await page.evaluate(async () => (await (window as Win).taskRows()).find((t: { title: string }) => t.title === "Bank"));
    expect(bank).toMatchObject(stale ? { status: "todo", doOn: "2026-12-28" } : { status: "cancelled" });
    await close();
  }
}, 60000);

test("Commit plan shows and preserves picks outside today in their saved order", async () => {
  const { page, button, close } = await show({ empty: true, path: "/plan", picks: [1, 0], matrix: [
    { title: "Past", doOn: null, dueAt: cal.at(shift(day, -1)) },
    { title: "Later", doOn: shift(day, 1), dueAt: null },
    { title: "Other", doOn: shift(day, 2), dueAt: null },
  ] });
  const readPlan = () => page.evaluate(() => (window as Win).readPlan());
  const before = await readPlan();
  expect(before.topTaskIds).toHaveLength(2);
  for (const name of ["Past", "Later"]) await seen(page.getByRole("checkbox", { name, exact: true })).toBeChecked();
  await seen(page.getByRole("checkbox", { name: "Other", exact: true })).not.toBeChecked();
  await button("Commit plan").click();
  await seen.poll(readPlan).toMatchObject({ status: "committed", topTaskIds: before.topTaskIds });
  await close();
}, 60000);

test("Plan offers every open task: today, no date, left over, later", async () => {
  for (const width of [390, 1280]) {
    const { page, button, close } = await show({ empty: true, path: "/plan", matrix: [
      { title: "Far", doOn: shift(day, 4), dueAt: null },
      { title: "Later", doOn: shift(day, 1), dueAt: null },
      { title: "Past", doOn: shift(day, -1), dueAt: null },
      { title: "Older", doOn: shift(day, -4), dueAt: null },
      { title: "Loose", dueAt: null },
      { title: "Now", doOn: day, dueAt: null, status: "in_progress" },
      { title: "Cancelled", status: "cancelled" },
      { title: "Done", status: "done", completedAt: at("08:00") },
    ] }, width);
    const boxes = page.locator(".plan-choice");
    const order = ["Now", "Loose", "Older", "Past", "Later", "Far"];
    await seen(boxes).toHaveCount(order.length);
    expect(await boxes.locator("[id^=plan-title]").allTextContents()).toEqual(order);
    for (const name of ["Now", "Older", "Later"]) await page.getByRole("checkbox", { name, exact: true }).check();
    // A tick does not move a row under the hand.
    expect(await boxes.locator("[id^=plan-title]").allTextContents()).toEqual(order);
    await button("Commit plan").click();
    await seen(page.locator(".saved")).toContainText("Saved");
    await page.evaluate(() => (window as Win).go("/tasks"));
    await page.locator("[data-screen=tasks]").waitFor();
    await page.evaluate(() => (window as Win).go("/plan"));
    for (const name of ["Now", "Older", "Later"]) await seen(page.getByRole("checkbox", { name, exact: true })).toBeChecked();
    await close();
  }
}, 60000);

test("A finished pick frees a slot and is omitted when committing the open picks", async () => {
  const { page, button, close } = await show({ empty: true, path: "/plan", picks: [0, 1, 2], matrix: [
    { title: "Finished", status: "done", completedAt: at("08:00") },
    { title: "Past", doOn: shift(day, -1), dueAt: null },
    { title: "Later", doOn: shift(day, 1), dueAt: null },
    { title: "Third" },
  ] });
  const readPlan = () => page.evaluate(() => (window as Win).readPlan());
  const before = await readPlan();
  await seen(page.getByRole("checkbox", { name: "Finished" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Third" }).check();
  await button("Commit plan").click();
  await seen.poll(readPlan).toMatchObject({ status: "committed" });
  const saved = await readPlan();
  expect(saved.topTaskIds).toHaveLength(3);
  expect(saved.topTaskIds.slice(0, 2)).toEqual(before.topTaskIds.slice(1));
  expect(saved.topTaskIds).not.toContain(before.topTaskIds[0]);
  await close();
}, 60000);

test("Plan can link any open task, with today first", async () => {
  const { page, button, close } = await show({ empty: true, path: "/plan", matrix: [
    { title: "Later", doOn: shift(day, 1), dueAt: null },
    { title: "Past", doOn: shift(day, -1), dueAt: null },
    { title: "Loose", dueAt: null },
    { title: "Now", doOn: day },
    { title: "Cancelled", status: "cancelled" },
  ] });
  await button("Schedule block").click();
  await page.getByRole("combobox", { name: "Kind" }).click();
  await page.getByRole("option", { name: "Task", exact: true }).click();
  await page.getByRole("combobox", { name: "Link" }).click();
  const links = page.getByRole("option");
  await seen(links).toHaveCount(5);
  const titles = (await links.allTextContents()).slice(1);
  expect(titles[0]).toBe("Now");
  expect(titles.sort()).toEqual(["Later", "Loose", "Now", "Past"]);
  await close();
}, 60000);

test("SQL day cases on the open page through midnight", async () => {
  const cases = [...read(join(web, "../../insforge/tests/today-by-day.sql")).matchAll(/\((-?\d),(-?\d),'(\w+)'\)/g)];
  expect(cases).toHaveLength(16);
  for (const zone of ["Asia/Jerusalem", "Asia/Kathmandu", "America/New_York"]) {
    const local = calendar(zone);
    const matrix = cases.map(([, p, d]) => ({
      title: p + "/" + d,
      doOn: p === "9" ? null : shift(day, Number(p)),
      dueAt: d === "9" ? null : local.at(shift(day, Number(d)), "00:15"),
    }));
    const { page, close } = await show({ empty: true, mock: true, matrix, zone });
    await page.locator(".today-three").waitFor();
    for (const [, p, d, bucket] of cases) {
      const label = page.getByText(p + "/" + d, { exact: true });
      expect(await label.count()).toBe(bucket === "future" ? 0 : 1);
      expect(await page.locator(".day-later").getByText(p + "/" + d, { exact: true }).count()).toBe(bucket === "left" ? 1 : 0);
    }
    await page.clock.fastForward(local.at(shift(day, 1), "00:01") - await page.evaluate(() => Date.now()));
    await seen(page.getByText("1/9", { exact: true })).toHaveCount(1);
    await seen(page.locator(".day-later").getByText("0/9", { exact: true })).toHaveCount(1);
    await close();
  }
}, 60000);

const families = [undefined, "sans-serif", "serif", "monospace"];

describe("the rule at its edges", () => {
  const block = (page: Page, title: string) => page.locator(".rule .rule-item").filter({ has: page.getByText(title, { exact: true }) });
  /** Drags the top of a card to a place of a ruler, and says where the preview lay and what it is worth. */
  async function dragTo(page: Page, title: string, part: string, time: string, how: "mouse" | "finger", above = 0) {
    const place = () => page.evaluate(([title, part, time]) => {
      const card = [...document.querySelectorAll(".rule .rule-item")].find((el) => el.querySelector("bdi")?.textContent === title)!;
      const ruler = [...document.querySelectorAll(".rule-part")].find((el) => el.querySelector("h3")?.textContent === part)!;
      const tick = [...ruler.querySelectorAll(".rule-mark")].find((el) => el.textContent === time)!;
      const handle = card.querySelector(".rule-handle")!.getBoundingClientRect();
      return { card: card.getBoundingClientRect().top, tick: tick.getBoundingClientRect().top, x: handle.left + handle.width / 2, y: handle.top + 14 };
    }, [title, part, time]);
    const far = await place();
    // Both ends in the middle of the screen.
    await page.evaluate((by) => document.querySelector(".content")!.scrollBy(0, by), (far.card + far.tick) / 2 - 400);
    const a = await place();
    const x = Math.min(a.x, 380);
    const to = a.y + a.tick - a.card - above;
    expect(Math.min(a.y, to)).toBeGreaterThan(60);
    expect(Math.max(a.y, to)).toBeLessThan(770);
    const cdp = await page.context().newCDPSession(page);
    const go = (type: "Start" | "Move" | "End", y = 0) => how === "finger"
      ? cdp.send("Input.dispatchTouchEvent", { type: `touch${type}`, touchPoints: type === "End" ? [] : [{ x, y }] })
      : type === "Start" ? page.mouse.move(x, y).then(() => page.mouse.down()) : type === "Move" ? page.mouse.move(x, y, { steps: 3 }) : page.mouse.up();
    await go("Start", a.y);
    await go("Move", (a.y + to) / 2);
    await go("Move", to);
    await seen(block(page, title)).toHaveAttribute("data-lifted", "true");
    // The last touch reaches the page with its next picture.
    if (!above) await seen.poll(async () => { const now = await place(); return Math.abs(now.card - now.tick); }).toBeLessThan(3);
    const lies = await place();
    await go("End");
    await page.locator(".content > fieldset[aria-busy=false]").waitFor({ state: "attached" });
    await seen(block(page, title)).toHaveAttribute("data-lifted", "false");
    return { off: Math.abs(lies.card - lies.tick), saved: await page.evaluate((t) => (window as Win).row(t), title) };
  }

  for (const how of ["mouse", "finger"] as const)
    test(`the saved time is the tick under the card, across noon and six, by ${how}`, async () => {
      await Promise.all([false, true].map(async (twice) => {
        const { page, close } = await show({ twice, more: [["Task", "11:15", 15], ["Late", "17:15", 15], ["Walk", "17:45", 15], ["Dinner", "18:45", 15], ["Film", "20:00", 15]] }, 390);
        await block(page, "Dinner").waitFor();
        for (const [title, part, time, saved] of [
          ["Task", "Afternoon", "13:00", "13:00-13:15"], ["Lunch", "Morning", "11:00", "11:00-12:00"],
          ["Late", "Evening", "19:00", "19:00-19:15"], ["Dinner", "Afternoon", "17:00", "17:00-17:15"],
        ] as const) {
          const got = await dragTo(page, title, part, time, how);
          expect([twice, title, got.saved]).toEqual([twice, title, saved]);
          expect(got.off).toBeLessThan(3);
        }
        await close();
      }));
    }, 90000);

  test("between two rulers the nearer edge counts", async () => {
    const { page, close } = await show({ more: [["Task", "11:15", 15]] }, 390);
    await block(page, "Task").waitFor();
    expect((await dragTo(page, "Task", "Afternoon", "12:00", "finger", 9)).saved).toBe("12:00-12:15");
    await close();
  }, 60000);

  test("a card that stands lower than its time stays under the hand", async () => {
    for (const how of ["mouse", "finger"] as const) {
      const { page, close } = await show({ more: [["Tea", "11:15", 15], ["Task", "11:30", 15]] }, 390);
      await block(page, "Task").waitFor();
      const got = await dragTo(page, "Task", "Afternoon", "13:00", how);
      expect(got.saved).toBe("13:00-13:15");
      expect(got.off).toBeLessThan(3);
      await close();
    }
  }, 60000);

  for (const [name, now, moved, typed, other] of [
    // First 01:45 is 05:45 UTC. Half an hour later is the second 01:15.
    ["goes back", "2026-11-01T00:45:00-04:00", "2026-11-01T06:15:00Z", "01:30", "2026-11-01T06:30:00Z"],
    ["goes forward", "2026-03-08T00:45:00-05:00", "2026-03-08T07:15:00Z", "01:30", "2026-03-08T06:30:00Z"],
  ])
    test(`a time that is not changed keeps its instant on the day the clock ${name}`, async () => {
      await Promise.all([1280, 390].map(async (width) => {
        const { page, button, ready, close } = await show({ zone: "America/New_York", now, more: [["Night", "01:45", 15]] }, width);
        const instant = () => page.evaluate(() => (window as Win).instant("Night"));
        const type = async (time?: string) => {
          await button("Move Night").press("Enter");
          const field = page.getByLabel("New start");
          if (time) await field.fill(time);
          await field.press("Enter");
          await seen(field).toHaveCount(0);
          await ready();
        };
        const first = await instant();
        await type();
        expect(await instant()).toBe(first);
        const handle = button("Move Night");
        await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const box = (await handle.boundingBox())!;
        const half = await handle.evaluate((el) => { const r = el.closest<HTMLElement>("[data-rule]")!; return (r.offsetHeight / Number(r.dataset.long)) * Number(r.dataset.hour) / 2; });
        await page.mouse.move(box.x + 9, box.y + 9);
        await page.mouse.down();
        await page.mouse.move(box.x + 9, box.y + 9 + half, { steps: 4 });
        await page.mouse.up();
        await page.getByText("Time moved.", { exact: true }).waitFor();
        await ready();
        expect(await instant()).toBe(Date.parse(moved));
        await type();
        expect(await instant()).toBe(Date.parse(moved));
        await type(typed);
        expect(await instant()).toBe(Date.parse(other));
        await close();
      }));
    }, 60000);

  for (const twice of [false, true]) for (const letters of families)
    test(`what is said about a drag lies on nothing at ${twice ? 200 : 100} percent text in ${letters ?? "the page's letters"}`, async () => {
      await Promise.all([320, 390, 1280].map(async (width) => {
        // Now is past eleven, so the morning is empty and says until when it is free.
        const { page, button, close } = await show({ twice, letters, now: "2026-12-27T11:10:00+02:00" }, width);
        const handle = button("Move Lunch");
        await handle.waitFor();
        await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const box = (await handle.boundingBox())!;
        const x = Math.min(box.x + 9, width - 6);
        const top = () => page.locator(".rule-parts").evaluate((el) => el.getBoundingClientRect().top - document.querySelector(".today-day")!.getBoundingClientRect().top + el.closest(".rule-day")!.scrollTop);
        const before = await top();
        await page.mouse.move(x, box.y + 9);
        await page.mouse.down();
        await page.mouse.move(x, box.y + 21, { steps: 2 });
        await page.mouse.move(x, 860, { steps: 3 });
        await page.mouse.up();
        const said = page.locator(".rule-told");
        await seen(said).toHaveText("Not moved. You let go outside the day.");
        await said.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const found = await said.evaluate((el) => {
          const words = document.createRange(); words.selectNodeContents(el);
          const mine = [...words.getClientRects()];
          const day = document.querySelector(".today-day")!;
          const others = [...day.querySelectorAll(".rule-item, .rule-more, .rule-free, .rule-wood, h2, h3, button")].filter((o) => o.checkVisibility({ visibilityProperty: true }));
          return {
            on: others.filter((o) => { const text = document.createRange(); text.selectNodeContents(o); const b = (/^H/.test(o.tagName) ? text : o).getBoundingClientRect(); return mine.some((m) => m.left < b.right - 1 && m.right > b.left + 1 && m.top < b.bottom - 1 && m.bottom > b.top + 1); }).map((o) => o.textContent),
            left: Math.min(...mine.map((m) => m.left)), right: Math.max(...mine.map((m) => m.right)),
          };
        });
        expect([width, found.on]).toEqual([width, []]);
        expect(found.left).toBeGreaterThanOrEqual(0);
        expect(found.right).toBeLessThanOrEqual(width);
        expect(await top()).toBeCloseTo(before, 0);
        await close();
      }));
    }, 60000);

  for (const letters of families)
    test(`the hours are whole at 200 percent text in ${letters ?? "the page's letters"}`, async () => {
      await Promise.all([320, 360, 390, 1280].map(async (width) => {
        const { page, close } = await show({ twice: true, letters }, width);
        await page.locator(".rule-mark b").first().waitFor();
        const found = await page.evaluate(() => {
          const day = [document.querySelector(".rule-day")!, document.querySelector(".content")!].map((el) => el.getBoundingClientRect());
          const left = Math.max(0, ...day.map((b) => b.left));
          return [...document.querySelectorAll(".rule-mark b")].map((el) => {
            const words = document.createRange(); words.selectNodeContents(el);
            const b = words.getBoundingClientRect();
            const wood = el.closest(".rule")!.querySelector(".rule-wood")!.getBoundingClientRect();
            return [el.textContent, b.left >= left, b.right <= wood.left];
          });
        });
        expect(found.length).toBeGreaterThan(3);
        expect([width, found.filter((f) => !f[1] || !f[2])]).toEqual([width, []]);
        await close();
      }));
    }, 60000);

  /** The words inside an element that a person cannot see whole: each sign is measured against everything that cuts. */
  const cut = (page: Page, selector: string) => page.locator(selector).evaluateAll((all) => all.flatMap((el) => {
    const clips: Element[] = [];
    for (let p: Element | null = el; p && !p.matches(".rule-day, .content"); p = p.parentElement)
      if (getComputedStyle(p).overflow !== "visible") clips.push(p);
    const lost: string[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode as Text;
      if (text.parentElement!.closest(".sr-only") || !text.parentElement!.checkVisibility()) continue;
      for (let i = 0; i < text.length; i++) {
        if (!text.data[i].trim()) continue;
        const sign = document.createRange(); sign.setStart(text, i); sign.setEnd(text, i + 1);
        const b = sign.getBoundingClientRect(), middle = (b.top + b.bottom) / 2, quarter = b.height / 4;
        if (clips.some((c) => { const box = c.getBoundingClientRect(); return b.left < box.left - 1 || b.right > box.right + 1 || middle - quarter < box.top || middle + quarter > box.bottom; }))
          lost.push(text.data[i]);
      }
    }
    return lost.length ? [`${el.textContent}: ${lost.join("")}`] : [];
  }));

  for (const theme of ["light", "dark"]) for (const width of [390, 1280])
    test(`future free time after overlapping blocks at ${width} in ${theme}`, async () => {
      const { page, ready, close } = await show({
        theme, locale: "en-US", letters: "own", height: width === 390 ? 844 : 900,
        more: [["Read", "14:30", 60], ["Notes", "14:45", 20]],
      }, width);
      try {
        await ready();
        await block(page, "Read").waitFor();
        const labels = page.locator(".rule-free");
        const afternoon = page.locator(".rule-part").filter({ hasText: "Afternoon" });
        const boxes = await page.locator(".rule-item, .rule-more, .rule-free").evaluateAll(all =>
          all.map(el => ({ free: el.matches(".rule-free"), ...el.getBoundingClientRect().toJSON() })));
        for (const a of boxes) if (a.free) for (const b of boxes) if (a !== b)
          expect(a.bottom <= b.top + 1 || b.bottom <= a.top + 1).toBe(true);
        expect(await cut(page, ".rule-free")).toEqual([]);
        if (width === 390) {
          expect(await afternoon.locator(".rule-free").allTextContents()).toEqual([
            "Free 30 min", "Free 30 min", "Free from 3:30 to 6:00 PM",
          ]);
        } else {
          expect(await labels.allTextContents()).toContain("Free 2 hours 30 min");
        }
      } finally {
        await close();
      }
    }, 30000);

  test("free time uses the local clock, including noon, hidden blocks and the end of today", async () => {
    const { page, ready, close } = await show({
      locale: "en-US", more: [["Read", "14:30", 45], ["Notes", "14:45", 65], ["Tea", "19:00", 15]],
    }, 390);
    try {
      await ready();
      await block(page, "Tea").waitFor();
      expect(await page.locator(".rule-empty").allTextContents()).toEqual([
        "Free from 11:00 AM to 12:00 PM", "Free from 3:50 to 6:00 PM",
        "Free from 6:00 to 7:00 PM", "Free from 7:15 PM to the end of the day",
      ]);
    } finally {
      await close();
    }
  }, 30000);

  test("free now keeps until and a future gap uses the 24-hour clock", async () => {
    const { page, ready, close } = await show({ now: "2026-12-27T11:10:00+02:00" }, 390);
    try {
      await ready();
      await block(page, "Lunch").waitFor();
      expect(await page.locator(".rule-empty").allTextContents()).toEqual([
        "Free until 12:00", "Free from 15:00 to 18:00", "Free from 18:00 to the end of the day",
      ]);
    } finally {
      await close();
    }
  }, 30000);

  for (const twice of [false, true]) for (const letters of [...families, "own"])
    test(`names, times, free time and a lifted range are read in full at ${twice ? 200 : 100} percent in ${letters ?? "the page's letters"}`, async () => {
      await Promise.all([320, 360, 390, 1280].map(async (width) => {
        const { page, ready, close } = await show({ twice, letters, more: [["Tea", "11:15", 15], ["Task", "11:30", 15], ["Saturday", "17:15", 15]] }, width);
        await block(page, "Saturday").waitFor();
        const where = [width, twice, letters];
        const names = page.locator(".rule .rule-item");
        // No short name in this day has more than eight letters.
        for (const name of await names.locator("bdi").allTextContents()) expect(name.length).toBeLessThanOrEqual(8);
        expect([where, await cut(page, ".rule .rule-item bdi")]).toEqual([where, []]);
        expect([where, await cut(page, ".rule .rule-item small")]).toEqual([where, []]);
        expect([where, await cut(page, ".rule-free")]).toEqual([where, []]);
        // On the desktop half an hour is too low to be drawn as free.
        expect((await page.locator(".rule-free").allTextContents()).join()).toContain(width < 1280 ? "Free 30 min" : "Free 2 hours 15 min");
        // Nothing lies on anything else, however high it had to be.
        const boxes = await page.locator(".rule :is(.rule-item, .rule-more, .rule-free)").evaluateAll((all) => all.map((el) => ({ what: el.textContent, ...el.getBoundingClientRect().toJSON() })));
        for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
          expect([where, a.what, b.what, a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1]).toEqual([where, a.what, b.what, true]);
        // The hours end before the red weight begins, and the gutter is 50 at the usual size.
        const edges = await page.evaluate(() => {
          const weight = document.querySelector(".rule-now i")!;
          const rule = weight.closest(".rule")!;
          const hours = [...rule.querySelectorAll(".rule-mark b")].map((el) => { const words = document.createRange(); words.selectNodeContents(el); return words.getBoundingClientRect().right; });
          return { gap: weight.getBoundingClientRect().left - Math.max(...hours), gutter: rule.querySelector(".rule-wood")!.getBoundingClientRect().left - rule.getBoundingClientRect().left };
        });
        expect(edges.gap).toBeGreaterThanOrEqual(1.9);
        if (!twice) expect(edges.gutter).toBe(50);
        // Lifted by an hour, it still says all of its name and its time.
        const handle = page.getByRole("button", { name: "Move Task", exact: true });
        await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const [box, hour] = [(await handle.boundingBox())!, await handle.evaluate((el) => { const r = el.closest<HTMLElement>("[data-rule]")!; return (r.offsetHeight / Number(r.dataset.long)) * Number(r.dataset.hour); })];
        const [x, y] = [box.x + box.width / 2, box.y + 14];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + hour, { steps: 4 });
        await seen(block(page, "Task")).toHaveAttribute("data-lifted", "true");
        const range = (await block(page, "Task").textContent())!.match(/\d+:\d+ – \d+:\d+/)![0];
        expect([where, await cut(page, ".rule-item[data-lifted=true] :is(bdi, small)")]).toEqual([where, []]);
        await page.mouse.up();
        await ready();
        expect((await page.evaluate(() => (window as Win).row("Task")))).toBe(range.replace(" – ", "-"));
        await close();
      }));
    }, 90000);

  const crowd = [["Tea", "11:15", 15], ["Task", "11:30", 15], ["Saturday", "17:15", 15]];
  /** Scrolls until the top of a card is at `y`. */
  const bring = (page: Page, title: string, y: number) => page.evaluate(([title, y]) => {
    const card = [...document.querySelectorAll(".rule .rule-item")].find((el) => el.querySelector("bdi")?.textContent === title)!;
    const day = card.closest(".rule-day")!;
    (day.scrollHeight > day.clientHeight + 1 ? day : document.querySelector(".content")!).scrollBy(0, card.getBoundingClientRect().top - Number(y));
  }, [title, y] as const);
  /** What the card says now, and where everything else stands. It runs in the page. */
  const reading = (title: string) => {
    const all = [...document.querySelectorAll<HTMLElement>(".rule .rule-item")];
    const card = all.find((el) => el.querySelector("bdi")?.textContent === title)!;
    const place = (el: Element) => { const b = el.getBoundingClientRect(); return el.className.split(" ")[0] + (el.querySelector("bdi")?.textContent ?? "") + " " + [b.left, b.top, b.width, b.height].map((n) => Math.round(n * 4) / 4).join(" "); };
    return {
      lifted: card.dataset.lifted === "true",
      says: /\d+:\d+ – \d+:\d+/.exec(card.textContent!)![0].replace(" – ", "-"),
      still: [...all.filter((el) => el !== card), ...document.querySelectorAll(".rule, .rule-free, .rule-mark, .rule-now, .rule-part h3")].map(place).join("|"),
    };
  };
  const now = (page: Page, title: string) => page.evaluate(reading, title);
  /** One hand on a card: a finger by the browser's own touch, or the mouse. */
  async function hand(page: Page, title: string, how: "mouse" | "finger") {
    const box = (await block(page, title).locator(".rule-handle").boundingBox())!;
    const x = Math.min(box.x + box.width / 2, page.viewportSize()!.width - 6), y = box.y + 14;
    const cdp = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", to?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: to === undefined ? [] : [{ x, y: to }] });
    if (how === "mouse") await page.mouse.move(x, y);
    // Read in the press itself, by the window and so before the handle hears of it. No moment after it stays unseen,
    // and the clock cannot tick in between.
    await page.evaluate(`{
      const reading = ${reading};
      window.pressed = undefined;
      window.addEventListener("pointerdown", () => { window.pressed = reading(${JSON.stringify(title)}); }, { capture: true, once: true });
    }`);
    if (how === "finger") await send("touchStart", y); else await page.mouse.down();
    await page.waitForFunction(() => (window as Win).pressed);
    return {
      x, y,
      /** Where everything stood when the hand came down. */
      pressed: await page.evaluate(() => (window as Win).pressed as ReturnType<typeof reading>),
      move: (to: number) => how === "finger" ? send("touchMove", to) : page.mouse.move(x, to),
      drop: () => how === "finger" ? send("touchEnd") : page.mouse.up(),
    };
  }
  /** What stands somewhere else than before, by name. */
  const changed = (old: { still: string }, next: { still: string }) => {
    const before = old.still.split("|"), after = next.still.split("|");
    return before.length === after.length ? before.flatMap((one, i) => one === after[i] ? [] : [`${one} -> ${after[i]}`]) : [`${before.length} -> ${after.length} things`];
  };
  const idle = (page: Page) => page.locator(".content > fieldset[aria-busy=false]").waitFor({ state: "attached" });
  const frames = (page: Page) => page.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))));

  for (const how of ["finger", "mouse"] as const)
    test(`what the lifted card shows is saved, also after one single move from the upper edge, by ${how}`, async () => {
      await Promise.all([390, 360].flatMap((width) => [false, true].map(async (scrolled) => {
        const { page, close } = await show({ twice: true, letters: "own", more: crowd }, width, "reduce");
        await block(page, "Task").waitFor();
        await bring(page, "Task", 85);
        const tick = await page.evaluate(() => [...document.querySelectorAll(".rule-mark")].find((el) => el.textContent === "13:00")!.getBoundingClientRect().top);
        const card = (await block(page, "Task").boundingBox())!;
        expect(Math.abs(card.y - 85)).toBeLessThan(2);
        const it = await hand(page, "Task", how);
        await page.waitForTimeout(100);
        await it.move(it.y + tick - card.y);
        await page.waitForTimeout(300);
        let shown = await now(page, "Task");
        expect([width, shown.lifted, shown.says]).toEqual([width, true, "13:00-13:15"]);
        expect([width, changed(it.pressed, shown)]).toEqual([width, []]);
        if (scrolled) {
          // The page scrolls under a hand that stands still. The card says the new time before it is let go.
          await page.evaluate(() => document.querySelector(".content")!.scrollBy(0, 144));
          await seen.poll(async () => (await now(page, "Task")).says).toBe("14:00-14:15");
          shown = await now(page, "Task");
        }
        await it.drop();
        await page.getByText("Time moved.", { exact: true }).waitFor({ state: "attached" });
        await idle(page);
        expect(await page.evaluate(() => (window as Win).row("Task"))).toBe(shown.says);
        await close();
      })));
    }, 60000);

  for (const twice of [false, true])
    test(`thirty-six tries from many places save what the card said, at ${twice ? 200 : 100} percent`, async () => {
      const counts = await Promise.all((["finger", "mouse"] as const).map(async (how) => {
        const { page, close } = await show({ twice, letters: "own", more: crowd }, 390, "reduce");
        await block(page, "Task").waitFor();
        let lifts = 0;
        for (const y of [85, 150, 230, 300, 400, 520]) for (const way of [409, -230, 170]) {
          await bring(page, "Task", y);
          await frames(page);
          const it = await hand(page, "Task", how);
          await frames(page);
          await it.move(Math.min(760, Math.max(75, it.y + way)));
          await frames(page);
          const shown = await now(page, "Task");
          expect([how, y, way, changed(it.pressed, shown)]).toEqual([how, y, way, []]);
          await it.drop();
          await idle(page);
          await page.keyboard.press("Escape");
          // Nothing lifted means nothing moved.
          expect([how, y, way, await page.evaluate(() => (window as Win).row("Task"))]).toEqual([how, y, way, shown.says]);
          if (shown.lifted) lifts++;
        }
        await close();
        return lifts;
      }));
      console.log(`at ${twice ? 200 : 100} percent: 36 tries, lifted by finger ${counts[0]}, by mouse ${counts[1]}, each saved as shown`);
      expect(counts[0] + counts[1]).toBeGreaterThanOrEqual(20);
    }, 90000);

  test("the day stands still under a lifted card, whatever the clock or another answer brings, and Escape gives the time back", async () => {
    const { page, close } = await show({ more: crowd }, 390);
    await block(page, "Task").waitFor();
    await bring(page, "Task", 200);
    const it = await hand(page, "Task", "mouse");
    await it.move(it.y + 120);
    await seen(block(page, "Task")).toHaveAttribute("data-lifted", "true");
    const before = await now(page, "Task");
    await page.clock.runFor(20 * 60000);
    await page.evaluate(() => document.fonts.dispatchEvent(new Event("loadingdone")));
    await frames(page);
    expect(await now(page, "Task")).toEqual(before);
    await page.locator(".rule-item[data-lifted=true] .rule-handle").press("Escape");
    expect((await now(page, "Task")).says).toBe("11:30-11:45");
    await it.drop();
    await idle(page);
    expect(await page.evaluate(() => (window as Win).row("Task"))).toBe("11:30-11:45");
    await close();
  }, 60000);

  /** The part of the page that can be seen: the paper, down to the dock. On the desktop also the pane of the day. */
  const seenPage = (page: Page) => page.evaluate(() => {
    const paper = document.querySelector(".content")!.getBoundingClientRect(), dock = document.querySelector(".dock")!;
    const bar = dock.checkVisibility() ? dock.getBoundingClientRect().top : innerHeight;
    const day = innerWidth >= 1280 ? document.querySelector(".today-day")!.getBoundingClientRect() : paper;
    return { left: Math.max(0, day.left), right: Math.min(innerWidth, day.right), top: paper.top, bottom: Math.min(paper.bottom, bar) };
  });
  const within = (box: { x: number; y: number; width: number; height: number }, pane: { left: number; right: number; top: number; bottom: number }) =>
    box.x >= pane.left && box.x + box.width <= pane.right && box.y >= pane.top && box.y + box.height <= pane.bottom;

  for (const how of ["finger", "mouse"] as const)
    test(`Escape ends a lift wherever the focus is, by ${how}`, async () => {
      await Promise.all([[390, 85, 409], [360, 85, 409], [1280, 300, 175]].map(async ([width, y, way]) => {
        const { page, close } = await show({ twice: true, letters: "own", more: crowd }, width, "reduce");
        await block(page, "Task").waitFor();
        await bring(page, "Task", y);
        const it = await hand(page, "Task", how);
        await page.waitForTimeout(100);
        await it.move(it.y + way);
        await seen(block(page, "Task")).toHaveAttribute("data-lifted", "true");
        if (how === "mouse") await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
        await page.keyboard.press("Escape");
        await seen(block(page, "Task")).toHaveAttribute("data-lifted", "false");
        await page.waitForTimeout(100);
        await it.drop();
        await idle(page);
        await seen(page.locator(".rule-told")).toHaveText("Not moved.");
        expect([width, await page.evaluate(() => (window as Win).moves)]).toEqual([width, undefined]);
        expect(await page.evaluate(() => (window as Win).row("Task"))).toBe("11:30-11:45");
        await seen(page.getByLabel("New start")).toHaveCount(0);
        await close();
      }));
    }, 60000);

  for (const how of ["finger", "mouse"] as const)
    test(`the time of a lifted card can always be read, wherever the card is, by ${how}`, async () => {
      await Promise.all(([[390, true], [360, true], [320, true], [390, false], [1280, true], [1280, false]] as const).map(async ([width, twice]) => {
        const { page, close } = await show({ twice, letters: "own", more: crowd }, width, "reduce");
        await block(page, "Task").waitFor();
        const pill = page.locator(".rule-pill");
        await page.evaluate(() => window.addEventListener("pointermove", (e) => { (window as Win).handAt = e.clientY; }));
        await seen(pill).toHaveCount(0);
        const wide = width === 1280;
        for (const [y, to] of wide ? [[390, 686], [300, 640], [420, 200]] : [[85, 766], [85, 700], [85, 509], [400, 120]]) {
          await bring(page, "Task", y);
          await frames(page);
          const it = await hand(page, "Task", how);
          const pane = await seenPage(page);
          // The hand stays on the page, also where large letters make the dock higher.
          const end = Math.min(to, pane.bottom - 14);
          await it.move((it.y + end) / 2);
          await it.move(end);
          // On a busy machine the last touch comes later. Only then is the card where the hand is.
          await page.waitForFunction((y) => Math.abs((window as Win).handAt - y) < 1, end);
          await frames(page);
          await seen(pill).toHaveCount(1);
          const where = [how, width, twice, y, to];
          // Both read in one moment.
          const [says, told] = await block(page, "Task").evaluate((el) => [/\d+:\d+ – \d+:\d+/.exec(el.textContent!)![0], document.querySelector(".rule-pill")!.textContent!].map((t) => t.replace(" – ", "-")));
          expect([where, told]).toEqual([where, says]);
          const box = (await pill.boundingBox())!;
          expect([where, within(box, pane)]).toEqual([where, true]);
          expect([where, await cut(page, ".rule-pill")]).toEqual([where, []]);
          // Not under the hand.
          expect([where, it.x > box.x - 8 && it.x < box.x + box.width + 8 && end > box.y - 24 && end < box.y + box.height + 24]).toEqual([where, false]);
          await it.drop();
          await seen(pill).toHaveCount(0);
          await idle(page);
          await page.keyboard.press("Escape");
          // The page writes 9:15, the row 09:15.
          expect([where, await page.evaluate(() => (window as Win).row("Task"))]).toEqual([where, says.replace(/\b(?=\d:)/g, "0")]);
        }
        await close();
      }));
    }, 90000);

  test("the time form is whole on the visible page, however high the card is", async () => {
    const cases = [
      [390, 844, true, 180, 211], [360, 844, true, 180, 211], [390, 844, true, 300, 175], [360, 844, true, 300, 175], [390, 844, false, 300, 175],
      [320, 568, true, 60, 284], [320, 568, false, 60, 284], [320, 400, true, 60, 200], [1280, 768, true, 300, 175], [1280, 768, false, 300, 120], [768, 1024, true, 300, 300],
    ] as const;
    await Promise.all(cases.map(async ([width, height, twice, long, y]) => {
      const name = long === 60 ? "Lunch" : "Study";
      const { page, button, ready, close } = await show({ twice, height, letters: "own", more: [["Study", "18:00", long], ["Late", "23:30", 15]] }, width, "reduce");
      await block(page, name).waitFor();
      await bring(page, name, y);
      const where = [width, height, twice, long];
      await button("Move " + name).focus();
      await page.keyboard.press("Enter");
      const form = page.getByRole("dialog", { name: "Move " + name });
      const field = form.getByLabel("New start"), go = form.getByRole("button", { name: "Move time" });
      await seen(field).toBeFocused();
      await frames(page);
      const pane = { ...(await seenPage(page)), left: 0, right: width };
      const box = (await form.boundingBox())!;
      expect([where, within(box, pane)]).toEqual([where, true]);
      if (width < 720) expect([where, pane.bottom - box.y - box.height < 24]).toEqual([where, true]);
      await seen(form.getByText(name, { exact: true })).toBeVisible();
      for (const one of [field, go]) {
        // On a page that is lower than the form it scrolls in itself.
        await one.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
        expect([where, await one.evaluate((el) => { const b = el.getBoundingClientRect(); return [[0.1, 0.5], [0.5, 0.2], [0.5, 0.8], [0.9, 0.5]].every(([x, y]) => el.contains(document.elementFromPoint(b.x + b.width * x, b.y + b.height * y))); })]).toEqual([where, true]);
      }
      await page.keyboard.press("Escape");
      await seen(form).toHaveCount(0);
      await seen(button("Move " + name)).toBeFocused();
      await page.keyboard.press("Enter");
      await field.fill("19:15");
      await go.click();
      await ready();
      await seen(form).toHaveCount(0);
      expect([where, (await page.evaluate((n) => (window as Win).row(n), name)).slice(0, 5)]).toEqual([where, "19:15"]);
      expect(new URL(page.url()).pathname).not.toBe("/tasks");
      await seen(button("Move " + name)).toBeFocused();
      await close();
    }));
  }, 90000);

  for (const letters of [undefined, "monospace", "own"])
    test(`a card is as high as the real lines of its name and its range, in ${letters ?? "the page's letters"}`, async () => {
      await Promise.all([320, 360, 390, 1280].flatMap((width) => [true, false].map(async (twice) => {
        const short = ["Pre-workout", "Ice-skating", "Re-schedule", "Mail/Phone", "Co-op/Bar-B-Q", "פגישה עם נועה", "A B C D E F G"];
        const long = ["Donaudampfschifffahrt", "Self-assessment/review of the year", "Send Maya the invoice for December"];
        const all = [...short, ...long].map((title, i) => [title, `${String(15 + Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`, 15]);
        const { page, close } = await show({ twice, letters, more: all }, width);
        await block(page, long[2]).waitFor();
        const where = [width, twice, letters];
        for (const title of short.filter((t) => Array.from(t).length <= 12)) expect([where, title, await cut(page, `.rule .rule-item:has(bdi:text-is("${title}")) bdi`)]).toEqual([where, title, []]);
        expect([where, await cut(page, ".rule .rule-item small")]).toEqual([where, []]);
        const boxes = await page.locator(".rule :is(.rule-item, .rule-more, .rule-free)").evaluateAll((all) => all.map((el) => ({ what: el.textContent, ...el.getBoundingClientRect().toJSON() })));
        for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
          expect([where, a.what, b.what, a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1]).toEqual([where, a.what, b.what, true]);
        await close();
      })));
    }, 90000);

  /** Whether a sign or a control is what the person really sees there: nothing lies on it and nothing cuts it. */
  const painted = (page: Page, selector: string, what: "words" | "control") => page.locator(selector).last().evaluate((el, what) => {
    const hits = (x: number, y: number) => {
      const top = document.elementsFromPoint(x, y).find((one) => !one.matches(".tf"));
      // What lets presses through is not found like this, so its box counts too.
      const over = [...document.querySelectorAll(".rule-float > *, .tf .saved")].some((one) => { const b = one.getBoundingClientRect(); return !one.contains(el) && !el.contains(one) && x > b.left && x < b.right && y > b.top && y < b.bottom; });
      return !!top && (el.contains(top) || top.contains(el)) && !over && x > 0 && y > 0 && x < innerWidth && y < innerHeight;
    };
    if (what === "control") {
      const b = el.getBoundingClientRect();
      return [[b.left + 5, (b.top + b.bottom) / 2], [(b.left + b.right) / 2, (b.top + b.bottom) / 2], [b.right - 5, (b.top + b.bottom) / 2]].every(([x, y]) => hits(x, y));
    }
    const words = document.createRange(); words.selectNodeContents(el);
    const lines = [...words.getClientRects()].filter((b) => b.width > 1);
    const middle = lines[Math.floor((lines.length - 1) / 2)];
    return !!middle && hits((middle.left + middle.right) / 2, (middle.top + middle.bottom) / 2);
  }, what);

  for (const letters of [undefined, "own"]) for (const locale of ["en-GB", "en-US", "he-IL"])
    test(`a card says its whole time, also over midnight, in ${letters ?? "the page's letters"} and ${locale}`, async () => {
      await Promise.all([320, 390, 1280].flatMap((width) => [true, false].flatMap((twice) => [false, true].map(async (night) => {
        const more = night
          ? [["Night", "23:30", 60, -1], ["Early on", "01:00", 15], ["Late", "23:45", 15]]
          : [["Wrap-up", "23:45", 15], ["Party", "22:30", 15], ["Over", "23:00", 105], ["Send Maya the invoice for December", "20:00", 60]];
        const { page, close } = await show({ twice, letters, locale, more, now: night ? "2026-12-27T00:10:00+02:00" : undefined }, width);
        await block(page, String(more[0][0])).waitFor();
        const where = [width, twice, night];
        // What each one says, written out here and not taken from the app.
        const clock = (time: string) => {
          const [h, m] = time.split(":").map(Number);
          return locale === "en-US" ? `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}` : `${h}:${String(m).padStart(2, "0")}`;
        };
        const says: Record<string, [string, string, string, string]> = {
          Night: ["yesterday ", "23:30", "today ", "00:30"], "Early on": ["", "01:00", "", "01:15"], Late: ["", "23:45", "tomorrow ", "00:00"],
          "Wrap-up": ["", "23:45", "tomorrow ", "00:00"], Party: ["", "22:30", "", "22:45"], Over: ["", "23:00", "tomorrow ", "00:45"],
          "Send Maya the invoice for December": ["", "20:00", "", "21:00"],
        };
        for (const [title] of more) {
          const card = `.rule .rule-item:has(bdi:text-is("${title}"))`;
          if (!(await page.locator(card).count())) continue;
          await page.locator(card).evaluate((el) => el.scrollIntoView({ block: "center" }));
          expect([where, title, await cut(page, card + " small")]).toEqual([where, title, []]);
          const [fromDay, from, toDay, to] = says[String(title)];
          const range = `${fromDay}${clock(from)} – ${toDay}${clock(to)}`;
          const label = await page.locator(card).evaluate((el) => {
            const seen: string[] = [];
            const walk = document.createTreeWalker(el.querySelector("small")!, NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) if (!walk.currentNode.parentElement!.closest(".sr-only")) seen.push(walk.currentNode.textContent!);
            const card = el as HTMLElement;
            return { text: seen.join("").trim(), state: card.dataset.state, oneLine: card.dataset.line === "true", half: card.style.getPropertyValue("--lanes") === "2" };
          });
          // A compact card has one line, or half the width, and says only its start, or "now". Every other card says its range.
          const compact = (label.oneLine || label.half) && !label.text.includes("–");
          expect([where, title, compact ? "compact" : "range", label.text]).toEqual([where, title, compact ? "compact" : "range",
            compact ? (label.state === "now" ? "now" : fromDay ? "never" : clock(from)) : range + (label.state === "now" ? " · now" : "")]);
          // Its last digit and its last sign are inside the card and painted.
          const end = compact ? label.text : range;
          expect([where, title, await page.locator(card).evaluate((el, end) => {
            const walk = document.createTreeWalker(el.querySelector("small")!, NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) {
              const text = walk.currentNode as Text;
              const at = text.parentElement!.closest(".sr-only") ? -1 : text.data.indexOf(end);
              if (at < 0) continue;
              const digit = at + end.search(/\d(?=\D*$)/), box = el.getBoundingClientRect();
              return [digit < at ? at : digit, at + end.length - 1].map((i) => {
                const one = document.createRange(); one.setStart(text, i); one.setEnd(text, i + 1);
                const b = one.getBoundingClientRect(), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
                return y < box.bottom - 2 && b.right <= box.right && el.contains(document.elementFromPoint(x, y));
              });
            }
            return "not found";
          }, end)]).toEqual([where, title, [true, true]]);
        }
        const boxes = await page.locator(".rule :is(.rule-item, .rule-more, .rule-free)").evaluateAll((all) => all.map((el) => ({ what: el.textContent, ...el.getBoundingClientRect().toJSON() })));
        for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
          expect([where, a.what, b.what, a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1]).toEqual([where, a.what, b.what, true]);
        await close();
      }))));
    }, 90000);

  const screens = [[320, 400], [320, 568], [390, 844], [1280, 768]] as const;
  for (const no of ["refuse", "stale"] as const) {
    test(`a refused drag is painted above the dock and goes again: ${no}`, async () => {
      await Promise.all(screens.map(async ([width, height]) => {
        const { page, close } = await show({ twice: true, letters: "own", height, more: [["Task", "11:30", 15]] }, width, "reduce");
        const where = [no, width, height];
        if (height === 400) expect(await page.locator("html").evaluate(el => getComputedStyle(el).fontSize)).toBe("32px");
        await block(page, "Task").waitFor();
        await bring(page, "Task", width === 1280 ? 300 : 100);
        await page.evaluate((no) => { (window as Win).state[no] = "validation"; }, no);
        const it = await hand(page, "Task", "finger");
        await it.move(it.y + (width === 1280 ? 170 : 120));
        await it.drop();
        const float = page.locator(".rule-refused");
        await seen(float.getByRole("alert")).toBeVisible();
        await frames(page);
        expect([where, await painted(page, ".rule-refused .rule-word", "words")]).toEqual([where, true]);
        const again = float.getByRole("button", { name: "Reload" });
        if (no === "stale") {
          const reload = (await again.boundingBox())!;
          expect(reload.y + reload.height).toBeLessThanOrEqual((await seenPage(page)).bottom);
          expect([where, await painted(page, ".rule-refused button", "control")]).toEqual([where, true]);
          // The focus is not lost when the word goes.
          if (width !== 390) await again.focus();
        } else await seen(again).toHaveCount(0);
        const pane = await seenPage(page), box = (await float.locator(".rule-word").boundingBox())!;
        expect([where, box.y >= pane.top && box.y + box.height <= pane.bottom]).toEqual([where, true]);
        if (width === 390 && no === "stale") await again.click();
        else {
          await page.clock.runFor(8100);
          await seen(float).toHaveCount(0);
          const upper = page.locator("#flow-error button");
          if (no === "stale") await seen(upper).toBeFocused(); else await upper.focus();
          await frames(page);
          expect([where, "the upper one", await painted(page, "#flow-error button", "control")]).toEqual([where, "the upper one", true]);
          await page.evaluate((no) => { (window as Win).state[no] = undefined; }, no);
          await page.keyboard.press("Enter");
        }
        await seen(page.locator("#flow-error")).toHaveCount(0);
        await block(page, "Task").waitFor();
        await idle(page);
        expect(await page.evaluate(() => (window as Win).row("Task"))).toBe("11:30-11:45");
        await close();
      }));
    }, 60000);

    test(`the time form says its own failure in itself: ${no}`, async () => {
      await Promise.all(screens.map(async ([width, height]) => {
        const { page, button, close } = await show({ twice: true, letters: "own", height, more: crowd }, width, "reduce");
        const where = [no, width, height];
        await block(page, "Task").waitFor();
        await bring(page, "Task", 100);
        await page.evaluate((no) => { (window as Win).state[no] = "validation"; }, no);
        await button("Move Task").focus();
        await page.keyboard.press("Enter");
        const form = page.getByRole("dialog", { name: "Move Task" });
        await form.getByLabel("New start").fill("13:00");
        await page.keyboard.press("Enter");
        const word = form.getByRole("alert");
        await seen(word).toBeVisible();
        await seen(page.locator(".rule-refused")).toHaveCount(0);
        await frames(page);
        expect([where, await painted(page, ".rule-form [role=alert] .rule-word", "words")]).toEqual([where, true]);
        // It stays, and so do the words in the field.
        await page.clock.runFor(9000);
        await seen(word).toBeVisible();
        await seen(form.getByLabel("New start")).toHaveValue("13:00");
        await form.getByLabel("New start").evaluate((el) => el.scrollIntoView({ block: "center" }));
        expect([where, await painted(page, ".rule-form input", "control")]).toEqual([where, true]);
        expect(await word.evaluate((el) => !!(el.compareDocumentPosition(el.closest("form")!.querySelector("button[type=submit]")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
        if (no === "stale") {
          const again = word.getByRole("link", { name: "Reload" });
          await again.scrollIntoViewIfNeeded();
          expect([where, await painted(page, ".rule-form a", "control")]).toEqual([where, true]);
          await again.focus();
          await page.evaluate(() => { (window as Win).state.stale = undefined; });
          await page.keyboard.press("Enter");
          await seen(page.locator("#flow-error")).toHaveCount(0);
          await seen(form).toHaveCount(0);
        } else {
          // A new try takes the word away. Closing does too.
          await page.keyboard.press("Escape");
          await seen(form).toHaveCount(0);
          await button("Move Task").press("Enter");
          await seen(form.getByRole("alert")).toHaveCount(0);
          await page.evaluate(() => { (window as Win).state.refuse = undefined; });
          await form.getByLabel("New start").fill("13:00");
          await form.getByRole("button", { name: "Move time" }).click();
          await seen(form).toHaveCount(0);
        }
        await block(page, "Task").waitFor();
        await idle(page);
        expect([where, await page.evaluate(() => (window as Win).row("Task"))]).toEqual([where, no === "stale" ? "11:30-11:45" : "13:00-13:15"]);
        await close();
      }));
    }, 60000);
  }

  test("every control of Today is reached by the keyboard and seen on a small screen with large letters", async () => {
    const states = [{}, { mood: 1, message: true }, { empty: true }, { message: true, more: crowd }];
    const lost: unknown[] = [];
    await Promise.all(states.flatMap((state) => [400, 568].map(async (height) => {
      const { page, close } = await show({ ...state, twice: true, height, letters: "own" }, 320, "reduce");
      await page.locator(".coach-says").waitFor();
      if ("message" in state) await page.getByText(state.mood ? "The coach left you a message" : "Good morning.").first().waitFor();
      const all = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".content :is(button, input, a[href])")].filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.getAttribute("aria-hidden") !== "true" && !el.matches("[tabindex='-1']")).length);
      const reached = new Set<number>();
      for (let i = 0; i < all + 25; i++) {
        await page.keyboard.press("Tab");
        const at = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          const every = [...document.querySelectorAll<HTMLElement>(".content :is(button, input, a[href])")];
          if (!el.closest(".content") || el.matches(".content")) return null;
          const b = el.getBoundingClientRect(), x = (b.left + b.right) / 2;
          // Of a control that is higher than the page some place is enough.
          const seenAt = [0.5, 0.25, 0.75].some((part) => { const top = document.elementFromPoint(x, b.top + b.height * part); return !!top && (el.contains(top) || top.contains(el)); });
          return { n: every.indexOf(el), name: el.getAttribute("aria-label") ?? el.textContent, seen: seenAt, inside: b.left >= -1 && b.right <= innerWidth + 1 };
        });
        if (!at) { if (reached.size >= all) break; continue; }
        reached.add(at.n);
        if (!at.seen || !at.inside) lost.push([height, JSON.stringify(state).slice(0, 40), at.name, at.seen, at.inside]);
      }
      if (reached.size < all) lost.push([height, JSON.stringify(state).slice(0, 40), `reached ${reached.size} of ${all}`]);
      await close();
    })));
    expect(lost).toEqual([]);
  }, 90000);

  test("a refused move says so above the dock, where the person looks", async () => {
    await Promise.all(([[390, "refuse"], [360, "stale"], [1280, "refuse"], [1280, "stale"]] as const).map(async ([width, no]) => {
      const { page, close } = await show({ twice: width < 720, letters: "own", more: crowd }, width, "reduce");
      await block(page, "Task").waitFor();
      await bring(page, "Task", width === 1280 ? 300 : 85);
      await page.evaluate((no) => { (window as Win).state[no] = "validation"; }, no);
      const it = await hand(page, "Task", "finger");
      await it.move(it.y + 170);
      await it.drop();
      const word = page.getByText(no === "stale" ? "The time changed in another tab. Reload to see the new time." : "Not moved. The new time could not be saved.", { exact: true });
      await seen(word).toBeVisible();
      await frames(page);
      const [box, pane] = [(await word.boundingBox())!, await seenPage(page)];
      expect([width, no, within(box, pane), pane.bottom - box.y - box.height < 60]).toEqual([width, no, true, true]);
      expect(await page.evaluate(() => (window as Win).row("Task"))).toBe("11:30-11:45");
      await close();
    }));
  }, 60000);

  test("the time form opens where it can be reached, also for a card just above the bar", async () => {
    await Promise.all([[390, false], [390, true], [320, false], [1280, false]].map(async ([width, twice]) => {
      const { page, button, close } = await show({ more: crowd, twice }, Number(width));
      await block(page, "Lunch").waitFor();
      for (const y of [90, 400, width === 1280 ? 640 : 700]) {
        await bring(page, "Lunch", y);
        await button("Move Lunch").focus();
        await page.keyboard.press("Enter");
        for (const one of [page.getByLabel("New start"), button("Move time")]) {
          await seen(one).toBeVisible();
          await frames(page);
          expect([width, twice, y, await one.evaluate((el) => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); })]).toEqual([width, twice, y, true]);
        }
        await page.keyboard.press("Escape");
        await seen(button("Move time")).toHaveCount(0);
      }
      await close();
    }));
  }, 60000);

  for (const letters of [...families, "own"])
    test(`a name of up to twelve letters is whole in as many lines as it needs, in ${letters ?? "the page's letters"}`, async () => {
      await Promise.all([320, 390, 1280].flatMap((width) => [true, false].map(async (twice) => {
        const { page, close } = await show({ twice, letters, more: [["Saturday", "15:15", 15], ["WWWWWWWW", "15:30", 15], ["WOWWOMAN", "15:45", 15], ["Go swim PM", "16:00", 15], ["WWWWWWWWWWWW", "16:15", 15], ["Swim", "17:00", 15]] }, width);
        await block(page, "WWWWWWWWWWWW").waitFor();
        const where = [width, twice, letters];
        expect([where, await cut(page, ".rule .rule-item bdi")]).toEqual([where, []]);
        expect([where, await cut(page, ".rule .rule-item small")]).toEqual([where, []]);
        const boxes = await page.locator(".rule :is(.rule-item, .rule-more, .rule-free)").evaluateAll((all) => all.map((el) => ({ what: el.textContent, ...el.getBoundingClientRect().toJSON() })));
        for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
          expect([where, a.what, b.what, a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1]).toEqual([where, a.what, b.what, true]);
        await close();
      })));
    }, 90000);

  for (const letters of [...families, "own"])
    test(`the words of the menu are whole at 200 percent in ${letters ?? "the page's letters"}`, async () => {
      await Promise.all([320, 360, 390, 1280].flatMap((width) => [true, false].map(async (twice) => {
        const { page, close } = await show({ twice, letters }, width);
        await page.locator(".today-three li").first().waitFor();
        const found = await page.evaluate((desk) => {
          const out: unknown[] = [];
          const look = (el: Element, words: string[]) => {
            const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            const size = parseFloat(getComputedStyle(el).fontSize);
            while (walk.nextNode()) for (const word of words) {
              const at = walk.currentNode.textContent!.indexOf(word);
              if (at < 0) continue;
              const range = document.createRange(); range.setStart(walk.currentNode, at); range.setEnd(walk.currentNode, at + word.length);
              const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
              const b = range.getBoundingClientRect(), box = el.closest(".rail, .dock button, .topbar")!.getBoundingClientRect();
              out.push([word, lines, b.left >= box.left - 1 && b.right <= box.right + 1, size]);
            }
          };
          if (desk) look(document.querySelector(".rail .brand")!, ["Tempo Flow"]);
          else {
            for (const el of document.querySelectorAll(".dock button")) look(el, ["Today", "Tasks", "Pages", "Coach"]);
            look([...document.querySelectorAll(".topbar button")].find((el) => el.textContent!.startsWith("More"))!, ["More"]);
          }
          return out;
        }, width === 1280) as [string, number, boolean, number][];
        expect(found.map((f) => f[0])).toEqual(width === 1280 ? ["Tempo Flow"] : ["Today", "Tasks", "Pages", "Coach", "More"]);
        for (const [word, lines, inside, size] of found) {
          expect([width, twice, word, lines, inside]).toEqual([width, twice, word, 1, true]);
          expect(size).toBeGreaterThanOrEqual(11);
          // At the usual size nothing is smaller than it was.
          if (!twice && word !== "More") expect([word, size]).toEqual([word, width === 1280 ? 1.18 * 17 : 16]);
        }
        // Nothing beside the name is pushed under it.
        if (width === 1280) expect(await page.evaluate(() => { const [a, b] = [document.querySelector(".rail .brand")!, document.querySelector(".rail .fold")!].map((el) => el.getBoundingClientRect()); return a.right <= b.left + 1 && b.top < a.bottom; })).toBe(true);
        await close();
      })));
    }, 60000);

  test("at 390 with 200 percent text the profile, the way out and Add task can be reached", async () => {
    await Promise.all([{}, { empty: true }].map(async (options) => {
      const { page, button, close } = await show({ ...options, twice: true }, 390);
      await button("Add task").waitFor();
      for (const name of ["More", "Find", "Profile", /^(Sign out|Exit practice)$/, "Add task"]) {
        const one = button(name).first();
        await one.scrollIntoViewIfNeeded();
        const box = (await one.boundingBox())!;
        expect([String(name), box.x >= 0, box.x + box.width <= 390]).toEqual([String(name), true, true]);
        // Nothing lies on it.
        expect(await one.evaluate((el) => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); })).toBe(true);
      }
      await close();
    }));
  }, 60000);

  test("More marks the place where the person is", async () => {
    await Promise.all([1280, 390].map(async (width) => {
      const { page, button, close } = await show({ path: "/habits" }, width);
      await button("More").first().click();
      const list = page.getByRole("dialog", { name: "More" });
      await seen(list.getByRole("button", { name: "Habits", exact: true })).toHaveAttribute("aria-current", "page");
      await seen(list.locator("[aria-current]")).toHaveCount(1);
      const look = (name: string) => list.getByRole("button", { name, exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor + getComputedStyle(el).fontWeight);
      expect(await look("Habits")).not.toBe(await look("Tasks"));
      await close();
    }));
  }, 60000);
});

describe("Today and the menu are one page", () => {
  for (const [theme, letters] of [["light"], ["dark"], ...families.slice(1).map((family) => ["light", family])])
    test(`the date and the feeling never touch, in ${theme}${letters ? " in " + letters : ""}`, async () => {
      await Promise.all([320, 360, 390, 430, 768, 1280].map(async (width) => {
        const { page, feel, close } = await show({ theme, letters }, width);
        await page.locator(".today-three li").first().waitFor();
        for (const [date, feeling] of [["Wednesday 30 September", null], ["יום רביעי, 30 בספטמבר", null], ["Wednesday 30 September", "Very good"], ["Friday 1 May", "Low"]] as const) {
          if (feeling === "Low") await feel("Good");
          else if (feeling) await feel(feeling);
          const boxes = await page.evaluate((date) => {
            const time = document.querySelector(".page-head time")!;
            time.firstChild!.nodeValue = date;
            const words = document.createRange(); words.selectNodeContents(time);
            const button = document.querySelector(".day-feeling")!.getBoundingClientRect();
            return { lines: [...words.getClientRects()].map((r) => r.toJSON()), button: button.toJSON(), coach: document.querySelector(".coach-says")!.getBoundingClientRect().top, sideways: document.documentElement.scrollWidth - innerWidth };
          }, date);
          for (const line of boxes.lines) {
            const b = boxes.button;
            expect([width, date, line.right <= b.left || b.right <= line.left || line.bottom <= b.top + 1 || b.bottom <= line.top]).toEqual([width, date, true]);
            expect(line.right).toBeLessThanOrEqual(width);
          }
          expect(boxes.button.right).toBeLessThanOrEqual(width);
          expect(boxes.button.bottom).toBeLessThanOrEqual(boxes.coach + 6);
          expect(boxes.sideways).toBe(0);
        }
        await close();
      }));
    }, 90000);

  for (const width of [1280, 1366])
    test(`one paper with one left edge at ${width}, and four sides on the small step`, async () => {
      const { page, close } = await show({}, width);
      await page.locator(".today-day").waitFor();
      const look = () => page.evaluate(() => {
        const main = document.querySelector("main")!;
        const paper = getComputedStyle(main, "::before");
        const box = main.getBoundingClientRect();
        const content = document.querySelector(".content")!;
        const step = getComputedStyle(document.querySelector(".day-start")!);
        return {
          own: getComputedStyle(content, "::before").content,
          paper: { left: box.left + parseFloat(paper.left), top: box.top + parseFloat(paper.top), right: box.right - parseFloat(paper.right), bottom: box.bottom - parseFloat(paper.bottom) },
          content: content.getBoundingClientRect().toJSON(), date: document.querySelector(".page-head time")!.getBoundingClientRect().toJSON(),
          main: document.querySelector(".today-main")!.getBoundingClientRect().toJSON(), day: document.querySelector(".today-day")!.getBoundingClientRect().toJSON(),
          sides: new Set([step.borderTopColor, step.borderRightColor, step.borderBottomColor, step.borderLeftColor]).size, wide: step.borderTopWidth,
        };
      });
      const a = await look();
      expect(a.own).toBe("none");
      expect(a.content.left).toBe(a.paper.left);
      expect(a.content.bottom).toBeCloseTo(a.paper.bottom, 0);
      expect(a.main.right).toBeLessThan(a.paper.right);
      expect(a.day.left).toBeGreaterThan(a.paper.right);
      expect(a.day.top).toBeCloseTo(a.paper.top, 0);
      expect(a.day.bottom).toBeLessThanOrEqual(a.paper.bottom + 1);
      expect([a.sides, a.wide]).toEqual([1, "1px"]);
      // As much room above the first words as on Tasks.
      const room = a.date.top - a.paper.top;
      await page.evaluate(() => (window as Win).go("/tasks"));
      await page.locator("[data-screen=tasks] fieldset").waitFor();
      const tasks = await page.evaluate(() => {
        const main = document.querySelector("main")!;
        return document.querySelector(".page-head")!.getBoundingClientRect().top - main.getBoundingClientRect().top - parseFloat(getComputedStyle(main, "::before").top);
      });
      expect(Math.abs(room - tasks)).toBeLessThanOrEqual(8);
      await close();
    }, 60000);

  test("with the coach beside it the day goes under the three things, in parts", async () => {
    const { page, button, close } = await show({}, 1280);
    await seen(page.locator(".rule-day")).toHaveAttribute("data-parts", "false");
    await button("Coach panel").click();
    await seen(page.locator(".rule-day")).toHaveAttribute("data-parts", "true");
    await seen(page.locator(".rule-part h3").first()).toBeVisible();
    const [main, day] = [(await page.locator(".today-main").boundingBox())!, (await page.locator(".today-day").boundingBox())!];
    expect(day.y).toBeGreaterThan(main.y + main.height - 1);
    await button("Close coach").click();
    await seen(page.locator(".rule-day")).toHaveAttribute("data-parts", "false");
    await close();
  }, 60000);

  test("a broken answer later leaves the Habits screen as it was", async () => {
    const { page, close } = await show({ path: "/habits" }, 390);
    await seen(page.locator(".habit-row").first()).toBeVisible();
    await page.evaluate(() => { const ask = window.fetch; window.fetch = (async (u: string, i: RequestInit) => String(u).endsWith("/habits") ? Response.json({ day: "2026-12-27", items: [], removed: [null], blocks: [] }) : ask(u, i)) as typeof fetch; window.dispatchEvent(new Event("focus")); });
    await seen(page.getByRole("alert")).toContainText("Could not load habits.");
    await seen(page.locator(".habit-row").first()).toBeVisible();
    await close();
  }, 60000);

  for (const path of ["/habits", "/today"])
    test(`a block without a real title is refused on ${path}, and Reload brings the good answer`, async () => {
      await Promise.all(["missing", "object", "number id", "removed", "item", "no day", "after", "part", "history"].map(async (how) => {
        const { page, button, close } = await show({ path }, 390);
        const walk = page.locator(".habit-row").filter({ hasText: "Walk" });
        await seen(walk).toHaveCount(1);
        await page.evaluate((how) => {
          const ask = window.fetch;
          (window as Win).good = () => { window.fetch = ask; };
          window.fetch = (async (u: string, i: RequestInit) => {
            const answer = await ask(u, i);
            if (!String(u).endsWith("/habits")) return answer;
            const all = await answer.json();
            if (how === "no day") return Response.json({ items: [], removed: [], blocks: [] });
            if (how === "after") return Response.json({ ...all, items: [{ ...all.items[0], after: {} }] });
            if (how === "part") return Response.json({ ...all, items: [{ ...all.items[0], part: "bad" }] });
            if (how === "history") return Response.json({ ...all, items: [{ ...all.items[0], name: "Swim", history: [] }] });
            if (how === "missing") return Response.json({ ...all, items: [], blocks: [{ id: "b" }] });
            if (how === "object") return Response.json({ ...all, blocks: [{ id: "b", title: {} }] });
            if (how === "number id") return Response.json({ ...all, blocks: [{ id: 7, title: "Lunch" }] });
            if (how === "removed") return Response.json({ ...all, removed: [{ id: {}, name: "Read", version: 1, remaining: 1000 }] });
            return Response.json({ ...all, items: [{ ...all.items[0], id: 7 }] });
          }) as typeof fetch;
          window.dispatchEvent(new Event("focus"));
        }, how);
        const word = page.getByRole("alert").filter({ hasText: "Could not load habits." });
        await seen(word, how).toBeVisible();
        await seen(walk).toHaveCount(1);
        if (path === "/habits") {
          await button("+ New").click();
          await seen(page.getByRole("dialog", { name: "New habit" })).toBeVisible();
          await page.keyboard.press("Escape");
        }
        await page.evaluate(() => (window as Win).good());
        await word.getByRole("button", { name: "Reload" }).click();
        await seen(word).toHaveCount(0);
        await seen(walk).toHaveCount(1);
        await close();
      }));
    }, 60000);

  test("a broken answer about habits or messages takes nothing else away", async () => {
    await Promise.all([{ habits: {} }, { habits: { items: [{ id: "h", name: "Walk" }], removed: [], day: "x" } }, { habits: [] }, { habits: { items: [], removed: [null], blocks: [], day: "2026-12-27" } }, { reach: [null] }].map(async (broken) => {
      const { page, close } = await show(broken, 390);
      await seen(page.locator(".today-three > .today-list > li")).toHaveCount(3);
      await seen(page.locator(".today-day")).toBeVisible();
      await seen(page.getByRole("heading", { name: "Habits" })).toBeVisible();
      await seen(page.locator(".today-rest").getByRole("alert")).toContainText("habits" in broken ? /habits/ : /messages/);
      await close();
    }));
  }, 60000);
});

test("help panel before asking for a step on Today", async () => {
  const failures = [];
  for (const title of ["I want to die", "I took too many pills", "I swallowed the whole box", "אני חושב שלקחתי יותר מדי כדורים", "אני חושבת שבלעתי את כל הקופסה", ...helpPhrases]) {
    const { page, button, close } = await show({ only: [title] });
    await button("I'm stuck").click();
    const calls = await page.evaluate(() => (window as Win).log.filter((s: string) => s === "coach:stuck"));
    const panel = page.getByRole("alert").filter({ hasText: "Help is available" });
    if (calls.length || !await panel.count()) failures.push([title, calls]);
    else {
      await seen(panel.locator("a").first()).toHaveAttribute("href", "tel:101");
      await panel.getByText("Close").click();
      await seen(button("I'm stuck")).toBeVisible();
      await seen(button("I'm stuck")).toBeFocused();
    }
    await close();
  }
  expect(failures).toEqual([]);
}, 60000);

test("round three Today leaves room and bus numbers as text", async () => {
  const { page, button, close } = await show({ stepReply: roomNumbers });
  try {
    await button("I'm stuck").click();
    await seen(page.locator(".day-start")).toContainText(roomNumbers);
    await seen(page.locator('.day-start a[href^="tel:"]')).toHaveCount(0);
  } finally { await close(); }
}, 30000);

test("ProposalCard refusal never flashes Saved in the workspace", async () => {
  await Promise.all([false, true].map(async omit => {
    const { page, close, ready } = await show({ refusal: LINES.noPlan[0] });
    try {
      const card = page.locator('[data-component=ProposalCard][aria-label="Tape"]');
      await card.waitFor();
      await page.evaluate(omit => {
        (window as Win).state.omitRefused = omit;
        new MutationObserver(() => {
          if (document.querySelector("output.saved")) document.body.dataset.sawSaved = "yes";
        }).observe(document.body, { childList: true, subtree: true });
      }, omit);
      await card.getByRole("button", { name: "Accept", exact: true }).click();
      await ready();
      await seen(page.getByRole("heading", { name: "Fresh idea" })).toBeVisible();
      const calls = await page.evaluate(() => (window as Win).log);
      expect(calls.filter((op: string) => op === "today:proposals.accept")).toHaveLength(1);
      expect(calls.lastIndexOf("today:proposals.list")).toBeGreaterThan(calls.indexOf("today:proposals.accept"));
      await seen(card.getByText(LINES.noPlan[0], { exact: true })).toBeVisible();
      await seen(card.locator("output")).toHaveText("Not saved");
      expect(await page.locator("body").getAttribute("data-saw-saved")).toBeNull();
    } finally { await close(); }
  }));
}, 30000);

for (const [width, twice] of [[320, false], [320, true], [390, false], [390, true]] as const) {
  for (const dir of ["ltr", "rtl"]) {
    test(`Tasks keeps each view in the row at ${width} ${twice ? 200 : 100}% ${dir}`, async () => {
      const { page, close } = await show({ path: "/tasks", letters: "own", twice }, width);
      const row = page.locator(".segmented");
      const buttons = row.getByRole("button");
      const views = [routes.tasks, routes.priority, routes.energy, routes.checklists, routes.projects];
      async function prepare() {
        await seen(buttons).toHaveCount(5);
        if (dir === "rtl") {
          await row.evaluate((el, names) => {
            el.closest(".tf")!.setAttribute("dir", "rtl");
            el.querySelectorAll("button").forEach((button, i) => { button.textContent = names[i]; });
          }, views.map(r => r.he));
        }
      }
      async function inside(index: number) {
        await page.waitForFunction(i => {
          const row = document.querySelector(".segmented")!;
          const box = row.getBoundingClientRect();
          const tab = row.querySelectorAll("button")[i].getBoundingClientRect();
          if (tab.width > box.width) {
            const start = getComputedStyle(row).direction === "rtl" ? "right" : "left";
            return Math.abs(tab[start] - box[start]) <= 1;
          }
          return tab.left >= box.left - 1 && tab.right <= box.right + 1;
        }, index, { timeout: 2000 });
        expect(await page.evaluate(() => [document.documentElement.scrollWidth, scrollX, document.querySelector(".content")!.scrollLeft])).toEqual([width, 0, 0]);
      }
      try {
        await prepare();
        const boxes = await buttons.evaluateAll(all => all.map(el => el.getBoundingClientRect().toJSON()));
        expect(boxes.map(b => b.top)).toEqual(boxes.map(() => boxes[0].top));
        expect(boxes.every(b => b.height >= 44)).toBe(true);
        expect(boxes[0].left > boxes[4].left).toBe(dir === "rtl");
        await page.mouse.click(boxes[0].x + boxes[0].width / 2, boxes[0].y + boxes[0].height / 2);
        await inside(0);
        for (const [step, i] of [1, 2, 3, 4, 3, 2, 1, 0].entries()) {
          await page.keyboard.press(step < 4 ? "Tab" : "Shift+Tab");
          await seen(buttons.nth(i)).toBeFocused();
          await inside(i);
        }
        for (const i of [3, 2, 1, 0]) {
          await page.evaluate(path => (window as Win).go(path), views[i].path);
          await seen(buttons.nth(i)).toHaveAttribute("aria-current", "page");
          await prepare();
          await inside(i);
        }
        // Press the exposed end of an oversized tab, without any test-driven scrolling.
        await buttons.nth(1).evaluate(el => { el.style.minWidth = "120%"; });
        const edge = (await row.boundingBox())!;
        const wide = (await buttons.nth(1).boundingBox())!;
        expect(wide.width).toBeGreaterThan(edge.width);
        const x = dir === "rtl" ? wide.x + wide.width - 8 : wide.x + 8;
        await page.mouse.click(x, wide.y + wide.height / 2);
        await seen(buttons.nth(1)).toBeFocused();
        await inside(1);
      } finally { await close(); }
    }, 45000);
  }
}

test("Tasks gives Quick add a full title row at 320 with tomorrow selected", async () => {
  const { page, close } = await show({ path: "/tasks", letters: "own" }, 320);
  try {
    const form = page.locator("form.quick-add");
    const date = form.locator("input[name=do]");
    await date.fill(shift(day, 1));
    const title = (await form.locator("input[name=task]").boundingBox())!;
    expect(title.width).toBeGreaterThanOrEqual((await form.boundingBox())!.width - 1);
    expect(title.y + title.height).toBeLessThanOrEqual((await date.boundingBox())!.y);
  } finally { await close(); }
}, 30000);

test("Next small step and board text and controls sit inside the card", async () => {
  for (const width of [390, 1280]) {
    const { page, close } = await show({ path: "/projects/kitchen", mock: true }, width);
    try {
      const card = page.locator(".projects-card");
      await card.first().waitFor();
      await page.getByRole("tab", { name: "Board" }).click();
      await seen(card).toHaveCount(2);
      for (const one of await card.all()) {
        const inset = await one.evaluate(el => {
          const box = el.getBoundingClientRect();
          return Math.min(...Array.from(el.querySelectorAll("bdi, button"), child => {
            const b = child.getBoundingClientRect();
            return Math.min(b.left - box.left, box.right - b.right, b.top - box.top, box.bottom - b.bottom);
          }));
        });
        expect(inset).toBeGreaterThanOrEqual(16);
      }
    } finally { await close(); }
  }
}, 45000);

test("the morning card and From the coach preserve titles and unstructured times", async () => {
  const body = "One thing for today: “Call at 14:30, then write at 15:30” at 07:31. Shall we start there?";
  const item = { kind: "morning", body, sentAt: Date.parse("2026-12-27T07:31:00+02:00") };
  const { page, close } = await show({ reach: [item, { ...item, state: "opened" }], locale: "en-US", mood: null }, 390);
  try {
    await seen(page.locator(".reach-said")).toHaveText(body);
    await page.evaluate(() => (window as Win).go("/notifications"));
    await seen(page.locator(".reach-list .reach-said")).toHaveText(body);
    await seen(page.locator(".reach-list small")).toContainText("7:31 AM");
  } finally { await close(); }
}, 45000);
