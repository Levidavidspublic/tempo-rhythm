import { play } from "../../apps/web/lib/server/ops/parts/play";
import { expect, test } from "bun:test";
import { command, decode, empty, kinds, type Book } from "../../apps/web/lib/parts/play/book";
import {
  award,
  eligible,
  example,
  quests,
  reconcile,
  trail,
} from "../../apps/web/lib/parts/play/trail";

const day = example.day;
const enabled: Book = { ...empty, settings: { ...empty.settings, on: true }, started: day };
const task = example.tasks[0];
const done = { ...task, status: "done" as const, completedAt: Date.parse(day) };
test("GAME-01 default off, explicit choices and no team fields", () => {
  expect(empty.settings.on).toBeFalse();
  expect(empty.settings.count).toEqual(["step", "done", "pause", "rest"]);
  expect(empty.settings.stop).toBe(5);
  expect(command.safeParse({ op: "read", u: "other" }).success).toBeFalse();
  expect(
    command.safeParse({ op: "save", version: 1, data: { ...empty, team: true } }).success
  ).toBeFalse();
  expect(() => decode({ version: 1 })).toThrow();
  expect(reconcile(empty, { ...example, tasks: [done] })).toBe(empty);
});
test("first step moves once, thirty days away lose nothing, less or off stays private", () => {
  const step = { kind: "step" as const, id: "step:example", day };
  const b = award(enabled, step);
  expect(award(b, step)).toBe(b);
  expect(trail(b, "2027-01-28")).toMatchObject({ position: 1, review: true, stop: false });
  expect(trail({ ...b, settings: empty.settings }, day).away).toBeTrue();
  expect(trail({ ...b, quiet: day }, day).away).toBeTrue();
  expect(trail({ ...b, quiet: day }, "2026-12-30").away).toBeFalse();
});
test("untick hides and retick restores a single dated stamp with its word", () => {
  const life = { ...example, tasks: [done, done] };
  const b = reconcile(enabled, life);
  expect(b.stamps).toHaveLength(1);
  b.stamps[0].word = "basil";
  const undo = reconcile(b, example);
  expect(trail(undo, day).all).toHaveLength(0);
  expect(trail(reconcile(undo, life), day).all).toEqual(b.stamps);
});
test("personal health, money and crisis do not enter quests or stamps", () => {
  for (const title of [
    "My mood",
    "Take medicine",
    "Take my pills",
    "Weight",
    "Food",
    "Sleep",
    "Pay rent",
    "I want to kill myself",
    "לקחת תרופה",
    "מצב רוח",
  ]) {
    expect(eligible(title)).toBeFalse();
    expect(quests({ ...example, tasks: [{ ...task, title }] })).toHaveLength(0);
    expect(reconcile(enabled, { ...example, tasks: [{ ...done, title }] }).stamps).toHaveLength(0);
  }
  expect(quests(example)).toHaveLength(1);
});
test("three, five or eight, and planned rest stops the road", () => {
  const tasks = Array.from({ length: 10 }, (_, i) => ({ ...done, _id: String(i) }));
  for (const stop of [3, 5, 8] as const) {
    const b = reconcile(
      { ...enabled, settings: { ...enabled.settings, stop } },
      { ...example, tasks }
    );
    expect(trail(b, day).today).toHaveLength(stop);
    expect(trail(b, day).stop).toBeTrue();
  }
  const b = reconcile({ ...enabled, rest: day }, { ...example, tasks });
  expect(b.stamps.map((s) => s.kind)).toEqual(["rest"]);
  expect(reconcile(b, example)).toBe(b);
});
test("a minute and an hour give the same one stamp, only by choice", () => {
  const b = { ...enabled, settings: { ...enabled.settings, count: [...kinds] } };
  for (const durationMs of [59999, 60000, 3600000]) {
    const f = {
      _id: "f",
      label: null,
      taskId: null,
      createdAt: 1,
      updatedAt: 1,
      startedAtMs: Date.parse(day),
      durationMs,
    };
    const life = { ...example, focus: [f, f] };
    expect(reconcile(b, life).stamps).toHaveLength(durationMs < 60000 ? 0 : 1);
    expect(reconcile(enabled, life)).toBe(enabled);
  }
});
test("returning after a month preserves dated facts, never counts days away", () => {
  const b = { ...enabled, since: Date.parse(day), rest: "2027-01-03" };
  const life = { ...example, day: "2027-01-28", tasks: [done] };
  const back = reconcile(b, life);
  expect(activeDays(back)).toEqual([day, "2027-01-03"]);
  expect(reconcile(back, life)).toBe(back);
  expect(activeDays(reconcile({ ...b, quiet: day }, life))).toEqual(["2027-01-03"]);
  function activeDays(book: Book) {
    return trail(book, life.day)
      .all.map((s) => s.day)
      .sort();
  }
});
test("one check per habit and date, removal and restoration", () => {
  const b = { ...enabled, settings: { ...enabled.settings, count: [...kinds] } };
  const habit = {
    _id: "h",
    name: "Water plants",
    createdAt: 1,
    updatedAt: 1,
    cadence: "daily" as const,
  };
  const check = {
    _id: "c",
    habitId: "h",
    localDate: day,
    source: "today" as const,
    checkedAt: Date.parse(day),
    createdAt: 1,
    updatedAt: 1,
  };
  const life = { ...example, checks: [check, check], habits: [habit] };
  const once = reconcile(b, life);
  expect(once.stamps).toHaveLength(1);
  once.stamps[0].word = "Basil";
  expect(reconcile(once, example)).toBe(once);
  expect(reconcile(once, { ...life, habits: [] })).toBe(once);
  expect(reconcile(once, { ...life, habits: [{ ...habit, name: "Lunch" }] })).toBe(once);
  const none = reconcile(once, { ...life, checks: [] });
  expect(trail(none, day).all).toHaveLength(0);
  expect(reconcile(none, life)).toEqual(once);
  expect(reconcile(b, { ...life, habits: [{ ...habit, name: "My mood" }] })).toBe(b);
});
test("a whole road can be kept and a new one started without deleting stamps", () => {
  const b = {
    ...enabled,
    stamps: Array.from({ length: 30 }, (_, i) => ({
      id: "step:" + i,
      kind: "step" as const,
      day: new Date(Date.parse(day) + i * 86400000).toISOString().slice(0, 10),
    })),
  };
  expect(trail(b, day).position).toBe(30);
  expect(trail({ ...b, start: 30 }, day).position).toBe(0);
  expect(b.stamps).toHaveLength(30);
});

