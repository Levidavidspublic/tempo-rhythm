import { file, spawnSync, Transpiler } from "bun";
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
  window.demo = () => {
    const root = createRoot(document.querySelector("main"));
    const guide = portraits.cast.find(g => g.name === "Liora");
    window.framesDrawn = [];
    function track(...args) {
      window.framesDrawn.push([performance.now(), args[2]]);
      portraits.draw(...args);
    }
    window.pose = state => root.render(<portraits.Portrait guide={guide} state={state} drawFrame={track} />);
    window.pose("Idle");
  };
  function pocket(voice, audio, node) {
    window.preset = voice;
    window.monitor = node;
    return pocketStub(audio, node, async () => {});
  }
  window.mount = () => createRoot(document.querySelector("main")).render(
    <NoticeOwner.Provider value="fictional">
      <div>
        <div><portraits.VoiceGuides /></div>
        <DeviceVoice ask={async () => "Let’s start with one small step. What would you like to finish first?"} draft={window.testDraft ?? "Help me start."} earlier={[]} pocket={window.deviceOnly ? undefined : pocket} />
      </div>
    </NoticeOwner.Provider>
  );
`;

function fixture(avatars = true) {
  // Keep the bundler out of the long-lived test process. Earlier browser
  // suites can leave Bun with stale descriptors for imported packages.
  const bundle = spawnSync(
    [
      process.execPath,
      "--eval",
      `
    const result = await Bun.build({
      entrypoints: ["./portrait.test.tsx"], target: "browser",
      define: { "process.env.NEXT_PUBLIC_TEMPO_AVATARS": ${avatars ? JSON.stringify(JSON.stringify("1")) : '"undefined"'} },
      loader: { ".css": "text" },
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

async function servePictures(page: import("@playwright/test").Page) {
  await page.route("https://guide.invalid/public/portraits/*.webp", (r) => {
    const file = new URL(r.request().url()).pathname.split("/").pop();
    return r.fulfill({
      path: `${import.meta.dir}/../../../public/portraits/${file}`,
      contentType: "image/webp",
    });
  });
}

async function studio(page: import("@playwright/test").Page) {
  await page.route("https://guide.invalid/", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await servePictures(page);
  await page.goto("https://guide.invalid/");
  await page.addStyleTag({ path: `${import.meta.dir}/portraits.css` });
}

test("patch borders stay registered across all expressions and mouth openings", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await studio(page);
    await page.addScriptTag({ content: fixture().stdout.toString() });
    const results = await page.evaluate(async () => {
      const host = window as unknown as Bench;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 768;
      const c = canvas.getContext("2d", { willReadFrequently: true })!;
      const rows = [];
      for (const guide of host.cast) {
        await host.loadPortrait(c, guide);
        const { eyes, lips } = guide.art;
        function frame(state: "Speaking" | "Idle" | "Glad" | "Thinking", volume: number, blink = false) {
          c.save();
          if (state === "Thinking") {
            c.translate(384, 384);
            c.rotate(0.034);
            c.translate(-384, -384);
          }
          host.draw(c, guide, state, 0, volume, blink);
          c.restore();
          return c.getImageData(0, 0, 768, 768).data;
        }
        const base = frame("Idle", 0);
        const small = frame("Speaking", 0.2);
        const wide = frame("Speaking", 1);
        const changed = [
          frame("Idle", 0, true),
          small,
          wide,
          frame("Glad", 0),
          frame("Thinking", 0, false),
        ].map((pixels) => {
          let inside = 0,
            seam = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const x = (((i / 4) % 768) - 48) / 0.875;
            const y = (Math.floor(i / 3072) - 48) / 0.875;
            const error = Math.max(
              Math.abs(pixels[i] - base[i]),
              Math.abs(pixels[i + 1] - base[i + 1]),
              Math.abs(pixels[i + 2] - base[i + 2]),
              Math.abs(pixels[i + 3] - base[i + 3]),
            );
            if (error <= 5) continue;
            if ([eyes, lips].some(([a, b, w, h]) => x > a + 1 && x < a + w - 1 && y > b + 1 && y < b + h - 1))
              inside++;
            else seam++;
          }
          if (seam) throw Error(`${guide.name} moved ${seam} pixels outside the face`);
          return inside;
        });
        rows.push({
          changed,
          different: wide.some((v, i) => v !== small[i]),
          silent: frame("Speaking", 0).every((v, i) => v === base[i]),
        });
      }
      return rows;
    });
    expect(results).toHaveLength(12);
    for (const result of results) {
      expect(result.different).toBe(true);
      expect(result.silent).toBe(true);
      expect(result.changed.every((n) => n > 50)).toBe(true);
    }
  } finally {
    await browser.close();
  }
}, 30000);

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
      await studio(page);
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
        if (useGPU && !surface) throw Error("No accelerated surface");
        const display = surface?.canvas ?? canvas;
        document.body.append(display);
        const snapshot = document.createElement("canvas");
        snapshot.width = snapshot.height = canvas.width;
        const pixels = snapshot.getContext("2d", { willReadFrequently: true })!;
        function presented(t = 0) {
          surface?.present(t);
          pixels.clearRect(0, 0, snapshot.width, snapshot.height);
          pixels.drawImage(display, 0, 0);
          const data = pixels.getImageData(160, 160, 160, 160).data;
          if (!data.some((v, i) => i % 4 === 3 && v > 128))
            throw Error("Blank portrait on " + (surface?.kind ?? "CPU"));
          return snapshot.toDataURL();
        }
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
          await host.loadPortrait(c, guide);
          if (guide === host.cast[0]) {
            // Hold the source still to isolate mesh motion. Read the CPU translation
            // separately so sway cannot mask periodic breathing or vice versa.
            const positions: number[][] = [];
            const translate = c.translate;
            c.translate = (x, y) => {
              positions.push([x, y]);
              translate.call(c, x, y);
            };
            const period = 2 * Math.PI / 0.87;
            for (const t of [1, 1 + period, 1 + 2 * Math.PI / 1.65])
              host.draw(c, guide, "Idle", t, 0);
            c.translate = translate;
            const repeats = [
              surface && presented(1) === presented(1 + period) && "mesh",
              Math.abs(positions[0][0] - positions[1][0]) < 1e-8 && "sway",
              Math.abs(positions[0][1] - positions[2][1]) < 1e-8 && "breath",
            ].filter(Boolean);
            if (repeats.length) throw Error("Repeating motion: " + repeats.join(", "));
          }
          const poses = new Set<string>();
          for (const state of host.poses) {
            host.draw(c, guide, state, 0, 1);
            poses.add(presented());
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
            surface?.present(now / 1000);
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
        const sizes = ["base", "faces", "thumb"].map(
          (part) => file(`${import.meta.dir}/../../../public/portraits/${guide.name}-${part}.webp`).size,
        );
        const bytes = sizes.reduce((a, b) => a + b);
        expect(bytes).toBeLessThanOrEqual(180000);
        if (process.env.TEMPO_AVATAR_MEASURE)
          console.log(JSON.stringify({ ...row, bytes, gzip: gzipSync(JSON.stringify(guide)).length }));
        expect(row.poses).toBe(6);
        expect(guide.palette).toHaveLength(5);
        expect([
          "bill_boerst",
          "stuart_bell",
          "peter_yearsley",
          "caro_davy",
          "marius",
          "javert",
          "anna",
          "vera",
          "fantine",
          "eponine",
          "azelma",
        ]).toContain(guide.voice);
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
    await studio(page);
    await page.addScriptTag({ content: fixture().stdout.toString() });
    const edges = await page.evaluate(async () => {
      const host = window as unknown as Bench;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 200;
      const c = canvas.getContext("2d", { willReadFrequently: true })!;
      await host.loadPortrait(c, host.cast[0]);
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
    await studio(page);
    await page.addScriptTag({ content: fixture().stdout.toString() });
    const clipped = await page.evaluate(async () => {
      const host = window as unknown as Bench;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 200;
      const c = canvas.getContext("2d", { willReadFrequently: true })!;
      const touches = (x: number, y: number, w: number, h: number) =>
        c.getImageData(x, y, w, h).data.some((v, i) => i % 4 === 3 && v);
      const bad = [];
      for (const g of host.cast) {
        await host.loadPortrait(c, g);
        if (
          host.poses.some((pose) =>
            [1, 3, 5, 7].some((k) => {
              host.draw(c, g, pose, (k * Math.PI) / (2 * 1.65), 1);
              return (
                touches(0, 0, 200, 3) ||
                touches(0, 197, 200, 3) ||
                touches(0, 0, 3, 200) ||
                touches(197, 0, 3, 200)
              );
            }),
          )
        )
          bad.push(g.name);
      }
      return bad;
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
      expect(["bill_boerst", "stuart_bell", "peter_yearsley", "caro_davy", "marius", "javert"]).toContain(
        voice,
      );
    } else {
      expect(["anna", "vera", "fantine", "eponine", "azelma"]).toContain(voice);
      expect(license).toContain("https://creativecommons.org/licenses/by/4.0/");
      expect(license).toContain("https://doi.org/10.7488/ds/2645");
    }
  }
});

async function openPreview(page: import("@playwright/test").Page, beforeOpen?: () => void, avatars = true) {
  page.setDefaultTimeout(8000);
  await page.route("https://guide.invalid/**", (r) =>
    r.request().method() === "POST"
      ? r.fulfill({ json: { ...r.request().postDataJSON(), allowed: true } })
      : r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await servePictures(page);
  await page.goto("https://guide.invalid/");
  await page.addStyleTag({ path: `${import.meta.dir}/portraits.css` });
  await page.addScriptTag({ content: fixture(avatars).stdout.toString() });
  await page.evaluate(() => (window as unknown as Window & { mount(): void }).mount());
  await page.getByText("Enable preview").waitFor();
  beforeOpen?.();
  await page.getByText("Enable preview").click();
  await page.getByText("Hands free").waitFor();
}

test("tone preview never reports speech timing", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => Object.assign(window, { deviceOnly: true }));
    await openPreview(page);
    await page.getByRole("radio", { name: /Juno/ }).check();
    await page.getByText("Test mouth movement with a tone").click();
    await page.getByText(/speech start|Tone test complete/).waitFor();
    expect(await page.locator("output").innerText()).toBe("Tone test complete · simulated audio");
  } finally {
    await browser.close();
  }
}, 15000);

