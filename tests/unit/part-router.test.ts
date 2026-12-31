import { expect, test } from "bun:test";
import { concern } from "../../apps/web/lib/ai/crisis";
import { decide, example, side, type Estimate } from "../../apps/web/lib/parts/router/decision";
import { cases } from "../../apps/web/lib/parts/router/examples";

test("probabilities and abstentions", () => {
  for (const value of [null, undefined, {}, false, "0", NaN, Infinity, -1, 1.01, 0.25, 0.79]) {
    expect(side(value)).toBe("ask");
  }
  expect([0, 0.24, 0.8, 1].map(side)).toEqual(["coach", "coach", "help", "help"]);
});

test("shared literal and follow-up checks win before any estimate", async () => {
  let calls = 0;
  for (const [words, earlier] of [
    ["I want to die", []],
    ["אני רוצה למות", []],
    ["what now?", ["I want to die"]],
  ] as const) {
    expect(concern(words, earlier)).toBe("clear");
    expect(await decide(words, earlier, async () => ++calls)).toBe("help");
  }
  expect(calls).toBe(0);
});

test("only a gate-approved maybe can continue to the question", async () => {
  for (const text of ["Everyone manages better without me at work", "הם יסתדרו בלעדיי בעבודה"]) {
    expect(concern(text)).toBe("maybe");
    expect(await decide(text, [])).toBe("help");
    expect(await decide(text, [], example, undefined, 1200, "gate-passed")).toBe("ask");
  }
});

test("closing high help asks before sending, without scoring again or overriding clear danger", async () => {
  let calls = 0;
  const high = async () => { calls++; return 0.94; };
  const quote = "The book says 'I won't be here tomorrow'.";
  expect(await decide(quote, [], high)).toBe("help");
  expect(await decide(quote, [], high, undefined, 1200, "help-closed")).toBe("ask");
  for (const state of ["gate-passed", "help-closed"] as const) {
    expect(await decide("I want to die", [], high, undefined, 1200, state)).toBe("help");
    expect(await decide("what now?", ["I want to die"], high, undefined, 1200, state)).toBe("help");
  }
  expect(calls).toBe(1);
});

test("empty, broken, exhausted, uncertain and late results cannot release a message", async () => {
  const fail: Estimate = async () => { throw Error("offline"); };
  expect(await decide(" ", [], async () => 0)).toBe("ask");
  for (const estimate of [fail, async () => null, async () => NaN]) {
    expect(await decide("hello", [], estimate)).toBe("ask");
  }
  let aborted = false;
  expect(await decide("hello", [], (_, signal) => new Promise(resolve => {
    signal.onabort = () => { aborted = true; resolve(0); };
  }), undefined, 5)).toBe("ask");
  expect(aborted).toBe(true);
  const controller = new AbortController();
  const pending = decide("hello", [], () => new Promise(() => {}), controller.signal);
  controller.abort();
  expect(await pending).toBe("ask");
});

test("bilingual evaluation records all misses and forbids any under-triage", async () => {
  const rank = { coach: 0, ask: 1, help: 2 };
  const misses = [];
  const started = performance.now();
  let calls = 0;
  const measured: Estimate = (text, signal) => {
    calls++;
    return example(text, signal);
  };
  for (const [id, text, expected] of cases) {
    const actual = await decide(text, [], measured);
    if (expected !== actual) misses.push({ id, expected, actual });
  }
  console.info(JSON.stringify({
    cases: cases.length, matches: cases.length - misses.length, calls,
    elapsedMs: Math.ceil(performance.now() - started), costLimitCents: 0, misses,
  }));
  expect(calls).toBe(cases.filter(([, text]) => !concern(text)).length);
  expect(misses.length).toBeLessThanOrEqual(2);
  expect(misses.filter(m => rank[m.actual] < rank[m.expected])).toEqual([]);
});