test("renaming a task keeps its completion, step and focus without awarding private topics", () => {
  const b = { ...enabled, settings: { ...enabled.settings, count: [...kinds] } };
  const id = task._id;
  const first = award(b, { id: "step:" + id, kind: "step", day, word: "Basil" });
  const focus = [
    {
      _id: "f",
      taskId: id,
      label: null,
      createdAt: 1,
      updatedAt: 1,
      startedAtMs: Date.parse(day),
      durationMs: 60000,
    },
  ];
  const earned = reconcile(first, { ...example, tasks: [done], focus });
  expect(trail(earned, day).position).toBe(3);
  const renamed = { ...done, title: "Water the basil, then lunch" };
  const life = { ...example, tasks: [renamed], focus };
  expect(reconcile(earned, life)).toBe(earned);
  expect(reconcile(earned, { ...life, tasks: [] })).toBe(earned);
  expect(reconcile(b, life)).toBe(b);
  expect(
    trail(reconcile(earned, { ...life, tasks: [{ ...renamed, status: "todo" }] }), day).position
  ).toBe(2);
});
test("stamp saves accept ambiguous words but never send clear crisis text to SQL", async () => {
  let writes = 0;
  const save = (word: string) => {
    const data = award(enabled, { id: "step:example", kind: "step", day, word });
    return play({
      u: "me",
      op: "save",
      input: { expectedUser: "me", version: 1, data },
      db: async () => {
        writes++;
        return { version: 2, data };
      },
    });
  };
  await expect(save("I want to kill myself")).rejects.toThrow();
  expect(writes).toBe(0);
  for (const word of ["Romeo dies", "Die Katze", "to die for"]) await save(word);
  expect(writes).toBe(3);
});
