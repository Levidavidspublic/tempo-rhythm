import { expect, test } from "bun:test";
import { begin, entry, minute, phase, restore, resume } from "../../apps/web/lib/parts/focus/session";

const session = () => begin("Read", "Open  ספר", 25, 10, false, 1000);
const page = (body: string) => ({ body, title: "Work beside me · Tuesday", pageType: "journal" as const });

test("sleep crosses two check-ins, never a queue of questions", () => {
  const s = session();
  expect(phase(s, 10 * minute - 1).state).toBe("work");
  const wake = phase(s, 21 * minute);
  expect(wake.state).toBe("check");
  expect(phase(resume(s, Date.now(), wake.slot), 21 * minute).state).toBe("work");
  expect(phase(s, 25 * minute)).toMatchObject({ remaining: 0, state: "end" });
  expect(phase(s, 500 * minute).state).toBe("end");
});

test("reopen during a break, then exclude the entire pause", () => {
  const s = session();
  s.timer.pausedAt = 31000;
  s.steps.push("Find page 8");
  s.notes.push("Next: page 9");
  const saved = restore(page(entry(s)))!;
  expect(saved).toEqual(s);
  expect(phase(saved, 30000).state).toBe("break");
  expect(resume(saved, 91000, 0).timer.pausedMs).toBe(60000);
});

test("quiet sessions never prompt, even after reopening", () => {
  const saved = restore(page(entry({ ...session(), quiet: true })))!;
  expect(phase(saved, 20 * minute).state).toBe("work");
});

test("edited or finished journal entries stay out of the timer", () => {
  const s = session();
  const words = "  קראתי  two pages  ";
  expect(entry(s, words).endsWith(words)).toBe(true);
  expect(restore(page(entry(s, words)))).toBeUndefined();
  expect(restore(page(entry(s) + "\nAnother line"))).toBeUndefined();
  expect(restore(page(entry(s).replace("10 ·", "0 ·")))).toBeUndefined();
  expect(restore({ ...page(entry(s)), pageType: "plain" })).toBeUndefined();
});
