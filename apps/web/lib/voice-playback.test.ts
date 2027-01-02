import { file, spawnSync } from "bun";
import { expect, test } from "bun:test";
import { infronStub, offlineInfron } from "./voice-stubs";
import { localModel, voiceModels } from "./voice-device";
import { launchChrome } from "../../../tests/unit/launch-chrome";

type Fixture = typeof window & {
  voice: typeof import("./voice-device") & typeof import("./voice-stubs");
  dictate(text: string, owner?: string): void;
  pack: string;
  checks: number;
  installs: number;
  delayPermission: boolean;
  coach(): void;
  appended: string[];
  mic: {
    processLocally: boolean;
    lang: string;
    onerror(event: { error: string }): void;
    onend(): void;
    onstart(): void;
    stopped: boolean;
    result(text: string | string[], final?: boolean): void;
  };
  renderDraft(text: string, owner?: string): void;
  cancellations: number;
  spoken: string;
};

test("offline fast stream rejects other routes and stops between sentences", async () => {
  const turn = new AbortController();
  const stream = (setting: Parameters<typeof infronStub>[1], text = "An example") =>
    infronStub(text, setting, turn.signal)[Symbol.asyncIterator]();
  await expect(stream(localModel(8080)).next()).rejects.toThrow("Unexpected preview model");
  await expect(stream(voiceModels.think, "  ").next()).rejects.toThrow("No transcript");
  const reply = stream(voiceModels.think);
  expect((await reply.next()).value).toBe("Choose one page.");
  turn.abort();
  await expect(reply.next()).rejects.toHaveProperty("name", "AbortError");
});

test("offline Infron preserves decimal splits and rejects incomplete streams", async () => {
  const turn = new AbortController();
  const stream = (chunks: Parameters<typeof offlineInfron>[0]) =>
    offlineInfron(chunks)("An example", voiceModels.think, turn.signal);
  const sentences = [];
  for await (const sentence of stream([
    { content: "Try 1." }, { content: "5 minutes. Ready? Go!" }, { content: " End", finish: "stop" },
  ])) sentences.push(sentence);
  expect(sentences).toEqual(["Try 1.5 minutes.", "Ready?", "Go!", "End"]);
  for (const finish of [undefined, "length"] as const) {
    const reply = stream([{ content: "Unfinished", finish }]);
    await expect(reply[Symbol.asyncIterator]().next()).rejects.toThrow("Incomplete preview stream");
  }
  const reply = stream([{ content: "First. Second. Third.", finish: "stop" }])[Symbol.asyncIterator]();
  expect((await reply.next()).value).toBe("First.");
  turn.abort();
  await expect(reply.next()).rejects.toHaveProperty("name", "AbortError");
});

