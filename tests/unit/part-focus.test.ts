import { expect, test } from "bun:test";
import { begin, entry, minute, phase, restore, restoreJournal, resume } from "../../apps/web/lib/parts/focus/session";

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

test("Journal additions survive a break, reopen and wrap-up without rewriting the page", () => {
  const body = entry(session()).replace("Step:", "  extra words  \n\nStep:") + "\nעוד שורה\n";
  const active = restoreJournal(page(body))!;
  expect(entry(active)).toBe(body);
  active.timer.pausedAt = 31000;
  active.notes.push("Keep reading");
  const reopened = restoreJournal(page(entry(active)))!;
  expect(reopened.timer.pausedAt).toBe(31000);
  expect(reopened.notes).toEqual(["Keep reading"]);
  const done = entry(reopened, "Done");
  expect(done).toBe("Read\n  extra words  \n\nStep: Open  ספר\nNote: Keep reading\nעוד שורה\n\n\nDone");
  expect(restoreJournal(page(done))).toBeUndefined();
  expect(restoreJournal(page(body.replace("10 ·", "0 ·")))).toBeUndefined();
  expect(restoreJournal({ ...page(body), pageType: "plain" })).toBeUndefined();
});

test("leading blank Journal lines survive reopening and finishing", () => {
  const body = "\n  \n" + entry(session());
  const active = restoreJournal(page(body))!;
  expect(active?.goal).toBe("Read");
  expect(entry(active)).toBe(body);
  expect(entry(active, "Done")).toBe("\n  \n" + entry(session(), "Done"));
});