test("emergency playback survives hiding a guide but stops on actual host removal", async () => {
  const browser = await launchChrome({});
  try {
    for (const remove of [false, true]) {
      const page = await browser.newPage();
      await page.addInitScript(() => {
        Object.assign(window, { deviceOnly: true, testDraft: "I took too many pills" });
        const spoken: string[] = [];
        let finishing = false;
        Object.assign(window, { spoken });
        Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {
          constructor(public text: string) {}
        } });
        Object.defineProperty(window, "speechSynthesis", { value: {
          getVoices: () => [{ localService: true, lang: "en" }],
          speak(line: { text: string; onstart(): void; onend?(): void }) {
            spoken.push(line.text);
            line.onstart();
            // The device reads the checked reply one sentence at a time.
            if (finishing) queueMicrotask(() => line.onend?.());
            else Object.assign(window, { finish: () => { finishing = true; line.onend?.(); } });
          },
          cancel() { document.body.dataset.cancelled = "yes"; },
        } });
      });
      await openPreview(page);
      await page.getByRole("radio", { name: /Juno/ }).check();
      await page.getByText("Hands free").click();
      await page.getByRole("alert").waitFor();
      expect(await page.locator("[data-voice-guides] canvas").count()).toBe(0);
      expect(await page.locator("body").getAttribute("data-cancelled")).toBeNull();
      if (remove) {
        await page.locator("[data-voice-guides]").evaluate(node => node.remove());
        await page.locator("body[data-cancelled=yes]").waitFor();
      } else {
        await page.evaluate(() => (window as unknown as Window & { finish(): void }).finish());
        await page.getByText(/browser reported speech start/).waitFor();
        const spoken = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.join(" "));
        expect(spoken).toContain("101");
        expect(spoken).toContain("1201");
      }
      expect(await page.getByRole("alert").count()).toBe(1);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 20000);

