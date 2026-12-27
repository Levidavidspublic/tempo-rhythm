import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listenPrivate, separateCores } from "./private";
import { connectPrivate } from "../../apps/web/lib/server/ops/read-aloud/connect";
import { measure, summary } from "./measure";

test("dedicated one or two CPU ids, separate from the web process", () => {
  expect(separateCores("4-5", "0-3,6")).toBe(true);
  for (const cpus of ["0", "3-4", "4-6", ""]) expect(separateCores(cpus, "0-3,6")).toBe(false);
});
test("private socket transmits only fixed PCM and records durations", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "listen-")), "tts.sock");
  const server = await listenPrivate(path, async function* ({ voice }) {
    yield new Uint8Array(1920).fill(voice === "one" ? 1 : 2);
  });
  try {
    const open = connectPrivate(path);
    const result = await measure(open, 2);
    expect(result.map((r) => r.audioMs)).toEqual([40, 40]);
    expect(result.every((r) => r.firstByteMs >= 0 && r.totalMs >= r.firstByteMs)).toBe(true);
    expect(summary([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toEqual({ p50: 5, p90: 9 });
  } finally {
    server.close();
  }
});

test("measures sentence and acoustic delays separately from scheduling", async () => {
  const { turnSummary } = await import("./measure");
  expect(
    turnSummary([
      { end: 200, sentence: 800, spoken: 1500 },
      { end: 10, sentence: 510, spoken: 2410 },
    ])
  ).toEqual({
    sentenceMs: { p50: 500, p90: 600 },
    firstWordMs: { p50: 1300, p90: 2400 },
  });
  expect(() => turnSummary([{ end: 10, sentence: 1, spoken: 100 }])).toThrow();
});

test("Stop reaches the private producer before it produces another frame", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "listen-")), "tts.sock");
  let stopped = false;
  const server = await listenPrivate(path, async function* (_, signal) {
    signal.addEventListener("abort", () => {
      stopped = true;
    });
    yield new Uint8Array(1920);
    if (!signal.aborted)
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
  });
  try {
    const run = new AbortController();
    const stream = await connectPrivate(path)({ voice: "one", text: "A step." }, run.signal);
    const reader = stream!.getReader();
    expect((await reader.read()).value?.length).toBe(1920);
    run.abort();
    await reader.cancel().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(stopped).toBe(true);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("three callers keep two timings and one refusal", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "listen-")), "tts.sock");
  const server = await listenPrivate(path, async function* () {
    await new Promise((resolve) => setTimeout(resolve, 80));
    yield new Uint8Array(1920);
  });
  try {
    const rows = await measure(connectPrivate(path), 3);
    expect(rows.map((r) => r.caller)).toEqual([1, 2, 3]);
    expect(rows.filter((r) => r.audioMs === 40)).toHaveLength(2);
    expect(rows.filter((r) => r.status === "refused")).toHaveLength(1);
  } finally {
    server.close();
  }
});

test("a single capacity refusal at three is expected, faults are not", async () => {
  const { expectedCapacity } = await import("./measure");
  expect(expectedCapacity(["ok", "refused", "ok"])).toBe(true);
  expect(expectedCapacity(["refused", "ok"])).toBe(false);
  expect(expectedCapacity(["ok", "unavailable", "ok"])).toBe(false);
});
