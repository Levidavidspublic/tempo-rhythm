import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { gzipSync } from "node:zlib";
import { launchChrome } from "../../../../../tests/unit/launch-chrome";

type Bench = Window &
  typeof import("./Portrait") &
  typeof import("../../../lib/voice-stubs") & { gc(): void };

const browserFixture = `
  import * as portraits from "./Portrait";
  import { pocketStub } from "../../../lib/voice-stubs";
  import { createRoot } from "react-dom/client";
  import { DeviceVoice } from "./DeviceVoice";
  import { NoticeOwner } from "../../../lib/first-words-client";
  Object.assign(window, portraits, { pocketStub });
  function pocket(voice, audio, node) {
    window.preset = voice;
    window.monitor = node;
    return pocketStub(audio, node, async () => {});
  }
  window.mount = () => createRoot(document.querySelector("main")).render(
    <NoticeOwner.Provider value="fictional">
      <div>
        <div><portraits.VoiceGuides /></div>
        <DeviceVoice draft="" earlier={[]} pocket={pocket} />
      </div>
    </NoticeOwner.Provider>
  );
`;

function fixture() {
  // Keep the bundler out of the long-lived test process. Earlier browser
  // suites can leave Bun with stale descriptors for imported packages.
  const bundle = spawnSync(
    [
      process.execPath,
      "--eval",
      `
    const result = await Bun.build({
      entrypoints: ["./portrait.test.tsx"], target: "browser",
      plugins: [{ name: "guide-fixture", setup(build) {
        build.onLoad({filter: /portrait[.]test[.]tsx$/}, () => ({
          loader: "tsx",
          contents: ${JSON.stringify(browserFixture)},
        }));
      }}],
    });
    if (!result.success) throw Error(result.logs.join());
    await Bun.write(Bun.stdout, result.outputs[0]);
  `,
    ],
    { cwd: import.meta.dir },
  );
  if (!bundle.success) throw Error(bundle.stderr.toString());
  return bundle;
}