// ../heavy bun test apps/web/lib/voice-playback.test.ts
// The worklet observes rendered samples in Chromium. It cannot measure a physical speaker.
test("measure device turn to first non-silent buffer and fence edits during preview", async () => {
  // Bun 1.3.9 can misread dependencies after other browser suites close their pipes.
  // Keep the bundler in a fresh process. Propagate every build error to the test.
  const fixture = `
    import * as voice from "./voice-device";
    import {createRoot} from "react-dom/client";
    import {NoticeOwner} from "./first-words-client";
    import {DeviceVoice} from "../components/coach/voice/DeviceVoice";
    import {Coach} from "../components/flow/Coach";
    import {Context} from "../components/flow/ui";
    import {Drafts, openDrafts} from "../components/flow/Pages";
    import {calendar} from "./insforge/flow/dates";
    import * as stubs from "./voice-stubs";
    import {DeviceDictation} from "../components/coach/voice/DeviceDictation";
    const root = createRoot(document.querySelector("main"));
    window.coach = () => {
      const cal = calendar("UTC");
      const view = { client: { async list() { return []; } }, uid: "example", mock: false, id: "", rows: {coach_settings: []}, cal, day: cal.date() };
      root.render(
        <Context.Provider value={view}>
          <Drafts.Provider value={openDrafts(view.uid)}>
            <NoticeOwner.Provider value={view.uid}><Coach /></NoticeOwner.Provider>
          </Drafts.Provider>
        </Context.Provider>
      );
    };
    window.voice = {...voice, ...stubs};
    window.appended = [];
    window.dictate = (draft, owner = "example") => root.render(
      <NoticeOwner.Provider value={owner}>
        <DeviceDictation draft={draft} append={text => window.appended.push(text)} />
      </NoticeOwner.Provider>
    );
    window.renderDraft = (draft, owner = "example") => root.render(
      <NoticeOwner.Provider value={owner}>
        <DeviceVoice draft={draft} earlier={[]} ask={async () => "Let’s start with one small step. What would you like to finish first?"} />
      </NoticeOwner.Provider>
    );
    window.renderDraft("Choose a page.");
  `;
  const bundle = spawnSync([process.execPath, "-e", String.raw`
    const contents = await Bun.stdin.text();
    const result = await Bun.build({
      entrypoints: ["./voice-playback.test.ts"],
      target: "browser",
      loader: { ".css": "text" },
      define: { "process.env": '{"NODE_ENV":"production","NEXT_PUBLIC_TEMPO_DEVICE_VOICE":"1"}' },
      plugins: [{
        name: "voice-playback",
        setup(builder) {
          builder.onLoad({ filter: /voice-playback\.test\.ts$/ }, () => ({loader: "tsx", contents}));
        },
      }],
    });
    if (!result.success) throw Error(result.logs.join("\n"));
    await Bun.write(Bun.stdout, result.outputs[0]);
  `], { cwd: import.meta.dir, stdin: Buffer.from(fixture) });
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(4000);
    let allowed = true;
    let sent = 0;
    const interrupted = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    let submitted = "";
    const response = "Fold the blue letter in half.";
    const plan = Array.from({ length: 12 }, (_, i) => `Put paper number ${i + 1} in the blue box now.`).join(" ");
    await page.route("**/*", route => {
      const request = route.request();
      if (request.url() === "https://voice.invalid/") {
        return route.fulfill({ contentType: "text/html", body: '<div class="tf" data-tempo-flow><main class="coach-space"></main></div>' });
      }
      if (request.url() === "https://voice.invalid/api/chat" && request.postDataJSON()?.op === "ask") {
        sent++;
        submitted = request.postDataJSON().text;
        if (submitted === "Counter probe") return route.abort();
        if (submitted === "Wait for me.") {
          return interrupted.promise.then(() => route.fulfill({ json: {
            text: "Late answer.", meta: { model: "fake", intensity: "fast" },
          } }));
        }
        return route.fulfill({ json: {
          text: submitted === "Give me the plan" ? plan : response, meta: { model: "fake", intensity: "fast" }, proposals: [], forget: [],
        } });
      }
      if (request.url() === "https://voice.invalid/api/flow/coach") {
        if (request.postDataJSON().op === "stuck") {
          started.resolve();
          return pending.promise.then(() => route.fulfill({ json: {
            firstStep: "Open the letter.", minutes: 1, askNext: "",
          } }));
        }
        const { owner, version, op } = request.postDataJSON();
        if (op !== "first_words") return route.fulfill({ json: { chats: [], models: [] } });
        return route.fulfill({ json: { owner, version, allowed } });
      }
      return route.abort();
    });
    await page.goto("https://voice.invalid/");
    await page.addScriptTag({ content: bundle.stdout.toString(), type: "module" });
    await page.getByText("Enable preview").click();

    const { samples, setupMs, contextMs, outputReadyMs } = await page.evaluate(async () => {
      const { deviceEngine, voiceTurn, infronStub, pocketStub } = (window as Fixture).voice;
      const setup = performance.now();
      const audio = new AudioContext({ latencyHint: "interactive" });
      const url = URL.createObjectURL(new Blob([`
        registerProcessor("onset", class extends AudioWorkletProcessor {
          process(inputs, outputs) {
            // The first quantum can run before the output sink has opened.
            // Verify advancing render time through 50 ms of silence during setup.
            this.firstFrame ??= currentFrame;
            if (!this.ready && currentFrame - this.firstFrame >= sampleRate * 0.05) {
              this.ready = true;
              this.port.postMessage("ready");
            }
            const channel = inputs[0][0];
            if (!channel) this.playing = false;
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
        await Promise.all([audio.resume(), audio.audioWorklet.addModule(url)]);
        const contextMs = performance.now() - setup;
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
        const ready = waitFor("ready");
        monitor.connect(audio.destination);
        await ready;
        const outputReadyMs = performance.now() - setup;
        const unavailable = async () => { throw Error("Unexpected fallback"); };
        const spoken: string[] = [];
        const speak = pocketStub(audio, monitor, () => waitFor("sound"));
        const connect = deviceEngine({
          parakeet: async () => async () => "Where can I start?",
          server: unavailable,
          async *think(words, setting, signal) {
            if (words !== "Where can I start?" || setting.provider !== "Infron" ||
              setting.model !== "qwen/qwen3-30b-a3b-instruct-2507") throw Error("Wrong turn");
            yield* infronStub(words, setting, signal);
          },
          pocketGpu: unavailable,
          pocketWorker: async () => async (text, signal, started) => {
            await speak(text, signal, () => {
              spoken.push(text);
              started();
            });
          },
        });
        const engine = await connect({ hear: "webgpu", speak: "cpu-worker" }, { models: true, server: false });
        const setupMs = performance.now() - setup;
        const runs = [];
        for (let i = 0; i < 10; i++) {
          spoken.length = 0;
          let displayed = "";
          const timing = await voiceTurn(engine, new AbortController().signal, [], (_, reply) => { displayed = reply; });
          if (spoken.length !== 2 || spoken[0] !== "Choose one page." || spoken[1] !== "Read one line." ||
            displayed !== spoken.join(" ")) throw Error("Incomplete or out-of-order playback");
          runs.push(timing);
        }
        // Stop an active sentence while the remaining frames are scheduled.
        const mid = new AbortController();
        let starts = 0;
        const active = speak("One two three four five six", mid.signal, () => {
          starts++;
          mid.abort();
        });
        if (await active.then(() => true, error => error !== mid.signal.reason) || starts !== 1) {
          throw Error("Active interruption failed");
        }
        // Interrupt before the first rendered sample. A late monitor callback must stay silent.
        const turn = new AbortController();
        let late = false;
        let release!: () => void;
        const delayed = pocketStub(audio, monitor, () => new Promise<void>(resolve => { release = resolve; }));
        const playing = delayed("Example.", turn.signal, () => { late = true; });
        turn.abort();
        release();
        if (await playing.then(() => true, error => error !== turn.signal.reason) || late) {
          throw Error("Interrupted playback reported sound");
        }
        monitor.port.close();
        monitor.disconnect();
        return { samples: runs, setupMs, contextMs, outputReadyMs };
      } finally {
        URL.revokeObjectURL(url);
        await audio.close();
      }
    });
    const sorted = samples.map(run => run.firstSoundMs).sort((a, b) => a - b);
    const maxMs = sorted[sorted.length - 1];
    process.stdout.write(JSON.stringify({
      kind: "stub-rendered-pcm", runs: samples.length, contextMs, outputReadyMs, setupMs, first: samples[0],
      coldTotalMs: setupMs + samples[0].firstSoundMs, coldWithinTarget: setupMs + samples[0].firstSoundMs <= 1200,
      medianMs: (sorted[4] + sorted[5]) / 2, maxMs, targetMs: 1200, withinTarget: maxMs <= 1200,
    }) + "\n");
    expect(samples).toHaveLength(10);
    for (const run of samples) {
      expect(run.hearMs + run.thinkMs + run.speakMs).toBeCloseTo(run.firstSoundMs, 3);
    }
    expect(sorted[0]).toBeGreaterThan(0);

    await page.evaluate(() => {
      const host = window as Fixture;
      host.cancellations = 0;
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(public text: string) {} } });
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

    await play.click();
    await page.getByText(/one small step/).waitFor();
    await page.evaluate(() => (window as Fixture).renderDraft("Keep my new words.", "second-example"));
    await page.getByText("Enable preview").waitFor();
    expect(await page.evaluate(() => (window as Fixture).cancellations)).toBe(2);
    expect(await play.count()).toBe(0);
    await page.getByText("Enable preview").click();
    await page.clock.install();
    await play.click();
    await page.getByText(/finish first/).waitFor();
    await page.clock.fastForward(31000);
    await page.getByText(/Audio unavailable/).waitFor();
    expect(await page.evaluate(() => (window as Fixture).cancellations)).toBe(3);
    await page.evaluate(() => {
      Object.assign(window.speechSynthesis, {
        speak(line: { text: string; onstart(): void; onend(): void }) {
          (window as Fixture).spoken = line.text;
          line.onstart();
          line.onend();
        },
      });
    });
    await play.press("Enter");
    await page.getByText(/browser reported speech start/).waitFor();
    await page.getByText(/finish first/).waitFor();
    await page.evaluate(() => {
      const host = window as Fixture;
      host.checks = 0;
      host.installs = 0;
      host.pack = "downloadable";
      class LocalSpeech {
        static async install(options: { langs: string[]; processLocally: boolean }) {
          if (!options.processLocally || options.langs.join() !== "en-US") throw Error("Unexpected pack");
          host.installs++;
          return true;
        }
        static async available(options: { langs: string[]; processLocally: boolean }) {
          if (!options.processLocally || options.langs.join() !== "en-US") throw Error("Unexpected speech request");
          host.checks++;
          if (host.pack === "pending") return new Promise<string>(() => {});
          return host.pack;
        }
        get processLocally() { return this.local; }
        set processLocally(value: boolean) { this.local = value; }
        local = false;
        onstart!: () => void;
        onend!: () => void;
        onresult!: (event: unknown) => void;
        start() {
          Object.assign(host, { mic: this });
          if (!host.delayPermission) this.onstart();
        }
        stopped = false;
        stop() { this.stopped = true; }
        abort() { this.onend(); }
        result(text: string | string[], isFinal = true) {
          this.onresult({ results: [text].flat().map(transcript => ({ isFinal, 0: { transcript } })) });
        }
      }
      Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: LocalSpeech });
      host.dictate("Keep my words.");
    });
    await page.addStyleTag({ content: await file(import.meta.dir + "/../components/flow/areas/coach.css").text() });
    const tokens = await file(import.meta.dir + "/../app/globals.css").text();
    const day = tokens.match(/:root\s*\{[^{}]*--tp-paper:[^{}]*\}/)?.[0];
    if (!day) throw Error("Day tokens missing");
    await page.addStyleTag({ content: day + ":root{--font-newsreader: Georgia;}" });
    const flow = await file(import.meta.dir + "/../components/flow/flow.css").text();
    await page.addStyleTag({ content: flow.replace(/^@import .*$/gm, "") });
    await page.addStyleTag({ content: "*{box-sizing:border-box} .tf[data-tempo-flow]{display:block} .coach-space{background:var(--tp-paper);padding:var(--tp-space-4)}button{font:inherit}" });
    const button = page.getByRole("button", { name: "Dictate a sentence" });
    allowed = false;
    await button.click();
    await page.getByText(/Voice access is unavailable/).waitFor();
    expect(await page.evaluate(() => !!(window as Fixture).mic)).toBe(false);
    allowed = true;
    expect(await page.evaluate(() => (window as Fixture).checks)).toBe(0);
    await button.click();
    await page.getByText(/needs the English .* speech recognition pack/).waitFor();
    expect(await page.evaluate(() => (window as Fixture).installs)).toBe(0);
    await page.getByRole("button", { name: /Download and install/ }).click();
    await page.getByText(/installed. Select Dictate/).waitFor();
    expect(await page.evaluate(() => (window as Fixture).installs)).toBe(1);
    expect(await page.evaluate(() => {
      const host = window as Fixture;
      host.pack = "available";
      return [host.checks, !!host.mic];
    })).toEqual([1, false]);
    await page.evaluate(() => { (window as Fixture).pack = "unavailable"; });
    await button.click();
    await page.getByText(/On-device English dictation is unavailable/).waitFor();
    await page.evaluate(() => { (window as Fixture).pack = "downloading"; });
    await button.click();
    await page.getByText(/still downloading/).waitFor();
    await page.evaluate(() => { (window as Fixture).pack = "pending"; });
    await button.click();
    await page.getByText(/Checking on-device English/).waitFor();
    await page.clock.fastForward(31000);
    expect(await page.getByText(/Checking on-device English/).isVisible()).toBe(true);
    await page.getByRole("button", { name: "Cancel dictation" }).click();
    await page.evaluate(() => { (window as Fixture).pack = "available"; });
    const listen = async () => {
      await button.press("Enter");
      await page.getByText(/Listening on this device/).waitFor();
    };
    for (const [error, message] of [
      ["audio-capture", /No microphone/], ["service-not-allowed", /dictation is blocked/],
      ["no-speech", /No speech detected/], ["network", /dictation is unavailable/],
    ] as const) {
      await listen();
      const cancel = page.getByRole("button", { name: "Cancel dictation" });
      expect(await cancel.evaluate(el => document.activeElement === el &&
        document.getElementById(el.getAttribute("aria-describedby")!)?.tagName === "OUTPUT")).toBe(true);
      await page.evaluate(code => (window as Fixture).mic.onerror({ error: code }), error);
      await page.getByText(message).waitFor();
    }
    await listen();
    expect(await page.evaluate(() => {
      const { mic } = window as Fixture;
      mic.result("unfinished", false);
      return [mic.processLocally, mic.lang];
    })).toEqual([true, "en-US"]);
    await page.keyboard.press("Escape");
    await page.evaluate(() => (window as Fixture).mic.result("Too late."));
    await listen();
    await page.evaluate(() => (window as Fixture).mic.onerror({ error: "not-allowed" }));
    await page.getByText(/permission denied/).waitFor();
    await listen();
    await page.evaluate(() => (window as Fixture).mic.onend());
    await page.getByText(/No speech detected/).waitFor();
    await listen();
    await page.evaluate(() => (window as Fixture).dictate("Edited draft."));
    await page.getByText(/draft is unchanged/).waitFor();
    await page.evaluate(() => (window as Fixture).mic.result("Discard late result."));
    await listen();
    await page.evaluate(() => {
      const { mic } = window as Fixture;
      mic.result("  Every word.  ");
      mic.result("Duplicate.");
    });
    expect(await page.evaluate(() => (window as Fixture).appended)).toEqual(["Edited draft.  Every word.  "]);
    await listen();
    await page.evaluate(() => (window as Fixture).dictate("Edited draft.", "another-example"));
    await page.getByText(/draft is unchanged/).waitFor();
    await page.evaluate(() => (window as Fixture).mic.result("Stale words."));
    await listen();
    await page.evaluate(() => (window as Fixture).mic.result(["One", "page", ".", "  Next."]));
    expect(await page.evaluate(() => (window as Fixture).appended)).toEqual([
      "Edited draft.  Every word.  ", "Edited draft. One page.  Next.",
    ]);
    // Exercise the real composer, its tab draft store and the crisis gate.
    await page.evaluate(() => {
      document.querySelector("main")?.removeAttribute("class");
      (window as Fixture).coach();
    });
    const composer = page.getByRole("textbox", { name: "Message", exact: true });
    const add = page.getByRole("button", { name: "Add", exact: true });
    await page.getByRole("button", { name: "I’m stuck" }).click();
    const obstacle = page.getByLabel(/What is in the way/);
    await obstacle.fill("Keep the original");
    await page.evaluate(() => {
      const save = Storage.prototype.setItem;
      // A write that fails is tried once more at once. Here both fail.
      let fails = 2;
      Storage.prototype.setItem = function() {
        if (!--fails) Storage.prototype.setItem = save;
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      };
    });
    await obstacle.fill("Open a letter");
    expect(await page.getByText(/can’t keep your draft/).isVisible()).toBe(true);
    await page.getByRole("button", { name: "I’m stuck" }).click();
    await started.promise;
    await page.getByRole("button", { name: "Back to messages" }).click();
    await page.getByRole("button", { name: "I’m stuck" }).click();
    await obstacle.fill("I took too many pills");
    const crisisHelp = page.getByRole("heading", { name: "Help is available" });
    await crisisHelp.waitFor();
    const returned = page.waitForResponse(r => r.request().postDataJSON()?.op === "stuck");
    pending.resolve();
    await (await returned).finished();
    await page.getByText(/Finding one small step/).waitFor({ state: "hidden" });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await crisisHelp.count()).toBe(1);
    expect(await obstacle.inputValue()).toBe("I took too many pills");
    for (const words of ["My landlord wrote again and I cannot open the letter", "I took too many pills"]) {
      await obstacle.fill(words);
      const help = page.getByRole("heading", { name: "Help is available" });
      if (words.includes("pills")) await help.waitFor();
      await add.click();
      await button.waitFor();
      await page.getByRole("button", { name: "Back to step" }).click();
      expect(await obstacle.inputValue()).toBe(words);
      if (words.includes("pills")) {
        expect(await help.isVisible()).toBe(true);
        expect(await page.locator('a[href="tel:101"]').first().isVisible()).toBe(true);
      }
    }
    await page.getByRole("button", { name: "Back to messages" }).click();
    await composer.fill("Keep this line.\n");
    await add.click();
    await button.waitFor();
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 820 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const control of [button, page.getByRole("region", { name: "Device dictation" }).getByRole("status")]) {
        expect(await control.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
      }
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      if (process.env.TEMPO_VOICE_SHOTS) {
        await page.locator(".coach-scroll").screenshot({ path: process.env.TEMPO_VOICE_SHOTS + "/dictate-" + width + ".png" });
      }
    }
    await page.evaluate(() => { (window as Fixture).delayPermission = true; });
    await button.click();
    await page.getByText(/Waiting for the microphone/).waitFor();
    await page.clock.fastForward(31000);
    expect(await page.evaluate(() => (window as Fixture).mic.stopped)).toBe(false);
    await page.evaluate(() => {
      const host = window as Fixture;
      host.delayPermission = false;
      host.mic.onstart();
    });
    await page.getByText(/Listening on this device/).waitFor();
    await page.clock.fastForward(31000);
    expect(await page.evaluate(() => (window as Fixture).mic.stopped)).toBe(true);
    await page.evaluate(() => (window as Fixture).mic.result("Choose a page."));
    await page.getByText("Dictate a sentence").waitFor({ state: "hidden" });
    expect(await composer.inputValue()).toBe("Keep this line.\nChoose a page.");
    await page.evaluate(() => (window as Fixture).renderDraft(""));
    await page.getByText("Enable preview").waitFor();
    await page.evaluate(() => (window as Fixture).coach());
    expect(await composer.inputValue()).toBe("Keep this line.\nChoose a page.");
    await add.click();
    await listen();
    await page.evaluate(() => (window as Fixture).mic.result(["I swallowed", "a bottle of pills"]));
    await page.getByRole("heading", { name: "Help is available" }).waitFor();
    expect(await page.locator('a[href="tel:101"]').first().isVisible()).toBe(true);
    await page.setViewportSize({ width: 390, height: 820 });
    await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
    await add.click();
    await page.getByRole("button", { name: "Voice preview" }).press("Enter");
    const preview = page.getByRole("region", { name: "Voice preview" });
    const heading = preview.getByRole("heading", { name: "Voice preview" });
    expect(await heading.evaluate(el => document.activeElement === el)).toBe(true);
    await preview.getByText("Enable preview").press("Enter");
    expect(await preview.getByText("Hold to talk").evaluate(el => document.activeElement === el)).toBe(true);
    await play.press("Enter");
    await preview.getByRole("heading", { name: "Help is available" }).waitFor();
    for (const number of ["101", "1201"]) {
      const links = preview.locator('a[href="tel:' + number + '"]');
      expect(await links.count()).toBe(2);
      expect(await links.first().evaluate(el => {
        const rect = el.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === el;
      })).toBe(true);
    }
    expect(sent).toBe(0);
    await page.evaluate(() => fetch("/api/chat", {
      method: "POST", body: JSON.stringify({ op: "ask", text: "Counter probe" }),
    }).catch(() => null));
    expect(sent).toBe(1);
    await composer.fill("How do I start the letter?");
    await play.click();
    await preview.getByText(/browser reported speech start/).waitFor();
    const spoken = await page.evaluate(() => (window as Fixture).spoken);
    expect({ submitted, spoken, sent }).toEqual({
      submitted: "How do I start the letter?", spoken: response, sent: 2,
    });
    expect(await composer.inputValue()).toBe(submitted);
    await composer.fill("Wait for me.");
    const asked = page.waitForRequest(r => r.postDataJSON()?.text === "Wait for me.");
    await preview.getByText("Hold to talk").press("Space");
    const request = await asked;
    const aborted = page.waitForEvent("requestfailed", r => r === request);
    await preview.getByText("Interrupt").click();
    await aborted;
    interrupted.resolve();
    expect(await composer.inputValue()).toBe("Wait for me.");
    expect(await page.evaluate(() => (window as Fixture).spoken)).toBe(response);
    // 108 words at 150 wpm take 43.2 seconds. Count only finished utterances.
    await page.evaluate(() => {
      const host = window as Fixture;
      host.spoken = "";
      Object.assign(window.speechSynthesis, { speak(line: { text: string; onstart(): void; onend(): void }) {
        line.onstart();
        setTimeout(() => {
          if (!line.onend) return;
          host.spoken += (host.spoken ? " " : "") + line.text;
          line.onend();
        }, line.text.split(/\s+/).length * 400);
      } });
    });
    await composer.fill("Give me the plan");
    await play.click();
    await preview.getByText(plan).waitFor();
    await page.clock.runFor(45000);
    expect(await preview.getByRole("status").innerText()).toContain("browser reported speech start");
    expect(await page.evaluate(() => (window as Fixture).spoken)).toBe(plan);
    expect(await composer.inputValue()).toBe("Give me the plan");
    expect(sent).toBe(4);
    const backToStep = page.getByText("Back to step");
    if (await backToStep.isVisible()) await backToStep.click();
    await page.getByText("Back to messages").click();
    await page.locator(".tp-msg__text").filter({ hasText: response }).waitFor();
    await page.evaluate(() => (window as Fixture).renderDraft(""));
    await page.getByText("Enable preview").waitFor();
    await page.evaluate(() => {
      Object.defineProperty(window, "SpeechRecognition", { value: class {} });
      (window as Fixture).dictate("");
    });
    await page.getByText(/On-device English dictation is unavailable/).waitFor();
    expect(await button.count()).toBe(0);
    expect(maxMs).toBeLessThanOrEqual(1200);
  } finally {
    await browser.close();
  }
}, 30000);
