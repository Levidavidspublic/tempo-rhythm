import { expect, test } from "bun:test";
import { replan, reviewRows, splitRow, joinRow, readParts, readRows, planItems } from "./task-review";
import { calendar } from "../../lib/insforge/flow/dates";

const day = "2030-01-02";
test("only explicit line breaks and list marks define tasks", () => {
  const list = reviewRows(" 1. call and check\r\n\r\n- 2 rolls\r3) 2 kilos\n• 2.5 mg\n40 kg; 14 kg", day);
  expect(list.map(row => row.title)).toEqual(["call and check", "2 rolls", "2 kilos", "2.5 mg", "40 kg; 14 kg"]);
  expect(new Set(list.map(row => row.id)).size).toBe(5);
  expect(reviewRows("a and b ".repeat(100), day)).toHaveLength(1);
  expect(reviewRows("-2 °C\n2.5\n2026-01-01\n-\n14", day).map(r => r.title))
    .toEqual(["-2 °C", "2.5", "2026-01-01", "-", "14"]);
});

test("split at the caret and join preserve words, day and minutes", () => {
  const rows = reviewRows("one and two\nthree", day);
  rows[0].minutes = "14";
  rows[1].decision = "drop";
  const parts = splitRow(rows, 0, 4);
  expect(parts.map(row => row.title)).toEqual(["one", "and two", "three"]);
  expect(parts[1].minutes).toBe("14");
  expect(joinRow(parts, 0)[0].title).toBe("one and two");
  expect(readRows(JSON.stringify(parts))).toEqual(parts);
  expect(readRows("[{}]")).toBeNull();
  expect(planItems(parts, calendar("UTC"))).toEqual(parts.slice(0, 2).map(({ id, title }) => ({
    id, title, timeEstimate: 14, ...calendar("UTC").onlyDay(day),
  })));
});

test("readback keeps each number together and names the digits", () => {
  expect(readParts("14, 40 and 2.5").filter(p => p.number).map(p => p.words))
    .toEqual(["14, one four", "40, four zero", "2.5, two point five"]);
  expect(readParts("٤٠ rolls")[0].words).toBe("40, four zero");
});

test("reopening a changed source preserves edited words, selection, day and minutes", () => {
  const prior = reviewRows("tape\nglue", day);
  prior[0].title = "tape from the corner shop";
  prior[1].minutes = "25";
  prior[1].decision = "drop";
  prior[1].day = "2030-01-03";
  const next = replan("tape\nglue!", day, readRows(JSON.stringify(prior))!);
  expect(next).toEqual([prior[0], { ...prior[1], title: "glue!", sourceLine: "glue!" }]);
  expect(replan("foil\ntape\nglue!", day, next).slice(1)).toEqual(next);
  const conflict = replan("wide tape\nglue!", day, next);
  expect(conflict.map(r => [r.title, r.decision])).toEqual([
    ["wide tape", "keep"], ["glue!", "drop"], ["tape from the corner shop", "drop"],
  ]);
  expect(conflict[2]).toEqual({ ...prior[0], sourceLine: "", decision: "drop", earlier: true });
  expect(replan("wide tape\nglue!", day, conflict)).toEqual(conflict);
});

test("split and joined rows survive changes elsewhere in the source", () => {
  const split = splitRow(reviewRows("red tape\nglue\nclips\npaper", day), 0, 3);
  const rows = joinRow(split, 2);
  expect(replan("red tape\nglue\nclips\npaper!", day, rows).map(r => r.title))
    .toEqual(["red", "tape", "glue clips", "paper!"]);
});

test("replacing a list starts with only the new tasks, selected and unscheduled", () => {
  const prior = reviewRows("tape\nglue", day);
  prior[0].title = "tape from the shop";
  prior[1].minutes = "25";
  prior[1].decision = "drop";
  for (const text of ["", "call the dentist", "buy milk\npay rent"]) {
    const next = replan(text, day, prior);
    expect(planItems(next, calendar("UTC")).map(item => item.title)).toEqual(text ? text.split("\n") : []);
    expect(next.filter(row => !row.earlier).every(row => !row.minutes)).toBe(true);
    expect(next.filter(row => row.earlier)).toEqual(text ? prior.map(row => ({
      ...row, sourceLine: "", decision: "drop", earlier: true,
    })) : []);
  }
});

