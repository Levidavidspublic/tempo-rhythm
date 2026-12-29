import { expect, test } from "bun:test";
import {
  groups,
  layout,
  masked,
  outbox,
  question,
  type Report,
} from "../../apps/web/lib/parts/feedback/model";
import { concern } from "../../apps/web/lib/ai/crisis";

const report: Report = {
  id: "example",
  page: "today",
  words: "Late date",
  kind: "off",
  width: 390,
  height: 720,
  version: "test",
  error: "none",
  picture: [],
  consent: false,
};
test("an account sees only its own waiting reports, one per id", () => {
  const storage = Object.create({
    setItem(k: string, v: string) {
      this[k] = v;
    },
    getItem(k: string) {
      return this[k];
    },
    removeItem(k: string) {
      delete this[k];
    },
  });
  const a = outbox(storage, "a"),
    b = outbox(storage, "b");
  a.add(report);
  a.add(report);
  expect(a.list()).toEqual([report]);
  expect(b.list()).toEqual([]);
  b.remove(report.id);
  expect(a.list()).toHaveLength(1);
  a.remove(report.id);
  expect(a.list()).toEqual([]);
});
test("day ten supersedes a missed question", () => {
  const day = 86400000;
  expect(question(0, 0, 2 * day)).toBe(0);
  expect(question(0, 0, 3 * day)).toBe(3);
  expect(question(0, 3, 7 * day)).toBe(0);
  expect(question(0, 0, 10 * day)).toBe(10);
  expect(question(0, 10, 11 * day)).toBe(0);
});
test("same words grouped by page and sentiment", () => {
  const i = { ...report, state: "new" as const, answer: "" };
  expect(
    groups([
      i,
      { ...i, words: "LATE date!" },
      { ...i, page: "guide" },
      { ...i, kind: "like" },
    ]).map((g) => g.length),
  ).toEqual([2, 1, 1]);
});
test("picture reads positions only", () => {
  const node = {
    get textContent() {
      throw Error("private");
    },
    matches: () => true,
    closest: () => false,
    getBoundingClientRect: () => ({
      left: 9,
      top: 15,
      width: 222,
      height: 32,
      bottom: 47,
      right: 231,
    }),
  };
  expect(
    layout(
      { querySelectorAll: () => [node] } as unknown as ParentNode,
      390,
      800,
    ),
  ).toEqual([[8, 16, 96, 10, "line"]]);
});
test("shared crisis check precedes delivery", () =>
  expect(concern("I want to kill myself")).toBe("clear"));

test("the brush removes underlying geometry before saving", () => {
  expect(masked([[10,10,20,20,"line"],[0,0,50,50,"cover"],[80,80,10,10,"panel"]])).toEqual([[0,0,50,50,"cover"],[80,80,10,10,"panel"]]);
});