test("missing thumbnails and portraits show fallbacks and switching guide recovers", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = function () {
        return this.src.includes("Liora-") ? Promise.reject(Error("decode")) : decode.call(this);
      };
    });
    await openPreview(page);
    await page.getByRole("radio", { name: /Liora/ }).check();
    await page.waitForFunction(() => /Liora · (Ready|Portrait unavailable)/.test(document.body.innerText));
    expect(await page.getByText("Liora · Ready").count()).toBe(0);
    await page.getByText("Liora · Portrait unavailable").waitFor();
    await page.getByText("We couldn’t load this portrait.").waitFor();
    await page.getByText("Image unavailable", { exact: true }).waitFor();
    expect(await page.getByRole("button", { name: "Liora’s book" }).count()).toBe(0);
    await page.getByRole("radio", { name: /Aron/ }).check();
    await page.getByText("Aron · Ready").waitFor();
    await page.getByRole("button", { name: "Aron’s lantern" }).waitFor();
  } finally {
    await browser.close();
  }
}, 15000);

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
    const rows = await group
      .locator("label")
      .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().top));
    expect(new Set(rows).size).toBe(7);
    expect(
      await group
        .locator("label > span:last-child")
        .evaluateAll((nodes) =>
          nodes.every(
            (node) =>
              node.getBoundingClientRect().height <= Math.ceil(parseFloat(getComputedStyle(node).lineHeight)),
          ),
        ),
    ).toBe(true);
    await first.press("ArrowRight");
    const aron = group.getByRole("radio", { name: /Aron.*lighthouse keeper/ });
    expect(await aron.isChecked()).toBe(true);
    await aron.press("ArrowDown");
    expect(await group.getByRole("radio", { name: /Juno/ }).isChecked()).toBe(true);
    await page.getByText("Done", { exact: true }).click();
    await page.getByText("Juno · Ready").waitFor();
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
      AnalyserNode.prototype.getFloatTimeDomainData = function (data) {
        read.call(this, data);
        const host = window as Window & { monitor?: AnalyserNode; heard?: boolean };
        if (host.monitor === this && data.some((v) => v !== 0)) host.heard = true;
      };
    });
    await page.getByText("Hands free").click();
    await page.waitForFunction(() => (window as Window & { heard?: boolean }).heard);
    expect(await page.evaluate(() => (window as Window & { preset?: string }).preset)).toBe("azelma");
    await page.getByText("Interrupt").click();
    await page.getByText("Juno · Ready").waitFor();
    await page.waitForFunction(
      () => (window as Window & { monitor?: AnalyserNode }).monitor?.context.state === "closed",
    );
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
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          getVoices: () => [{ localService: true, lang: "en" }],
          speak(line: { onstart(): void }) {
            line.onstart();
          },
          cancel() {
            document.body.dataset.cancelled = "yes";
          },
        },
      });
    });
    await page.getByRole("radio", { name: /Marit/ }).check();
    await page.getByText("Done", { exact: true }).click();
    await page.getByText("Try device voice").click();
    await page.getByText("Marit · Speaking").waitFor();
    await page.getByText("Interrupt").click();
    expect(await page.locator("body").getAttribute("data-cancelled")).toBe("yes");
    await page.getByText("Marit · Ready").waitFor();
  } finally {
    await browser.close();
  }
});

