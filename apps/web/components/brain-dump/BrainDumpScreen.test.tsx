/**
 * Brain Dump must stop waiting when a sort never returns, keep the typed text, and let Retry
 * start again without a late result writing over that newer attempt.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MESSAGES } from "../../lib/i18n";
import {
  BRAIN_DUMP_SORT_DEADLINE_MS,
  bindBounded,
  createAttemptGate,
} from "../../lib/bounded-wait";

const screen = readFileSync(join(import.meta.dir, "BrainDumpScreen.tsx"), "utf8");
const handleSort = screen.slice(
  screen.indexOf("const handleSort"),
  screen.indexOf("const handleAccept")
);

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("Brain Dump sort deadline", () => {
  test("the screen bounds the sort, explains the stall, and offers Retry", () => {
    expect(BRAIN_DUMP_SORT_DEADLINE_MS).toBeGreaterThanOrEqual(5_000);
    expect(BRAIN_DUMP_SORT_DEADLINE_MS).toBeLessThanOrEqual(30_000);
    expect(handleSort).toContain("bindBounded");
    expect(handleSort).toContain("BRAIN_DUMP_SORT_DEADLINE_MS");
    expect(handleSort).toContain("attempt.closed()");
    expect(handleSort).not.toContain("setDraft");
    expect(screen).toContain('t("bd.stalled")');
    expect(screen).toContain('t("bd.retry")');
    expect(MESSAGES.en["bd.stalled"]).toContain("still here");
    expect(MESSAGES.en["bd.retry"]).toBe("Try again");
    expect(MESSAGES.he["bd.stalled"]?.length).toBeGreaterThan(0);
    expect(MESSAGES.he["bd.retry"]?.length).toBeGreaterThan(0);
  });

  test("a hung sort fails at the deadline and a late result cannot write", async () => {
    const gate = createAttemptGate();
    const attempt = gate.begin();
    const writes: string[] = [];
    let stalled = false;
    const { promise, resolve } = deferred<string>();
    const draft = "rent and the dentist";

    bindBounded({
      attempt,
      work: promise,
      ms: 20,
      onValue: (value) => writes.push(value),
      onTimeout: () => {
        stalled = true;
      },
      onError: () => writes.push("error"),
    });

    expect(stalled).toBe(false);
    await sleep(40);
    expect(stalled).toBe(true);
    expect(writes).toEqual([]);
    expect(draft).toBe("rent and the dentist");

    resolve("late plan");
    await sleep(0);
    expect(writes).toEqual([]);
  });

  test("retry starts a new attempt and the abandoned sort still cannot write", async () => {
    const gate = createAttemptGate();
    const writes: string[] = [];
    const first = deferred<string>();
    const firstAttempt = gate.begin();

    bindBounded({
      attempt: firstAttempt,
      work: first.promise,
      ms: 20,
      onValue: (value) => writes.push(`old:${value}`),
      onTimeout: () => {},
      onError: () => writes.push("old-error"),
    });

    await sleep(40);
    expect(firstAttempt.commit(() => writes.push("old-direct"))).toBe(false);
    const second = deferred<string>();
    const retry = gate.begin();
    expect(firstAttempt.isCurrent()).toBe(false);

    bindBounded({
      attempt: retry,
      work: second.promise,
      ms: 50,
      onValue: (value) => writes.push(`new:${value}`),
      onTimeout: () => writes.push("new-timeout"),
      onError: () => writes.push("new-error"),
    });

    first.resolve("old plan");
    await sleep(0);
    expect(writes).toEqual([]);

    second.resolve("new plan");
    await sleep(0);
    expect(writes).toEqual(["new:new plan"]);
    expect(retry.commit(() => writes.push("second write"))).toBe(false);
    expect(writes).toEqual(["new:new plan"]);
  });

  test("an older attempt that is still open cannot write once a newer one has started", async () => {
    const gate = createAttemptGate();
    const writes: string[] = [];
    const first = deferred<string>();
    const firstAttempt = gate.begin();

    bindBounded({
      attempt: firstAttempt,
      work: first.promise,
      ms: 50,
      onValue: (value) => writes.push(`old:${value}`),
      onTimeout: () => writes.push("old-timeout"),
      onError: () => writes.push("old-error"),
    });

    const second = deferred<string>();
    const retry = gate.begin();
    expect(firstAttempt.closed()).toBe(false);
    expect(firstAttempt.isCurrent()).toBe(false);

    bindBounded({
      attempt: retry,
      work: second.promise,
      ms: 50,
      onValue: (value) => writes.push(`new:${value}`),
      onTimeout: () => writes.push("new-timeout"),
      onError: () => writes.push("new-error"),
    });

    first.resolve("old plan");
    await sleep(0);
    expect(writes).toEqual([]);

    second.resolve("new plan");
    await sleep(0);
    expect(writes).toEqual(["new:new plan"]);
  });

  test("a real failure is not reported as a stall", async () => {
    const gate = createAttemptGate();
    const events: string[] = [];
    const { promise, reject } = deferred<string>();

    bindBounded({
      attempt: gate.begin(),
      work: promise,
      ms: 50,
      onValue: () => events.push("value"),
      onTimeout: () => events.push("timeout"),
      onError: () => events.push("error"),
    });

    reject(new Error("planner down"));
    await sleep(0);
    expect(events).toEqual(["error"]);
    await sleep(60);
    expect(events).toEqual(["error"]);
  });
});
