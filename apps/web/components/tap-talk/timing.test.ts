import { expect, test } from "bun:test";
import { benchmark } from "./timing";

test("measure first checked sentence separately from first audible word, alone and paired", async () => {
  let active = 0;
  let peak = 0;
  const report = await benchmark(async (person, trial) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    const delay = person === 0 ? 100 : 200;
    return { speechEnd: 100, modelStart: 140, firstSentence: delay + 140, firstWord: 1000 + trial * 50 };
  });
  expect(peak).toBe(2);
  expect(report.alone.modelMs.p50).toBe(100);
  expect(report.together[1].sentenceMs.p90).toBe(240);
  expect(report.together[0].wordMs).toEqual({ p50: 1350, p90: 1750 });
  await expect(benchmark(async () => ({
    speechEnd: 10, modelStart: 40, firstSentence: 90, firstWord: 60,
  }))).rejects.toThrow();
});
