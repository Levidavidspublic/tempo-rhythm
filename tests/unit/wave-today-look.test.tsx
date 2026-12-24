// The look of Today: the coach's word, three things, one small step and the wooden rule.
import { describe, expect, test } from "bun:test";
import { coachWord, type WordInput } from "../../apps/web/components/today/coach-word";
import { ruleDay, type RuleItem } from "../../apps/web/components/today/rule";
import { threeThings } from "../../apps/web/components/today/three";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";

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
      expect(parts.flatMap((p) => p.placed)).toHaveLength(list.length);
      for (const part of parts) {
        const boxes = [
          ...part.placed.map((p) => ({ x: p.lane / p.lanes, w: 1 / p.lanes, y: p.top, h: p.height })),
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
        for (const p of part.placed) {
          expect(p.from).toBeCloseTo(((p.start - part.start) / HOUR) * part.scale);
          expect(p.long).toBeCloseTo(((p.end - p.start) / HOUR) * part.scale);
        }
      }
    }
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
    // A part of the day that is over is not drawn again.
    expect(rule([], at("19:10"), { inParts: true }).parts.map((p) => p.name)).toEqual(["Evening"]);
    // Something that runs past noon stays whole, in the part where it starts.
    const over = rule([item("long", "11:30", "13:30")], at("10:12"), { inParts: true }).parts;
    expect(over.map((p) => p.placed.length)).toEqual([1, 0, 0]);
    expect(over[1].start).toBe(at("14:00"));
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
    now: at("10:12"), time: (ms) => cal.time(ms), small: false, mood: null, allDone: false,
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
    ["all done", { allDone: true, next: undefined }, /finished your three things.*because/],
    ["the timer", { focused: true }, /are on “Send Maya the invoice” now/],
    ["nothing", { next: undefined }, /What’s one small step\?/],
  ];
  for (const [name, more, expected] of scenes)
    test(name, () => {
      const word = say(more);
      expect(word).toMatch(expected);
      expect(word.split(/(?<=[.?!])\s+/).length).toBeLessThanOrEqual(2);
      expect(word).not.toMatch(/overdue|\blate\b|behind|fail|should have|must/i);
    });
  test("each reason comes from what is known, and a long title is cut at a whole sign", () => {
    const why = (next: object) => say({ next: { ...base.next!, ...next } });
    expect(why({ status: "in_progress" })).toContain("because you already began it");
    expect(why({ dueAt: at("14:00"), timed: true })).toContain("because it is due by 14:00");
    expect(why({ picked: true })).toContain("because you picked it for today");
    expect(why({ priority: "high" })).toContain("because it matters most on your list");
    expect(why({ minutes: 10 })).toContain("because it is short");
    expect(why({})).toContain("because it is first on your list");
    expect(why({ title: "🙂".repeat(100) })).toContain("🙂".repeat(59) + "…");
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
