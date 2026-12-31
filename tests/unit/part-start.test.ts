import { expect, test } from "bun:test";
import {
  answer,
  contract,
  included,
  lengths,
  offer,
  pending,
  questions,
  type Sheet,
  standard,
  valid,
} from "../../apps/web/lib/parts/start/model";
import { start } from "../../apps/web/lib/server/ops/parts/start";
const initial: Sheet = { length: "1 minute", answers: {} };
test("one road with three stops and no repeat", () => {
  let sheet = initial;
  expect(lengths.map((l) => included(l).length)).toEqual([3, 10, 18]);
  for (const length of lengths) {
    sheet = { ...sheet, length };
    expect(pending(sheet).every(([level]) => level === length)).toBe(true);
    for (const [, key] of pending(sheet))
      sheet = answer(sheet, key, key === "task" ? "Write a note" : null);
    expect(valid(sheet)).toBe(true);
    expect(pending(sheet)).toHaveLength(0);
  }
  expect(new Set(questions.map((q) => q[1])).size).toBe(18);
  expect(answer(sheet, "task", null).answers.small).toBeUndefined();
  expect(sheet.answers.task).toBe("Write a note");
  expect(contract(sheet)).toMatchObject({
    "LOOK-SIZE": 18,
    "AI-ALL-TONE": 5,
    "MODE-LEVEL": "simple",
    "REM-QUIETFROM": "22:00",
    "REM-QUIETTO": "07:00",
    "GAME-ON": "off",
    "DAY-TOP": "3",
    "FOCUS-LEN": "15 minutes",
    "AI-FIRST-ON": "off",
  });
  expect(contract(sheet)["AI-ALL-READ"]).not.toContain("journal");
  expect(contract(sheet)["ROOM-KIND"]).toBeUndefined();
  expect(Object.keys(contract(answer(sheet, "small", "Smaller"), true))).toHaveLength(33);
});
test("all presented choices validate and sensitive defaults stay off", () => {
  for (const [, key, , , choices] of questions) {
    for (const choice of [...choices, standard[key]].filter(Boolean))
      expect(valid(answer(initial, key, choice))).toBe(true);
  }
  expect(contract(answer(initial, "skills", "Bring my own report"))).toMatchObject({
    "ASSESS-SHARE": "off",
    "AI-SKILL-ON": "off",
    "SKILLS-LIST": "off",
  });
  expect(contract(answer(initial, "tone", "Gentle"))["AI-ALL-TONE"]).toBe(2);
  expect(contract(answer(initial, "tone", "Direct"))["AI-ALL-TONE"]).toBe(8);
});
test("an invitation waits for an answer today, never on another day or in quiet hours", () => {
  const day = "2027-01-03";
  const { visits } = offer({}, day, 700, null);
  const waiting = { ...visits, open: day };
  expect(offer(waiting, day, 701, null).show).toBe(true);
  expect(offer(waiting, day, 1330, null).show).toBe(false);
  expect(offer(waiting, day, 701, null, true).show).toBe(false);
  expect(offer({ ...waiting, no: 2 }, day, 701, null).show).toBe(false);
  expect(offer(waiting, "2027-01-04", 701, null).show).toBe(false);
});
test("a medicine stays one task, in English and Hebrew, whatever the browser asks for", async () => {
  const sent = async (task: string, small: string) => {
    let steps: unknown;
    await start({
      u: "a",
      op: "save",
      input: {
        account: "a",
        day: "2027-01-02",
        revision: 0,
        sheet: { length: "5 minutes", answers: { task, small } },
      },
      db: async (_, { a }) => {
        steps = (a as { steps: unknown }).steps;
        return { revision: 1 };
      },
    });
    return steps;
  };
  const asked = (sheet: Sheet) => pending(sheet).some(([, key]) => key === "small");
  const five: Sheet = { length: "5 minutes", answers: {} };
  const small = answer(answer(five, "task", "Water the plants"), "small", "Yes");
  for (const task of ["Take my Ritalin", "לקחת ריטלין"]) {
    expect(asked(answer(five, "task", task))).toBe(false);
    // Changing the task into a medicine forgets the earlier yes. Changing it back asks again.
    const changed = answer(small, "task", task);
    expect(changed.answers.small).toBeUndefined();
    expect(asked(answer(changed, "task", "Water the plants"))).toBe(true);
    for (const size of ["Yes", "Smaller"]) expect(await sent(task, size)).toEqual([]);
    // An older sheet can still hold both.
    expect(contract({ ...five, answers: { task, small: "Smaller" } })).not.toHaveProperty("SMALL-SIZE");
  }
  for (const task of ["Water the plants", "להשקות את העציצים"]) {
    expect(asked(answer(five, "task", task))).toBe(true);
    for (const size of ["Yes", "Smaller"]) expect(await sent(task, size)).toHaveLength(3);
    expect(contract({ ...five, answers: { task, small: "Smaller" } })).toHaveProperty("SMALL-SIZE", 5);
  }
});
test("words stay intact, no unrecognized keys", () => {
  const text = "  שלום\nlines 🌱 ";
  const draft = { ...initial, draft: { key: "task" as const, text } };
  expect(valid(draft)).toBe(true);
  expect(answer(draft, "task", text)).toEqual({ ...initial, answers: { task: text } });
  for (const bad of [
    { user_id: "other" },
    { name: " " },
    { people: 3 },
    { task: "x".repeat(241) },
    { task: "\0" },
    { tone: "9" },
  ])
    expect(valid({ ...initial, answers: bad })).toBe(false);
});
test("quiet, hard and rest days, two refusals and repeat visits", () => {
  const day = "2027-01-03";
  expect(offer({}, day, 130, null).show).toBe(false);
  expect(offer({}, day, 700, null, true).show).toBe(false);
  expect(offer({ no: 2 }, day, 700, null).show).toBe(false);
  const first = offer({}, day, 700, null);
  expect(first.show).toBe(true);
  expect(offer(first.visits, day, 700, null).show).toBe(false);
  expect(
    offer({ count: 2 }, day, 700, { ...initial, answers: { look: null, tone: null, task: null } })
      .show
  ).toBe(true);
});
test("stale identity, bad shape, revision and clear crisis checked before SQL", async () => {
  const calls: unknown[] = [];
  const request = (input: Record<string, unknown>) =>
    start({
      u: "a",
      op: "save",
      input: { account: "a", day: "2027-01-02", revision: 0, sheet: initial, ...input },
      db: async (name, args) => {
        calls.push([name, args]);
        return { revision: 1 };
      },
    });
  for (const bad of [
    { account: "b" },
    { revision: -1 },
    { sheet: { ...initial, owner: "b" } },
    { sheet: { ...initial, answers: { task: "I want to kill myself" } } },
    { sheet: { ...initial, draft: { key: "task", text: "I want to kill myself" } } },
  ])
    await expect(request(bad)).rejects.toBeDefined();
  expect(calls).toHaveLength(0);
  await request({ u: "b" });
  expect(calls[0]).toMatchObject([
    "flow_start",
    { u: "a", op: "save", a: { revision: 0, sheet: initial } },
  ]);
});
test("a custom quiet interval from Settings survives review and resume", () => {
  const saved = answer(initial, "quiet", "20:00 – 09:30");
  expect(valid(saved)).toBe(true);
  expect(contract(saved)).toMatchObject({ "REM-QUIETFROM": "20:00", "REM-QUIETTO": "09:30" });
  for (const bad of ["24:00 – 09:30", "20:00 – 09:60", "20:00 – 20:00"])
    expect(valid(answer(initial, "quiet", bad))).toBe(false);
});
