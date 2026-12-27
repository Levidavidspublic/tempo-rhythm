import { expect, test } from "bun:test";
import { capture } from "./capture";

test("late permission after stop releases every track without opening audio", async () => {
  const turn = new AbortController();
  let stopped = 0;
  const recording = capture(turn.signal, () => { throw Error(); }, async () => ({
    getTracks: () => [{ stop: () => stopped++ }, { stop: () => stopped++ }],
  }) as unknown as MediaStream);
  turn.abort();
  await expect(recording).rejects.toThrow();
  expect(stopped).toBe(2);
});

test("capture ends on silence and closes the graph before returning owned PCM", async () => {
  let stopped = false;
  let closed = false;
  let ready = false;
  const node = {
    connect() {}, disconnect() {},
    onaudioprocess: null as null | ((event: unknown) => void),
  };
  const graph = {
    sampleRate: 16000, createMediaStreamSource: () => node,
    createScriptProcessor: () => node, resume: async () => {},
    close: async () => { closed = true; },
  };
  const clip = capture(new AbortController().signal, () => { ready = true; },
    async () => ({ getTracks: () => [{ stop: () => { stopped = true; } }] }) as unknown as MediaStream,
    () => graph as unknown as AudioContext);
  await Promise.resolve();
  await Promise.resolve();
  expect(ready).toBe(true);
  for (const amplitude of [0.5, 0, 0, 0, 0, 0, 0, 0, 0]) {
    node.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(1024).fill(amplitude) } });
  }
  const bytes = await clip;
  expect(new DataView(bytes.buffer).getInt16(0, true)).toBe(16384);
  expect(stopped && closed).toBe(true);
  expect(node.onaudioprocess).toBeNull();
});

for (const sound of ["continuous", "quiet", "pause", "short word"]) {
  test("30 second wall clock with 64 ms callbacks: " + sound, async () => {
    const node = { connect() {}, disconnect() {}, onaudioprocess: null as null | ((event: unknown) => void) };
    const graph = {
      sampleRate: 16000, createMediaStreamSource: () => node,
      createScriptProcessor: () => node, resume: async () => {}, close: async () => {},
    };
    let elapsed = 0;
    let deadline = Infinity;
    let expire = () => {};
    const original = globalThis.setTimeout;
    try {
      globalThis.setTimeout = ((fn: () => void, ms: number) => {
        expire = fn;
        deadline = elapsed + ms;
        return 0;
      }) as unknown as typeof setTimeout;
      const start = performance.now();
      let lastSound = 0;
      const result = capture(new AbortController().signal, () => {},
        async () => ({ getTracks: () => [] }) as unknown as MediaStream,
        () => graph as unknown as AudioContext, time => { lastSound = time; }).catch(() => null);
      await Promise.resolve();
      await Promise.resolve();
      for (elapsed = 64; elapsed < deadline && elapsed <= 30000; elapsed += 64) {
        const quiet = sound === "quiet" || (sound === "short word" && elapsed > 128 && elapsed <= 640) || (sound === "pause" && elapsed > 1024 && elapsed <= 1536);
        node.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(1024).fill(quiet ? 0 : .5) } });
      }
      expect(deadline).toBe(30000);
      expire();
      const clip = await result;
      if (sound === "quiet") expect(clip).toBeNull();
      else expect(clip?.length).toBe(468 * 2048);
      expect(node.onaudioprocess).toBeNull();
      if (sound === "quiet") expect(lastSound).toBe(0);
      else expect(lastSound >= start && lastSound <= performance.now()).toBe(true);
    } finally {
      globalThis.setTimeout = original;
    }
  });
}
