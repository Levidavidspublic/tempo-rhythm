import { expect, test } from "bun:test";
import { cue, guides, minutes, planBody, readPlan, type Guide } from "../../apps/web/lib/parts/calm/pause";

test("each of 24 pauses has four readable cues, then silence at its deadline", () => {
  expect(Object.keys(guides)).toHaveLength(6);
  expect(minutes).toEqual([1, 3, 5, 10]);
  for (const name of Object.keys(guides) as Guide[]) {
    for (const length of minutes) {
      const total = length * 60;
      const seen = new Set<string | null>();
      for (let second = 0; second < total; second++) seen.add(cue(name, length, second).words);
      expect([...seen]).toEqual([...guides[name]]);
      expect(cue(name, length, total - 0.01).left).toBe(1);
      expect(cue(name, length, total + 5)).toEqual({ words: null, left: 0 });
    }
  }
});

test("plan preserves lines and direction, and refuses ambiguous imported text", () => {
  const yes = "  שקט\n\nsoft light";
  const no = "noise\n";
  expect(readPlan(planBody(yes, no))).toEqual({ yes, no });
  expect(readPlan("another note")).toBeUndefined();
  expect(readPlan(planBody("\n\nWhat does not help\n", no))).toBeUndefined();
});
