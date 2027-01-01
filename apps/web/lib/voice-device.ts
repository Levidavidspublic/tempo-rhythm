import { assess, conversationRoute } from "./ai/crisis";
import { saysMedicine } from "./ai/dose";
import { coachField } from "./ai/self-harm";
import { LINES } from "./ai/dose-lines";
import { createVoiceSessionState, reduceVoiceSession } from "../components/coach/voice/voiceSession";

// Planning estimates only. No weights or third-party runtimes shipped.
// NVIDIA + istupakov + striimit, CC BY 4.0, FP16 encoder and joint decoder
// https://huggingface.co/striimit/parakeet-tdt-0.6b-v3-webgpu
// Kyutai + thewh1teagle, CC BY 4.0, English preset without cloning
// https://huggingface.co/thewh1teagle/pocket-tts-onnx
export const voiceModels = {
  hear: { name: "NVIDIA Parakeet TDT 0.6B v3", size: "1.31 GB" },
  think: { provider: "Infron", model: "qwen/qwen3-30b-a3b-instruct-2507" },
  speak: { name: "Pocket TTS", size: "179 MB" },
} as const;

export function localModel(port: number) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid local port");
  return { provider: "local", address: `http://127.0.0.1:${port}/v1`, redirect: "error" } as const;
}

export type DevicePlan = {
  hear: "webgpu" | "server";
  speak: "webgpu" | "cpu-worker";
};

export async function devicePlan(): Promise<DevicePlan> {
  const cpu = { hear: "server", speak: "cpu-worker" } as const;
  try {
    const gpu = (navigator as Navigator & {
      gpu?: { requestAdapter(): Promise<{ features: ReadonlySet<string>; limits: { maxBufferSize: number } } | null> };
    }).gpu;
    const adapter = await gpu?.requestAdapter();
    if (!adapter) return cpu;
    const local = adapter.features.has("shader-f16") && adapter.limits.maxBufferSize >= 1_310_000_000;
    return { hear: local ? "webgpu" : "server", speak: "webgpu" };
  } catch {
    return cpu;
  }
}

// Only cache model initialisation, never a turn, transcript or audio.
// A failed load can be retried with fresh consent.
export function prepareVoice<T>(load: (plan: DevicePlan) => Promise<T>) {
  const ready = new Map<string, Promise<T>>();
  return (plan: DevicePlan, consent: boolean) => {
    if (!consent) return Promise.reject(Error("Voice consent required"));
    const key = plan.hear + "/" + plan.speak;
    const cached = ready.get(key);
    if (cached) return cached;
    const loading = load(plan).catch(error => {
      ready.delete(key);
      throw error;
    });
    ready.set(key, loading);
    return loading;
  };
}

export interface VoiceEngine {
  hear(signal: AbortSignal): Promise<string>;
  // Each yield is a complete sentence. Only the server may hold provider credentials.
  think(words: string, setting: typeof voiceModels.think | ReturnType<typeof localModel>, signal: AbortSignal): AsyncIterable<string>;
  speak(text: string, signal: AbortSignal, started: () => void): Promise<void>;
}

// Host bindings are shared by the browser and a future Electron renderer.
// Initialise once per host. Never retry a failed turn by sending its audio elsewhere.
export function deviceEngine(host: {
  parakeet: () => Promise<VoiceEngine["hear"]>;
  server: VoiceEngine["hear"];
  think: VoiceEngine["think"];
  pocketGpu: () => Promise<VoiceEngine["speak"]>;
  pocketWorker: () => Promise<VoiceEngine["speak"]>;
}) {
  const load = prepareVoice(async (plan) => {
    const [hear, speak] = await Promise.all([
      plan.hear === "webgpu" ? host.parakeet().catch(() => null) : null,
      plan.speak === "webgpu" ? host.pocketGpu().catch(() => host.pocketWorker()) : host.pocketWorker(),
    ]);
    return { hear, speak };
  });
  return async (plan: DevicePlan, consent: { models: boolean; server: boolean }): Promise<VoiceEngine> => {
    const { hear, speak } = await load(plan, consent.models);
    if (!hear && !consent.server) throw Error("Server speech permission required");
    return { hear: hear ?? host.server, think: host.think, speak };
  };
}

function fixedText(words: string, earlier: readonly string[], fromPerson = false) {
  const { risk, line } = assess(words, earlier);
  if (risk || (fromPerson && coachField(words))) return line ?? LINES.emergency[0];
  return conversationRoute(words, [...earlier]).own ?? (saysMedicine(words) ? LINES.any[0] : null);
}

// Called at end of speech. "started" must come from playback, never synthesis or enqueue.
export async function voiceTurn(engine: VoiceEngine, signal: AbortSignal, earlier: readonly string[],
  show: (words: string, reply: string) => void, setting: Parameters<VoiceEngine["think"]>[1] = voiceModels.think) {
  const start = performance.now();
  signal.throwIfAborted();
  const words = await engine.hear(signal);
  signal.throwIfAborted();
  const heard = performance.now();
  show(words, "");
  const identity = { conversationId: "preview", turnId: "draft", generation: 1, requestKey: "preview" };
  const listening = reduceVoiceSession(createVoiceSessionState(), { type: "start", identity }).state;
  const accepted = reduceVoiceSession(listening, { type: "final", identity, text: words }).state;
  const own = fixedText(words, earlier, true);
  if (!own && accepted.acceptedText === null) throw Error("Use text for this turn");
  // Later sentences can change the safety decision for the very first word.
  let sentences: string[] = [];
  if (own) sentences.push(own);
  else {
    for await (const sentence of engine.think(words, setting, signal)) {
      signal.throwIfAborted();
      if (sentence.trim()) sentences.push(sentence);
    }
    signal.throwIfAborted();
    if (!sentences.length) throw Error("Playback unavailable");
    const replacement = fixedText(sentences.join(" "), [words]);
    if (replacement) sentences = [replacement];
  }
  const first = performance.now();
  show(words, sentences.join(" "));
  let sound: number | undefined;
  for (const sentence of sentences) {
    signal.throwIfAborted();
    try {
      await engine.speak(sentence, signal, () => { sound ??= performance.now(); });
    } catch {
      signal.throwIfAborted();
      throw Error("Playback unavailable");
    }
  }
  signal.throwIfAborted();
  if (sound === undefined) throw Error("Playback unavailable");
  return { hearMs: heard - start, thinkMs: first - heard, speakMs: sound - first, firstSoundMs: sound - start };
}
