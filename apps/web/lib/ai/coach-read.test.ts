import { expect, test } from "bun:test";
import { splitMemory } from "./coach-memory";
import { stuckAsksAi } from "./coach-stuck";
import { dayFacts } from "./day-facts";
import { personClock } from "./now";

test("a memory must start at a word boundary", () => {
  const answer = '```tempo-memory\n{"remember":[{"content":"like puzzles"}]}\n```';
  const items = (said: string) => splitMemory(answer, [], said, said, false, [said]).items;
  expect(items("I dislike puzzles.")).toHaveLength(0);
  expect(items("I like puzzles.")).toHaveLength(1);
});

test("first person alone is no subject", () => {
  for (const text of ["I'm still stuck", "I am stuck"]) expect(stuckAsksAi(null, text)).toBe(false);
});

test("a failed setting read cannot confirm the browser zone", async () => {
  const clock = personClock(async () => { throw Error(); }, "person", "Asia/Jerusalem");
  expect((await clock.zone()).known).toBe(false);
});

test("calendar and task failures are independent", async () => {
  const broken = async (): Promise<never> => { throw Error(); };
  const cal = await dayFacts(broken, "UTC", Date.now(), Promise.resolve({ tasks: [], held: () => false }));
  expect(cal.message).toContain("events: unavailable");
  expect(cal.message).toContain("remaining free gaps: unavailable");
  const tasks = await dayFacts(async () => ({ events: [], blocks: [] }), "UTC", Date.now(), broken());
  expect(tasks.message).toContain("tasks: unavailable");
});
