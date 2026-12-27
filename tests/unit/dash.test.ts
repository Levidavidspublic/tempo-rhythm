import { expect, test } from "bun:test";
import { catalogue, parseCards, presets } from "../../apps/web/lib/dash/catalogue";
import { choose, initial, move, parseLayout, snapshot } from "../../apps/web/lib/dash/layout";

test("five distinct layouts use only known cards", () => {
  const layouts = Object.values(presets).map((preset) => preset.cards);
  expect(layouts).toHaveLength(5);
  expect(new Set(layouts.map((list) => [...list].sort().join())).size).toBe(5);
  for (const cards of layouts) expect(parseCards(cards)).toEqual(cards);
  expect(parseCards(Object.keys(catalogue).slice(0, 2))).toHaveLength(2);
  for (const bad of [
    null,
    [],
    ["today", "today"],
    ["constructor"],
    ["__proto__"],
    ["<script>"],
    [{ id: "today", code: "run" }],
    ["today", null],
    new Array(3),
  ]) {
    expect(parseCards(bad)).toBeNull();
  }
});

test("switching away and reloading preserves a preset's order", () => {
  const student = choose(initial, "student");
  const changed = move(student, 1, -1);
  expect(changed.cards[0]).toBe(student.cards[1]);
  expect(move(changed, 0, -1)).toBe(changed);
  const saved = JSON.stringify(choose(changed, "calm"));
  expect(choose(restore(saved), "student").cards).toEqual(changed.cards);
  expect(restore(JSON.stringify(snapshot(changed)))).toEqual(changed);
  expect(choose(initial, "__proto__")).toBe(initial);
});

test("broken or unexpected stored content cannot supply cards", () => {
  for (const raw of [
    "{",
    "null",
    "{}",
    '{"preset":"constructor"}',
    '{"preset":"calm","orders":{"calm":["today","jobs","study"]}}',
  ]) {
    expect(restore(raw).cards).toEqual(presets.calm.cards);
  }
});

function restore(raw: string) {
  try {
    const { preset, orders, version } = JSON.parse(raw);
    return parseLayout({ preset, orders, version }) ?? initial;
  } catch {
    return initial;
  }
}
