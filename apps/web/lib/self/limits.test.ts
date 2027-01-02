// Two limits of the self area: the pause between planned things, and names that are cut.
import { expect, test } from "bun:test";
import { type Given, readPlan } from "./plan";
import { reviewWords } from "./review";
import { readSkill } from "./split";

const given = {
  day: { plan: { date: "2026-12-28", timezone: "UTC", mood: null }, events: [], blocks: [], tasks: [], load: { minutes: 0, limit: 240 } },
  tasks: [], memories: [], skills: [], words: null, dial: "", text: "", retired: [], now: Date.parse("2026-12-28T08:00:00Z"),
} as unknown as Given;
const plan = (...starts: [string, number][]) => readPlan(JSON.stringify({ items: starts.map(([start, minutes], i) => ({ title: `Thing ${i}`, start, minutes })) }), given);

test("five minutes stay free between two planned things, in any order", () => {
  expect(plan(["14:30", 25], ["15:00", 10])).toMatchObject({ items: [{}, {}], problems: [] });
  expect(plan(["15:00", 10], ["14:30", 25])).toMatchObject({ items: [{}, {}], problems: [] });
  for (const close of [plan(["14:30", 25], ["14:55", 10]), plan(["14:55", 10], ["14:30", 25]), plan(["14:30", 25], ["14:59", 10]), plan(["14:30", 25], ["14:40", 5])]) {
    expect(close.items).toHaveLength(1);
    expect(close.problems).toHaveLength(1);
  }
});
test("a name and a description are cut between characters, never inside one", () => {
  const skill = readSkill(`---\nname: ${"a".repeat(99)}😀b\ndescription: ${"c".repeat(1499)}😀d\n---\nBody`, "x.md");
  if (typeof skill === "string") throw Error(skill);
  expect([skill.name, skill.description]).toEqual([`${"a".repeat(99)}😀`, `${"c".repeat(1499)}😀`]);
  expect(readSkill(`---\nname: ${"a".repeat(150)}\ndescription: d\n---\nBody`, "x.md")).toMatchObject({ name: "a".repeat(100) });
});

test("word limits count the unquoted name in whole characters", () => {
  for (const word of ["a".repeat(59), "😀".repeat(60)]) {
    expect(reviewWords(`“${word}” = garden`, "other")[0]).toMatchObject({ selected: true, word: { word, meaning: "garden" } });
  }
  expect(reviewWords(`${"😀".repeat(61)} = garden`, "other")[0]).toMatchObject({ selected: false, note: "too long" });
});

test("skill bodies allow exactly 60,000 whole characters", () => {
  const body = "😀".repeat(60_000);
  expect(typeof readSkill(body, "garden.md")).toBe("object");
  expect(readSkill(body + "x", "garden.md")).toContain("too long");
});

test("long rules with arrows or equals signs stay selected as rules", () => {
  const start = "When you write steps for me in the morning, please put them in one line";
  const rules = [start + " with arrows like wake up → tea → desk", start + " and explain what a == b means in plain words"];
  expect(reviewWords(rules.join("\n"), "other").map(({ selected, word }) => ({ selected, word })))
    .toEqual(rules.map(meaning => ({ selected: true, word: { word: null, meaning } })));
});