test("an edit inside a single source line keeps the review, even in one-task mode", () => {
  const prior = reviewRows("tape", day);
  prior[0].title = "wide tape";
  for (const text of ["tapes", "tpe", "type", "buy tape"]) {
    const next = replan(text, day, prior, true);
    expect(next.map(r => [r.title, r.decision])).toEqual([[text, "keep"], ["wide tape", "drop"]]);
    expect(next[1].earlier).toBe(true);
  }
  expect(replan("call the dentist", day, prior, true).map(r => [r.title, r.decision]))
    .toEqual([["call the dentist", "keep"], ["wide tape", "drop"]]);
});

for (const [source, text] of [
  ["buy tape", "Buy the tapes"],
  ["buy tape\nglue", "Buy the tapes\nnew glue"],
  ["buy tape\nglue", "glue"],
]) {
  test("review keeps an unchecked earlier edit when changing " + JSON.stringify(source) + " to " + JSON.stringify(text), () => {
    const prior = reviewRows(source, day);
    Object.assign(prior[0], { title: "buy tape from the shop", minutes: "25", day: "2030-01-03" });
    const next = replan(text, day, prior);
    expect(next.at(-1)).toMatchObject({ ...prior[0], sourceLine: "", decision: "drop", earlier: true });
    expect(planItems(next, calendar("UTC")).map(item => item.title)).toEqual(text.split("\n"));
    expect(replan(text, day, readRows(JSON.stringify(next))!)).toEqual(next);
  });
}

test("duplicate lines and split pieces stay available without attaching edits to another task", () => {
  const prior = splitRow(reviewRows("red tape\nred tape", day), 0, 3);
  prior[1].title = "extra tape";
  const next = replan("red tape", day, prior);
  expect(next.map(r => [r.title, r.decision])).toEqual([
    ["red tape", "keep"], ["red", "drop"], ["extra tape", "drop"],
  ]);
  const again = replan("new task", day, next);
  expect(again.slice(1)).toEqual(next.slice(1));
  again[2].decision = "keep";
  expect(planItems(again, calendar("UTC")).map(r => r.title)).toEqual(["new task", "extra tape"]);
  expect(replan("new task", day, again.slice(0, 1))).toEqual([again[0]]);
});

for (const single of [true, false]) {
  test("switching Save as to " + (single ? "one task" : "per line") + " carries edits exactly once", () => {
    const source = "buy tape\nglue";
    const other = replan(source, day, [], !single);
    Object.assign(other[0], { title: "buy tape from the shop", minutes: "25", day: "2031-02-04" });
    const earlier = { ...other[0], sourceLine: "", decision: "drop", earlier: true } as const;
    const switched = replan(source, day, [], single, other);
    expect(switched.filter(row => row.earlier)).toEqual([earlier]);
    const restored = readRows(JSON.stringify(switched))!;
    const next = replan("Buy the tapes", day, restored, single);
    expect(next.map(row => row.title)).toEqual(["Buy the tapes", earlier.title]);
    expect(next[1]).toEqual(earlier);
    next[1].decision = "keep";
    const back = replan(source, day, [], !single, next);
    expect(back.filter(row => row.earlier)).toEqual([earlier]);
    const removed = back.filter(row => !row.earlier);
    expect(replan(source, day, [], single, removed).some(row => row.earlier)).toBe(false);
  });
}

test("Unreadable review data differs from an empty review", () => {
  expect(readRows()).toEqual([]);
  expect(readRows("")).toEqual([]);
  expect(readRows("[]")).toEqual([]);
  expect(readRows("{")).toBeNull();
  expect(readRows("null")).toBeNull();
  expect(readRows(JSON.stringify([...reviewRows("Pack", day), {}]))).toBeNull();
});
