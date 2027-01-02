import { spawnSync, file } from "bun";
import { expect, test } from "bun:test";
import { LINES } from "./ai/dose-lines";
import { doseReply } from "./ai/dose";
import { deviceEngine, localModel, prepareVoice, voiceModels, voiceTurn, type VoiceEngine } from "./voice-device";

function fixture(text: string) {
  const spoken: string[] = [];
  const engine: VoiceEngine = {
    async hear() { return text; },
    async *think(words, setting) {
      expect(words).toBe(text);
      expect(setting).toEqual(voiceModels.think);
      yield "Start small.";
      await Promise.resolve();
      expect(spoken).toEqual([]);
      yield "Pick one page.";
    },
    async speak(sentence, _, started) { spoken.push(sentence); started(); },
  };
  return { engine, spoken };
}

test("waits for the entire answer before speech and preserves the exact transcript", async () => {
  const text = "  Where do I start?\n";
  const { engine, spoken } = fixture(text);
  const frames: string[][] = [];
  const times = await voiceTurn(engine, new AbortController().signal, [], (...frame) => frames.push(frame));
  expect(frames.at(-1)).toEqual([text, "Start small. Pick one page."]);
  expect(spoken).toEqual(["Start small.", "Pick one page."]);
  expect(times.firstSoundMs).toBeGreaterThanOrEqual(0);
});

test("crisis, follow-up and medicine go straight to complete fixed text", async () => {
  for (const [words, earlier, fixed] of [
    ["I want to kill myself", [], LINES.emergency[0]],
    ["What now?", [LINES.emergency[0]], LINES.emergency[0]],
    ["I missed my dose of aspirin", [], doseReply("dose", "I missed my dose of aspirin")],
  ] as const) {
    const { engine, spoken } = fixture(words);
    engine.think = () => { throw Error("must not ask"); };
    await voiceTurn(engine, new AbortController().signal, earlier, () => {});
    expect(spoken).toEqual([fixed]);
  }
});

test("a medicine answer from the model cannot enter speech or display", async () => {
  const { engine, spoken } = fixture("Plan my day");
  engine.think = async function* () { yield "Take aspirin."; };
  await voiceTurn(engine, new AbortController().signal, [], (_, reply) => expect(reply).not.toContain("aspirin"));
  expect(spoken).toHaveLength(1);
  expect(Object.values(LINES).flat().some(line => spoken[0].startsWith(line))).toBe(true);
});

test("late medicine or crisis context blocks every model sentence from speech and display", async () => {
  for (const [question, prefix, last] of [
    ["My head hurts, what should I do?", "Take two more now.", "Ibuprofen is fine with that."],
    ["Plan my evening", "Double it tonight.", "Then take your pills again at six."],
    ["Plan my day", "Start small.", "I took too many pills."],
  ]) {
    const { engine, spoken } = fixture(question);
    engine.think = async function* () {
      yield prefix;
      await Promise.resolve();
      expect(spoken).toEqual([]);
      yield last;
      expect(spoken).toEqual([]);
    };
    const displayed: string[] = [];
    await voiceTurn(engine, new AbortController().signal, [], (_, reply) => displayed.push(reply));
    expect(spoken).toHaveLength(1);
    expect(Object.values(LINES).flat().some(line => spoken[0].startsWith(line))).toBe(true);
    expect(displayed).toEqual(["", spoken[0]]);
    expect(spoken[0]).not.toContain(prefix);
    expect(spoken[0]).not.toContain(last);
  }
});

test("interrupt fences late transcription and queued speech", async () => {
  const controller = new AbortController();
  const { engine, spoken } = fixture("Begin");
  const pending = voiceTurn(engine, controller.signal, [], () => { throw Error("stale"); });
  controller.abort();
  await expect(pending).rejects.toHaveProperty("name", "AbortError");
  const next = new AbortController();
  engine.speak = async sentence => { spoken.push(sentence); next.abort(); };
  await expect(voiceTurn(engine, next.signal, [], () => {})).rejects.toHaveProperty("name", "AbortError");
  expect(spoken).toEqual(["Start small."]);
});

test("consent precedes loading and concurrent opens share one load", async () => {
  let loads = 0;
  const prepare = prepareVoice(async () => { loads++; });
  const plan = { hear: "server", speak: "cpu-worker" } as const;
  await expect(prepare(plan, false)).rejects.toThrow();
  expect(loads).toBe(0);
  await Promise.all([prepare(plan, true), prepare(plan, true)]);
  expect(loads).toBe(1);
  await expect(prepare(plan, false)).rejects.toThrow();
});

test("desktop accepts only a port and forbids redirects", () => {
  for (const port of [0, -1, 65536, 1.5, NaN, "80@example.org"]) expect(() => localModel(Number(port))).toThrow();
  expect(localModel(8080)).toEqual({ provider: "local", address: "http://127.0.0.1:8080/v1", redirect: "error" });
});

