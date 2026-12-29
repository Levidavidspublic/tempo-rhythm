import { voiceModels, type VoiceEngine } from "./voice-device";

// Offline bindings for the measured run. No client credentials, model download or network.
export const infronStub: VoiceEngine["think"] = async function* (words, setting, signal) {
  signal.throwIfAborted();
  if (setting.provider !== "Infron" || setting.model !== voiceModels.think.model) {
    throw Error("Unexpected preview model");
  }
  if (!words.trim()) throw Error("No transcript");
  yield "Choose one page.";
};

// The monitor must report a rendered, non-silent buffer, not source.start().
export function pocketStub(audio: AudioContext, monitor: AudioNode, onset: () => Promise<void>): VoiceEngine["speak"] {
  return async (text, signal, started) => {
    signal.throwIfAborted();
    if (!text.trim()) throw Error("No sentence");
    const source = audio.createBufferSource();
    const length = Math.ceil(audio.sampleRate * 0.02);
    source.buffer = audio.createBuffer(1, length * 2, audio.sampleRate);
    source.buffer.getChannelData(0).fill(0.02, length);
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
      source.disconnect();
    }
  };
}
