// Browser entry for the offline measurement test only. No live recognition or provider.
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { DeviceDictation } from "../components/coach/voice/DeviceDictation";
import { NoticeOwner } from "./first-words-client";
import { voiceTurn } from "./voice-device";
import { offlineInfron, pocketStub } from "./voice-stubs";

const root = createRoot(document.querySelector("main")!);
let draft = "Keep this line.\n";
let mic: LocalSpeech | undefined;
let starts = 0;
class LocalSpeech {
  static async available(options: { processLocally: boolean; langs: string[] }) {
    return options.processLocally && options.langs.join() === "en-US" ? "available" : "unavailable";
  }
  get processLocally() { return this.local; }
  set processLocally(value: boolean) { this.local = value; }
  local = false;
  lang = "";
  onstart!: () => void;
  onend!: () => void;
  onresult!: (event: unknown) => void;
  start() {
    if (!this.local || this.lang !== "en-US") throw Error("Local English required");
    starts++;
    mic = this;
    this.onstart();
  }
  abort() { this.onend(); }
}
Object.defineProperty(window, "SpeechRecognition", { value: LocalSpeech });
root.render(createElement(NoticeOwner.Provider, { value: "example" },
  createElement(DeviceDictation, { draft, append(value) { draft = value; } })));

// The first non-silent quantum must come from this sentence's own audio graph.
// Count samples too, so a first click followed by missing PCM cannot pass.
const processor = `
registerProcessor("probe", class extends AudioWorkletProcessor {
  process(inputs, outputs) {
    const samples = inputs[0][0];
    if (samples) {
      outputs[0][0].set(samples);
      let count = 0;
      for (const sample of samples) if (Math.abs(sample) > 0.001) count++;
      if (count && !this.total) this.port.postMessage("start");
      this.total = (this.total || 0) + count;
    } else if (this.total) {
      this.port.postMessage(this.total);
      return false;
    }
    return true;
  }
});`;

async function measure() {
  const words = draft;
  if (words !== "Keep this line.\n  Where do I start?  ") throw Error("Unexpected draft");
  const cold = performance.now();
  const audio = new AudioContext({ latencyHint: "interactive" });
  const url = URL.createObjectURL(new Blob([processor], { type: "text/javascript" }));
  try {
    await Promise.all([audio.resume(), audio.audioWorklet.addModule(url)]);
    const setupMs = performance.now() - cold;
    const runs = [];
    for (let i = 0; i < 11; i++) {
      const rendered: number[] = [];
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let reply = "";
      try {
        const timing = await voiceTurn({
          async hear() { return words; },
          think: offlineInfron([
            { content: "Try 1." }, { content: "5 minutes.\nThen" }, { content: " pause.", finish: "stop" },
          ]),
          async speak(sentence, signal, started) {
            const monitor = new AudioWorkletNode(audio, "probe");
            // onended and worklet messages travel on separate queues. Wait for
            // the final count even if the buffer source finishes first.
            let startedRendering!: () => void;
            const onset = new Promise<void>(resolve => { startedRendering = resolve; });
            const complete = new Promise<number>(resolve => {
              monitor.port.onmessage = ({ data }) => {
                if (data === "start") startedRendering();
                else resolve(data);
              };
              signal.addEventListener("abort", () => resolve(0), { once: true });
            });
            monitor.connect(audio.destination);
            try {
              await pocketStub(audio, monitor, () => onset)(sentence, signal, started);
              rendered.push(await complete / audio.sampleRate * 1000);
            } finally {
              monitor.port.close();
              monitor.disconnect();
            }
          },
        }, controller.signal, [], (heard, answer) => {
          if (heard !== words) throw Error("Transcript changed");
          reply = answer;
        });
        if (reply !== "Try 1.5 minutes. Then pause.") throw Error("Incomplete reply");
        runs.push({ ...timing, rendered });
      } finally {
        clearTimeout(timer);
      }
    }
    return { setupMs, runs };
  } finally {
    URL.revokeObjectURL(url);
    await audio.close();
  }
}

export const probe = {
  state: () => ({ draft, starts }),
  result(final: boolean) {
    mic?.onresult({ results: ["  Where", "do I start?  "].map(transcript => ({ isFinal: final, 0: { transcript } })) });
  },
  measure,
};
Object.assign(window, { probe });