// TEMPO_AVATAR_MEASURE=1 ../heavy bun test apps/web/components/coach/voice/portrait.test.tsx
test("six poses and audio-driven frames on accelerated and CPU surfaces", async () => {
  const bundle = fixture();
  for (const accelerated of [true, false]) {
    const browser = await launchChrome({
      args: [
        "--no-sandbox",
        "--enable-precise-memory-info",
        "--js-flags=--expose-gc",
        "--autoplay-policy=no-user-gesture-required",
        ...(accelerated
          ? [
              "--use-angle=swiftshader",
              "--enable-features=Vulkan",
              "--enable-unsafe-swiftshader",
              "--enable-unsafe-webgpu",
              "--use-vulkan=swiftshader",
            ]
          : [
              "--disable-gpu",
              "--disable-webgl",
              "--disable-accelerated-2d-canvas",
              "--disable-features=WebGPU",
            ]),
      ],
    });
    try {
      const page = await browser.newPage();
      await page.route("https://guide.invalid/", (r) =>
        r.fulfill({ contentType: "text/html", body: "<main></main>" }),
      );
      await page.goto("https://guide.invalid/");
      await page.addScriptTag({ content: bundle.stdout.toString() });
      const results = await page.evaluate(async (useGPU) => {
        const host = window as unknown as Bench;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 480;
        const c = canvas.getContext("2d", { willReadFrequently: true })!;
        const turn = new AbortController();
        const surface = useGPU
          ? await host.compositor(canvas, turn.signal, () => {
              throw Error("lost surface");
            })
          : undefined;
        document.body.append(surface?.canvas ?? canvas);
        const rows = [];
        const audio = new AudioContext();
        await audio.resume();
        const monitor = audio.createAnalyser();
        monitor.fftSize = 512;
        monitor.connect(audio.destination);
        const level = host.meter(monitor);
        // Prime the device clock before measuring any single guide.
        await host.pocketStub(audio, monitor, async () => {})("Warm up the output.", turn.signal, () => {});
        await new Promise((resolve) => setTimeout(resolve, 80));
        const heap = () => {
          host.gc();
          return (performance as Performance & { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize;
        };
        for (const guide of host.cast) {
          const poses = new Set<string>();
          for (const state of host.poses) {
            host.draw(c, guide, state, 0, 1);
            poses.add(canvas.toDataURL());
          }
          const count = poses.size;
          poses.clear();
          // Warm up the first upload before scheduling the short sound.
          surface?.present();
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const after = heap();
          await new Promise((resolve) => setTimeout(resolve, 150));
          let onset = 0,
            mouth = 0,
            last = -Infinity;
          const times: number[] = [];
          const speak = host.pocketStub(audio, monitor, async () => {
            const deadline = performance.now() + 300;
            while (level() < 0.01) {
              if (performance.now() > deadline) return;
              await new Promise((r) => setTimeout(r, 2));
            }
            onset = performance.now();
          });
          const sound = speak("Choose a page and start there.", turn.signal, () => {});
          while (times.length < 12) {
            const now = await new Promise<number>((r) => requestAnimationFrame(r));
            if (now - last < 1000 / 30) continue;
            last = now;
            const start = performance.now(),
              volume = level();
            host.draw(c, guide, "Speaking", now / 1000, volume);
            surface?.present();
            if (volume > 0.01 && onset && !mouth) mouth = performance.now();
            times.push(performance.now() - start);
          }
          await sound;
          rows.push({
            name: guide.name,
            kind: surface?.kind ?? "CPU",
            poses: count,
            frame: +(times.reduce((a, b) => a + b) / times.length).toFixed(2),
            heap: after,
            lag: mouth ? Math.round(mouth - onset) : null,
            guide,
          });
        }
        turn.abort();
        await audio.close();
        return rows;
      }, accelerated);
      expect(results).toHaveLength(12);
      for (const { guide, ...row } of results) {
        if (process.env.TEMPO_AVATAR_MEASURE)
          console.log(JSON.stringify({ ...row, gzip: gzipSync(JSON.stringify(guide)).length }));
        expect(row.poses).toBe(6);
        expect(guide.palette).toHaveLength(5);
        expect(["bill_boerst", "stuart_bell", "peter_yearsley", "caro_davy", "marius", "javert",
          "anna", "vera", "fantine", "eponine", "azelma"]).toContain(guide.voice);
        expect(guide.age).toBeGreaterThanOrEqual(25);
        expect(guide.age).toBeLessThanOrEqual(65);
      }
    } finally {
      await browser.close();
    }
  }
}, 90000);

test("the paper outside the drawing stays transparent between frames", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: fixture().stdout.toString() });
    const edges = await page.evaluate(() => {
      const host = window as unknown as Bench;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 200;
      const c = canvas.getContext("2d", { willReadFrequently: true })!;
      c.fillRect(0, 0, 200, 200);
      host.draw(c, host.cast[0], "Idle", 0, 0);
      return c.getImageData(0, 0, 30, 30).data.some((v, i) => i % 4 === 3 && v);
    });
    expect(edges).toBe(false);
  } finally {
    await browser.close();
  }
});

test("every pose leaves room for hats, scarves and props at both sway extremes", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: fixture().stdout.toString() });
    const clipped = await page.evaluate(() => {
      const host = window as unknown as Bench;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 200;
      const c = canvas.getContext("2d", { willReadFrequently: true })!;
      const touches = (x: number, y: number, w: number, h: number) =>
        c.getImageData(x, y, w, h).data.some((v, i) => i % 4 === 3 && v);
      return host.cast.filter(g => host.poses.some(pose => [1, 3, 5, 7].some(k => {
        host.draw(c, g, pose, k * Math.PI / (2 * 1.65), 1);
        return touches(0, 0, 200, 3) || touches(0, 197, 200, 3) ||
          touches(0, 0, 3, 200) || touches(197, 0, 3, 200);
      }))).map(g => g.name);
    });
    expect(clipped).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("each guide has a licensed Pocket preset and no preset serves more than three guides", async () => {
  const { cast } = await import("./Portrait");
  const uses = new Map<string, number>();
  for (const { voice, license } of cast) {
    uses.set(voice, (uses.get(voice) ?? 0) + 1);
    expect(uses.get(voice)).toBeLessThanOrEqual(3);
    expect(license).toContain("https://huggingface.co/kyutai/tts-voices");
    if (license.startsWith("CC0")) {
      expect(["bill_boerst", "stuart_bell", "peter_yearsley", "caro_davy", "marius", "javert"]).toContain(voice);
    } else {
      expect(["anna", "vera", "fantine", "eponine", "azelma"]).toContain(voice);
      expect(license).toContain("https://creativecommons.org/licenses/by/4.0/");
      expect(license).toContain("https://doi.org/10.7488/ds/2645");
    }
  }
});

