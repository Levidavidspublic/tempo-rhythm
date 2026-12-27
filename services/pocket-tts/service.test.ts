import { expect, test } from "bun:test";
import { createService, validText } from "./service";

const call = (voice = "one", text = "One step.") => ({ voice, text });
test("only two fixed slots and plain English text, no unverified engine", async () => {
  expect(createService().open(call(), new AbortController().signal)).toBeNull();
  const service = createService(async function* () {
    yield new Uint8Array(2);
  });
  for (const value of [call("three"), { ...call(), file: "sample" }, { ...call(), url: "input" }]) {
    expect(() => service.open(value, new AbortController().signal)).toThrow();
  }
  for (const text of [
    "",
    "טוב",
    "See https://example.org",
    "file:///tmp/x",
    "a.wav",
    "/tmp/file",
    "hello\0",
    "a".repeat(481),
  ]) {
    expect(validText(text)).toBe(false);
  }
});
test("two simultaneous streams, bounded chunks, cancellation releases the slot", async () => {
  const seen: string[] = [];
  const service = createService(async function* ({ voice }, signal) {
    seen.push(voice);
    try {
      yield new Uint8Array(3840).fill(voice === "one" ? 1 : 2);
    } finally {
      if (signal.aborted) seen.push("cancel");
    }
  });
  const a = new AbortController(),
    b = new AbortController();
  const left = service.open(call(), a.signal)!.getReader();
  const right = service.open(call("two"), b.signal)!.getReader();
  expect(() => service.open(call(), b.signal)).toThrow();
  expect((await left.read()).value?.length).toBe(1920);
  expect((await right.read()).value?.[0]).toBe(2);
  a.abort();
  await Bun.sleep(5);
  expect(seen).toContain("cancel");
  await service.open(call(), b.signal)!.cancel();
  expect((await right.read()).value?.[0]).toBe(2);
  await right.cancel();
});

test("the adapter receives only mapped non-cloning presets", async () => {
  const names: string[] = [];
  const service = createService(async function* ({ preset }) {
    names.push(preset);
    yield new Uint8Array(2);
  });
  for (const slot of ["one", "two"])
    await new Response(service.open(call(slot), new AbortController().signal)).arrayBuffer();
  expect(names).toEqual(["caro_davy", "peter_yearsley"]);
});

test("long checked sources form bounded groups without dropping words", async () => {
  const { speechGroups } = await import("./groups");
  const input = ["Take a breath. ".repeat(120), ...Array(35).fill("Walk.")];
  const groups = speechGroups(input);
  expect(groups.length).toBeGreaterThan(1);
  expect(groups.every((g) => g.length <= 30 && g.every((s) => s.length <= 200))).toBe(true);
  expect(groups.flat().join(" ")).toEqual(input.join(" ").replace(/ +/g, " "));
});

test("failed cleanup on Stop and deadline frees capacity and preserves the other stream", async () => {
  for (const manual of [true, false]) {
    let faults = 0;
    const service = createService(
      async function* ({ voice }) {
        try {
          yield new Uint8Array(3840);
        } finally {
          if (voice === "one") throw Error("cleanup");
        }
      },
      { deadlineMs: manual ? 1000 : 20, onCleanupFailure: () => faults++ }
    );
    const run = new AbortController();
    const left = service.open(call(), run.signal)!.getReader();
    await left.read();
    if (manual) run.abort();
    await Bun.sleep(35);
    expect(faults).toBe(1);
    await expect(left.read()).rejects.toThrow("Stopped");
    const b = new AbortController();
    const right = service.open(call("two"), b.signal)!.getReader();
    await service.open(call("two"), b.signal)!.cancel();
    expect((await right.read()).value?.length).toBe(1920);
    await right.cancel();
  }
});