test("only thumbnails load at preview open and the book responds to keyboard and pointer", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const files: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/portraits/")) files.push(r.url().split("/").pop()!);
    });
    await openPreview(page, () => expect(files).toEqual([]));
    await page.waitForFunction(() => {
      const canvases = Array.from(document.querySelectorAll("canvas"));
      return (
        canvases.length === 12 &&
        canvases.every((canvas) => canvas.getContext("2d")?.getImageData(80, 80, 1, 1).data[3])
      );
    });
    expect(files).toHaveLength(12);
    expect(files.every((file) => file.endsWith("-thumb.webp"))).toBe(true);
    await page.getByRole("radio", { name: /Liora/ }).check();
    await page.getByText("Done", { exact: true }).click();
    const book = page.getByRole("button", { name: "Liora’s book" });
    for (let i = 0; i < 4; i++) await book.press("Enter");
    expect(await book.getAttribute("aria-expanded")).toBe("false");
    await book.press("Space");
    await page.getByText(/You are absolutely right/).waitFor();
    await book.click();
    expect(await page.getByText(/You are absolutely right/).count()).toBe(0);
    expect(files.slice(12).sort()).toEqual(["Liora-base.webp", "Liora-faces.webp"]);
    const canvas = page.locator("canvas:visible");
    const still = await canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL());
    await page.waitForTimeout(180);
    expect(await canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL())).toBe(still);
    for (let i = 0; i < 5; i++) await book.click();
    await page.evaluate(() => {
      const help = document.createElement("div");
      help.setAttribute("role", "dialog");
      help.innerHTML = '<div role="alert">Help</div>';
      document.body.append(help);
    });
    await book.waitFor({ state: "detached" });
    expect(await page.getByText(/You are absolutely right/).count()).toBe(0);
    expect(await page.getByText("Rules first").count()).toBe(0);
  } finally {
    await browser.close();
  }
});