async function openPreview(page: import("@playwright/test").Page) {
  page.setDefaultTimeout(8000);
  await page.route("https://guide.invalid/**", r => r.request().method() === "POST"
    ? r.fulfill({ json: { ...r.request().postDataJSON(), allowed: true } })
    : r.fulfill({ contentType: "text/html", body: "<main></main>" }));
  await page.goto("https://guide.invalid/");
  await page.addScriptTag({ content: fixture().stdout.toString() });
  await page.evaluate(() => (window as unknown as Window & { mount(): void }).mount());
  await page.getByText("Enable preview").click();
  await page.getByText("Hands free").waitFor();
}

test("Voice guide has two columns at 390, accessible names, pictures and keyboard selection", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await openPreview(page);
    const group = page.getByRole("radiogroup", { name: "Voice guide" });
    const choices = group.getByRole("radio");
    expect(await choices.count()).toBe(14);
    expect(await group.locator("canvas, .mascot").count()).toBe(13);
    const first = group.getByRole("radio", { name: /No character/ });
    expect(await first.isChecked()).toBe(true);
    const rows = await group.locator("label").evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().top));
    expect(new Set(rows).size).toBe(7);
    expect(await group.locator("label > span:last-child").evaluateAll(nodes => nodes.every(node =>
      node.getBoundingClientRect().height <= Math.ceil(parseFloat(getComputedStyle(node).lineHeight)),
    ))).toBe(true);
    await first.press("ArrowRight");
    const aron = group.getByRole("radio", { name: /Aron.*lighthouse keeper/ });
    expect(await aron.isChecked()).toBe(true);
    await aron.press("ArrowDown");
    expect(await group.getByRole("radio", { name: /Juno/ }).isChecked()).toBe(true);
    await page.getByText("Done", { exact: true }).click();
    await page.getByText("Juno · Idle").waitFor();
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    await browser.close();
  }
});

test("the selected preset and the playing Pocket analyser reach the same Coach turn", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await openPreview(page);
    await page.getByRole("radio", { name: /Juno/ }).check();
    await page.getByText("Done", { exact: true }).click();
    await page.evaluate(() => {
      const read = AnalyserNode.prototype.getFloatTimeDomainData;
      AnalyserNode.prototype.getFloatTimeDomainData = function(data) {
        read.call(this, data);
        const host = window as Window & { monitor?: AnalyserNode; heard?: boolean };
        if (host.monitor === this && data.some(v => v !== 0)) host.heard = true;
      };
    });
    await page.getByText("Hands free").click();
    await page.waitForFunction(() => (window as Window & { heard?: boolean }).heard);
    expect(await page.evaluate(() => (window as Window & { preset?: string }).preset)).toBe("azelma");
    await page.getByText("Interrupt").click();
    await page.getByText("Juno · Idle").waitFor();
    await page.waitForFunction(() =>
      (window as Window & { monitor?: AnalyserNode }).monitor?.context.state === "closed");
  } finally {
    await browser.close();
  }
});

test("Interrupt cancels a guide sample even when the main voice is idle", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await openPreview(page);
    await page.evaluate(() => {
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
      Object.defineProperty(window, "speechSynthesis", { value: {
        getVoices: () => [{ localService: true, lang: "en" }],
        speak(line: { onstart(): void }) { line.onstart(); },
        cancel() { document.body.dataset.cancelled = "yes"; },
      } });
    });
    await page.getByRole("radio", { name: /Marit/ }).check();
    await page.getByText("Done", { exact: true }).click();
    await page.getByText("Try device voice").click();
    await page.getByText("Marit · Speaking").waitFor();
    await page.getByText("Interrupt").click();
    expect(await page.locator("body").getAttribute("data-cancelled")).toBe("yes");
    await page.getByText("Marit · Idle").waitFor();
  } finally {
    await browser.close();
  }
});
