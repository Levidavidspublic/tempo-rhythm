import { voiceModels, type VoiceEngine } from "./voice-device";

// Offline bindings only. A delta may contain several sentences or part of one.
// Require an explicit finish before releasing the last unterminated phrase.
type Chunk = { content: string; finish?: "stop" | "length" };
export function offlineInfron(chunks: readonly Chunk[]): VoiceEngine["think"] {
  return async function* (words, setting, signal) {
    signal.throwIfAborted();
    if (setting.provider !== "Infron" || setting.model !== voiceModels.think.model) {
      throw Error("Unexpected preview model");
    }
    if (!words.trim()) throw Error("No transcript");
    let pending = "";
    for (const { content, finish } of chunks) {
      await Promise.resolve();
      signal.throwIfAborted();
      pending += content;
      // Wait for whitespace or completion so a decimal split across deltas stays intact.
      while (true) {
        const boundary = /[.!?]+(?=\s)/.exec(pending);
        if (!boundary) break;
        const end = boundary.index + boundary[0].length;
        yield pending.slice(0, end).trim();
        signal.throwIfAborted();
        pending = pending.slice(end);
      }
      if (finish === "length") break;
      if (finish === "stop") {
        if (pending.trim()) yield pending.trim();
        return;
      }
    }
    throw Error("Incomplete preview stream");
  };
}

export const infronStub = offlineInfron([
  { content: "Choose one" }, { content: " page. Read" },
  { content: " one line" }, { content: ".", finish: "stop" },
]);

// Simulate Pocket output at 24 kHz. Web Audio resamples to the device rate.
// Schedule adjacent 20 ms frames, keeping phase and taper across boundaries.
const rate = 24000;
const size = rate / 50;
export function pocketStub(audio: AudioContext, monitor: AudioNode, onset: () => Promise<void>): VoiceEngine["speak"] {
  return async (text, signal, started) => {
    signal.throwIfAborted();
    if (!text.trim()) throw Error("No sentence");
    const count = Math.min(6, text.trim().split(/\s+/).length);
    const sources: AudioBufferSourceNode[] = [];
    let cancel!: () => void;
    const interrupted = new Promise<never>((_, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
    });
    try {
      for (let frame = 0; frame < count; frame++) {
        const source = audio.createBufferSource();
        sources.push(source);
        source.buffer = audio.createBuffer(1, size, rate);
        const pcm = source.buffer.getChannelData(0);
        for (let i = 0; i < size; i++) {
          const index = frame * size + i;
          const envelope = Math.min(1, index / 64, (count * size - index) / 64);
          pcm[i] = 0.02 * envelope * Math.sin(2 * Math.PI * 330 * index / rate);
        }
        source.connect(monitor);
      }
      const ended = new Promise<void>(resolve => { sources[count - 1].onended = () => resolve(); });
      // Leave one silent frame before playback. Only the monitor can report sound.
      const start = audio.currentTime + size / rate;
      const rendered = onset();
      for (const [i, source] of sources.entries()) source.start(start + i * size / rate);
      await Promise.race([rendered, interrupted]);
      signal.throwIfAborted();
      started();
      await Promise.race([ended, interrupted]);
    } finally {
      signal.removeEventListener("abort", cancel);
      for (const source of sources) {
        source.onended = null;
        source.disconnect();
        if (signal.aborted) source.stop();
      }
    }
  };
}