test("Liora pauses when hidden, calm or reduced, and resumes on one frame loop", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await studio(page);
    await page.addScriptTag({ content: fixture().stdout.toString() });
    type Demo = Window & { demo(): void; pose(pose: string): void; framesDrawn: [number, string][] };
    await page.evaluate(() => (window as unknown as Demo).demo());
    await page.waitForFunction(() => (window as unknown as Demo).framesDrawn.length >= 5);
    async function still() {
      const count = () => page.evaluate(() => (window as unknown as Demo).framesDrawn.length);
      const n = await count();
      await page.waitForTimeout(160);
      expect(await count()).toBe(n);
    }
    async function visibility(value: boolean) {
      await page.evaluate((hidden) => {
        Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
        document.dispatchEvent(new Event("visibilitychange"));
      }, value);
    }
    await visibility(true);
    await still();
    await visibility(false);
    await page.evaluate(() => (window as unknown as Demo).pose("Calm"));
    await page.waitForFunction(() => (window as unknown as Demo).framesDrawn.at(-1)?.[1] === "Calm");
    await still();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => (window as unknown as Demo).pose("Listening"));
    await page.waitForFunction(() => (window as unknown as Demo).framesDrawn.at(-1)?.[1] === "Listening");
    await still();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForFunction(
      () => (window as unknown as Demo).framesDrawn.filter(([, state]) => state === "Listening").length >= 6,
    );
    const times = await page.evaluate(() => (window as unknown as Demo).framesDrawn.slice(-5).map(([time]) => time));
    expect(times[4] - times[0]).toBeGreaterThan(95);
  } finally {
    await browser.close();
  }
});

test("without the avatar switch voice preview requests no portraits", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    const images: string[] = [];
    page.on("request", r => {
      if (r.url().includes("/portraits/")) images.push(r.url());
    });
    await openPreview(page, undefined, false);
    expect(await page.locator("[data-voice-guides]").count()).toBe(0);
    expect(images).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("choosing a guide keeps the full portrait above a two-line composer", async () => {
  const browser = await launchChrome({});
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
      await openPreview(page);
      await page.addStyleTag({ content: "main { overflow-y: auto; height: calc(100dvh - 248px) }" });
      await page.evaluate(() => {
        const draft = document.createElement("textarea");
        draft.value = "first\nsecond";
        document.body.append(draft);
      });
      for (const { name } of (await import("./Portrait")).cast) {
        await page.getByRole("radio", { name: new RegExp(name) }).check();
        await page.getByText(`${name} · Ready`, { exact: true }).waitFor();
        const selector = "[data-voice-guides] canvas:not([role=radiogroup] canvas)";
        await page.locator(selector).waitFor();
        // The compositor can swap canvases. Read the current one and the thread in one frame.
        const visible = await page.evaluate((selector) => {
          const box = document.querySelector(selector)!.getBoundingClientRect();
          const thread = document.querySelector("main")!.getBoundingClientRect();
          return box.height > 0 && box.top >= thread.top && box.bottom <= thread.bottom;
        }, selector);
        expect({ width, name, visible }).toEqual({ width, name, visible: true });
        expect(await page.locator("textarea").inputValue()).toBe("first\nsecond");
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 30000);

test("all four edges fade before the portrait leans", async () => {
  const browser = await launchChrome({});
  try {
    const page = await browser.newPage();
    await studio(page);
    await page.addScriptTag({ content: fixture().stdout.toString() });
    const cuts = await page.evaluate(async () => {
      const host = window as unknown as Bench;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 768;
      const c = canvas.getContext("2d", { willReadFrequently: true })!;
      const hard = [];
      for (const guide of host.cast) {
        await host.loadPortrait(c, guide);
        host.draw(c, guide, "Idle", 0, 0);
        // At rest the art fills the central 87.5% of the square.
        const alpha = (x: number, y: number, w: number, h: number) =>
          c.getImageData(x, y, w, h).data.some((v, i) => i % 4 === 3 && v > 32);
        if (alpha(48, 48, 672, 1) || alpha(48, 719, 672, 1) ||
            alpha(48, 48, 1, 672) || alpha(719, 48, 1, 672)) hard.push(guide.name);
      }
      return hard;
    });
    expect(cuts).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);

test("Coach does not statically load optional voice tools or portraits", async () => {
  const parser = new Transpiler({ loader: "tsx" });
  for (const path of ["../../flow/Coach.tsx", "../../chat/UniversalChat.tsx", "../../chat/CoachThread.tsx"]) {
    const source = await file(`${import.meta.dir}/${path}`).text();
    const eager = parser.scanImports(source).filter(({ kind, path }) =>
      kind === "import-statement" && path.includes("/coach/voice/"),
    );
    expect({ path, eager }).toEqual({ path, eager: [] });
  }
});
