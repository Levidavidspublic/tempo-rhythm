import { voiceModels, type VoiceEngine } from "./voice-device";

// Offline bindings for the measured run. No client credentials, model download or network.
export const infronStub: VoiceEngine["think"] = async function* (words, setting, signal) {
  signal.throwIfAborted();
  if (setting.provider !== "Infron" || setting.model !== voiceModels.think.model) {
    throw Error("Unexpected preview model");
  }
  if (!words.trim()) throw Error("No transcript");
  // Simulate deltas that cross a sentence boundary. Never echo the transcript.
  let pending = "";
  for (const delta of ["Choose one", " page. Read", " one line", "."]) {
    await Promise.resolve();
    signal.throwIfAborted();
    pending += delta;
    const end = pending.indexOf(".");
    if (end < 0) continue;
    yield pending.slice(0, end + 1).trim();
    pending = pending.slice(end + 1);
  }
};

// The monitor must report a rendered, non-silent buffer, not source.start().
export function pocketStub(audio: AudioContext, monitor: AudioNode, onset: () => Promise<void>): VoiceEngine["speak"] {
  return async (text, signal, started) => {
    signal.throwIfAborted();
    if (!text.trim()) throw Error("No sentence");
    const source = audio.createBufferSource();
    const length = Math.ceil(audio.sampleRate * 0.02);
    // Lead with silence, then render a short tapered tone instead of a DC step.
    const frames = length * Math.min(6, text.trim().split(/\s+/).length);
    source.buffer = audio.createBuffer(1, length + frames, audio.sampleRate);
    const pcm = source.buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      const envelope = Math.min(1, i / 64, (frames - i) / 64);
      pcm[length + i] = 0.02 * envelope * Math.sin(2 * Math.PI * 330 * i / audio.sampleRate);
    }
    source.connect(monitor);
    const ended = new Promise<void>(resolve => { source.onended = () => resolve(); });
    let cancel!: () => void;
    const interrupted = new Promise<never>((_, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
    });
    try {
      const rendered = onset();
      source.start();
      await Promise.race([rendered, interrupted]);
      signal.throwIfAborted();
      started();
      await Promise.race([ended, interrupted]);
    } finally {
      signal.removeEventListener("abort", cancel);
      source.onended = null;
      source.disconnect();
      if (signal.aborted) source.stop();
    }
  };
}