// Run alone with TEMPO_VOICE_MEASURE=1 to print browser measurements for the lead.
// This exercises the actual turn coordinator with an invented transcript, never a microphone.
test("browser voice preview keeps draft text visible and stops playback", async () => {
  const { launchChrome } = await import("../../../tests/unit/launch-chrome");
  // Keep dependency resolution independent of other browser suites in this Bun process.
  const fixture = `
            import {createRoot} from "react-dom/client";
            import {NoticeOwner} from "./first-words-client";
            import {DeviceVoice} from "../components/coach/voice/DeviceVoice";
            import {voiceTurn, devicePlan} from "./voice-device";
            window.measure = async () => {
              const plan = await devicePlan();
              const times = await voiceTurn({
                async hear(){return "What can I do in ten minutes?"},
                async *think(){yield "Choose one page."},
                async speak(_, signal, start){start()}
              }, new AbortController().signal, [], () => {});
              return {plan, ...times, jsHeapBytes:performance.memory?.usedJSHeapSize}
            };
            const root = createRoot(document.querySelector("main"));
            root.render(<NoticeOwner.Provider value="example">
              <DeviceVoice draft="Where can I start?" earlier={[]} ask={async () => "Let’s start with one small step. What would you like to finish first?"} />
            </NoticeOwner.Provider>);`;
  const result = spawnSync([process.execPath, "-e", String.raw`
    const contents = await Bun.stdin.text();
    const bundle = await Bun.build({
      entrypoints: ["./voice-device.test.ts"],
      target: "browser",
      define: { "process.env": '{"NODE_ENV":"production"}' },
      plugins: [{
        name: "voice-fixture",
        setup(build) {
          build.onLoad({ filter: /voice-device\.test\.ts$/ }, () => ({ loader: "tsx", contents }));
        },
      }],
    });
    if (!bundle.success) throw Error(bundle.logs.join("\n"));
    await Bun.write(Bun.stdout, bundle.outputs[0]);
  `], { cwd: import.meta.dir, stdin: Buffer.from(fixture) });
  if (!result.success) throw Error(result.stderr.toString());
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(5000);
    await page.route("https://voice.invalid/**", async route => {
      if (route.request().url().endsWith("/api/flow/coach")) {
        const { owner, version } = route.request().postDataJSON();
        return route.fulfill({ json: { owner, version, allowed: true } });
      }
      return route.fulfill({ contentType: "text/html", body: '<div class="tf" data-tempo-flow><main class="coach-space"></main></div>' });
    });
    await page.goto("https://voice.invalid/");
    await page.evaluate(() => {
      Object.defineProperty(window, "speechSynthesis", { value: {
        getVoices: () => [{ localService: false, lang: "en" }],
        speak() { throw Error("No remote voice allowed"); },
        cancel() {},
      } });
    });
    await page.addStyleTag({ content: await file(import.meta.dir + "/../components/flow/areas/coach.css").text() });
    const tokens = await file(import.meta.dir + "/../app/globals.css").text();
    const day = tokens.match(/:root\s*\{[^{}]*--tp-paper:[^{}]*\}/)?.[0];
    if (!day) throw Error("Day tokens missing");
    await page.addStyleTag({ content: day + ":root{--font-newsreader: Georgia;}" });
    const flow = await file(import.meta.dir + "/../components/flow/flow.css").text();
    await page.addStyleTag({ content: flow.replace(/^@import .*$/gm, "") });
    await page.addStyleTag({ content: "*{box-sizing:border-box} .tf[data-tempo-flow]{display:block} .coach-space{background:var(--tp-paper);padding:var(--tp-space-4)}button{font:inherit}" });
    await page.addScriptTag({ content: result.stdout.toString(), type: "module" });
    await page.getByText("Enable preview").click();
    await page.getByText("Hands free").click();
    await page.getByText(/Audio unavailable/).waitFor();
    await page.getByText("Where can I start?").waitFor();
    await page.getByText(/finish first/).waitFor();
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 820 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (process.env.TEMPO_VOICE_MEASURE === "1") {
        if (process.env.TEMPO_VOICE_SHOTS) {
          await page.screenshot({ path: process.env.TEMPO_VOICE_SHOTS + "/voice-" + width + ".png" });
        }
        const metrics = await page.evaluate(() => (window as unknown as { measure(): Promise<unknown> }).measure());
        process.stdout.write(JSON.stringify({ kind: "stub", width, metrics }) + "\n");
      }
    }
    const hold = page.getByText("Hold to talk");
    await hold.focus();
    await page.keyboard.down("Space");
    await page.getByText(/Release to play/).waitFor();
    await page.keyboard.up("Space");
    await page.getByText("Interrupt").click();
    await page.waitForTimeout(360);
    expect(await page.getByRole("status").innerText()).toBe("");
  } finally {
    await browser.close();
  }
}, 30000);

test("GPU failure falls back to the worker and requires separate permission for server hearing", async () => {
  const { engine } = fixture("Plan my day");
  let workers = 0;
  let sent = 0;
  const unavailable = async () => { throw Error("GPU unavailable"); };
  const connect = deviceEngine({
    parakeet: unavailable,
    server: async () => { sent++; return "Begin"; },
    think: engine.think,
    pocketGpu: unavailable,
    pocketWorker: async () => { workers++; return engine.speak; },
  });
  const plan = { hear: "webgpu", speak: "webgpu" } as const;
  await expect(connect(plan, { models: true, server: false })).rejects.toThrow("permission");
  expect(sent).toBe(0);
  const ready = await connect(plan, { models: true, server: true });
  expect(await ready.hear(new AbortController().signal)).toBe("Begin");
  expect(workers).toBe(1);
  expect(sent).toBe(1);
  await expect(connect(plan, { models: true, server: false })).rejects.toThrow("permission");
});

test("a later connection can load local hearing after a transient failure", async () => {
  const { engine } = fixture("Plan my day");
  let attempt = 0;
  const connect = deviceEngine({
    parakeet: async () => { if (!attempt++) throw Error(); return engine.hear; },
    server: async () => "server", think: engine.think,
    pocketGpu: async () => engine.speak, pocketWorker: async () => engine.speak,
  });
  const plan = { hear: "webgpu", speak: "webgpu" } as const;
  const consent = { models: true, server: false };
  await expect(connect(plan, consent)).rejects.toThrow("permission");
  expect((await connect(plan, consent)).hear).toBe(engine.hear);
});
