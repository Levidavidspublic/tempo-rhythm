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
