import { build } from "bun";
import { expect, test } from "bun:test";
import { launchChrome } from "../../../tests/unit/launch-chrome";

type Fixture = typeof window & {
  voice: typeof import("./voice-device");
  renderDraft(text: string): void;
  cancellations: number;
};

// ../heavy bun test apps/web/lib/voice-playback.test.ts
// The worklet observes rendered samples in Chromium. It cannot measure a physical speaker.
test("measure device turn to first non-silent buffer and fence edits during preview", async () => {
  const bundle = await build({
    entrypoints: [import.meta.path],
    target: "browser",
    define: { "process.env": '{"NODE_ENV":"production"}' },
    plugins: [{
      name: "voice-playback",
      setup(builder) {
        builder.onLoad({ filter: /voice-playback\.test\.ts$/ }, () => ({
          loader: "tsx",
          contents: `
            import * as voice from "./voice-device";
            import {createRoot} from "react-dom/client";
            import {NoticeOwner} from "./first-words-client";
            import {DeviceVoice} from "../components/coach/voice/DeviceVoice";
            const root = createRoot(document.querySelector("main"));
            window.voice = voice;
            window.renderDraft = draft => root.render(
              <NoticeOwner.Provider value="example">
                <DeviceVoice draft={draft} earlier={[]} />
              </NoticeOwner.Provider>
            );
            window.renderDraft("Choose a page.");
          `,
        }));
      },
    }],
  });
  if (!bundle.success) throw Error(bundle.logs.join("\n"));
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(4000);
    let allowed = true;
    await page.route("**/*", route => {
      const request = route.request();
      if (request.url() === "https://voice.invalid/") {
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      }
      if (request.url() === "https://voice.invalid/api/flow/coach") {
        const { owner, version } = request.postDataJSON();
        return route.fulfill({ json: { owner, version, allowed } });
      }
      return route.abort();
    });
    await page.goto("https://voice.invalid/");
    await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
    await page.getByText("Enable preview").click();

    const { samples, setupMs } = await page.evaluate(async () => {
      const { deviceEngine, voiceTurn } = (window as Fixture).voice;
      const setup = performance.now();
      const audio = new AudioContext({ latencyHint: "interactive" });
      const url = URL.createObjectURL(new Blob([`
        registerProcessor("onset", class extends AudioWorkletProcessor {
          process(inputs, outputs) {
            if (!this.ready) {
              this.ready = true;
              this.port.postMessage("ready");
            }
            const channel = inputs[0][0];
            if (channel) {
              outputs[0][0].set(channel);
              const audible = channel.some(sample => Math.abs(sample) > 0.001);
              if (!this.playing && audible) this.port.postMessage("sound");
              this.playing = audible;
            }
            return true;
          }
        });
      `], { type: "text/javascript" }));
      try {
        await audio.resume();
        await audio.audioWorklet.addModule(url);
        // Prepare a single output during enable. Report its startup separately
        // from the end-of-speech clock, including on hosts with a slow audio sink.
        const monitor = new AudioWorkletNode(audio, "onset");
        function waitFor(event: string) {
          return new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(() => reject(Error("Audio timeout: " + event)), 5000);
            monitor.port.onmessage = message => {
              if (message.data !== event) return;
              clearTimeout(timeout);
              resolve();
            };
          });
        }
        monitor.connect(audio.destination);
        await waitFor("ready");
        const unavailable = async () => { throw Error("Unexpected fallback"); };
        const connect = deviceEngine({
          parakeet: async () => async () => "Where can I start?",
          server: unavailable,
          async *think(words, setting) {
            if (words !== "Where can I start?" || setting.provider !== "Infron" ||
              setting.model !== "qwen/qwen3-30b-a3b-instruct-2507") throw Error("Wrong turn");
            yield "Choose one page.";
          },
          pocketGpu: unavailable,
          pocketWorker: async () => async (text, signal, started) => {
            if (text !== "Choose one page.") throw Error("Wrong sentence");
            signal.throwIfAborted();
            const source = audio.createBufferSource();
            // The Pocket stub produces a short pulse with 20 ms of leading silence.
            const length = Math.ceil(audio.sampleRate * 0.02);
            source.buffer = audio.createBuffer(1, length * 2, audio.sampleRate);
            source.buffer.getChannelData(0).fill(0.02, length);
            source.connect(monitor);
            const onset = waitFor("sound");
            const ended = new Promise<void>(resolve => { source.onended = () => resolve(); });
            source.start();
            await onset;
            started();
            await ended;
            source.disconnect();
          },
        });
        const engine = await connect({ hear: "webgpu", speak: "cpu-worker" }, { models: true, server: false });
        const setupMs = performance.now() - setup;
        const runs = [];
        for (let i = 0; i < 10; i++) {
          const timing = await voiceTurn(engine, new AbortController().signal, [], () => {});
          runs.push(timing);
        }
        monitor.port.close();
        monitor.disconnect();
        return { samples: runs, setupMs };
      } finally {
        URL.revokeObjectURL(url);
        await audio.close();
      }
    });
    const sorted = samples.map(run => run.firstSoundMs).sort((a, b) => a - b);
    const maxMs = sorted[sorted.length - 1];
    process.stdout.write(JSON.stringify({
      kind: "stub-rendered-pcm", runs: samples.length, setupMs, coldTotalMs: setupMs + samples[0].firstSoundMs, first: samples[0],
      medianMs: (sorted[4] + sorted[5]) / 2, maxMs, targetMs: 1200, withinTarget: maxMs <= 1200,
    }) + "\n");
    expect(sorted[0]).toBeGreaterThan(0);

    await page.evaluate(() => {
      const host = window as Fixture;
      host.cancellations = 0;
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
      Object.defineProperty(window, "speechSynthesis", { value: {
        getVoices: () => [{ localService: true, lang: "en" }],
        speak(line: { onstart(): void }) { line.onstart(); },
        cancel() { host.cancellations++; },
      } });
    });
    const status = page.getByRole("status");
    expect(await status.evaluate(el => el.tagName)).toBe("OUTPUT");
    const play = page.getByText("Hands free");
    allowed = false;
    await play.click();
    await page.getByText(/Voice is unavailable/).waitFor();
    allowed = true;
    await play.click();
    await page.getByText(/one small step/).waitFor();
    await page.evaluate(() => (window as Fixture).renderDraft("Keep my new words."));
    await page.getByText("Keep my new words.").waitFor();
    // Allow the second sentence of the interrupted turn to arrive.
    await page.waitForTimeout(380);
    expect(await page.evaluate(() => (window as Fixture).cancellations)).toBe(1);
    expect(await status.innerText()).toBe("");
    expect(await page.getByText(/one small step|finish first/).count()).toBe(0);
    expect(maxMs).toBeLessThanOrEqual(1200);
  } finally {
    await browser.close();
  }
}, 30000);
