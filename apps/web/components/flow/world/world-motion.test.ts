import * as Bun from "bun";
import { expect, test } from "bun:test";
import { chromium } from "@playwright/test";
import { launchChrome } from "../../../../../tests/unit/launch-chrome";

test("one entrance and one ring per completion, including preference changes", async () => {
  // Keep the fixture build separate from other suites' Bun plugins.
  const bundle = fixture();
  const css = await Bun.file(import.meta.dir + "/world.css").text();
  const browser = await launchChrome({ executablePath: Bun.which("chromium") ?? chromium.executablePath() });
  try {
    for (const mode of ["normal", "system", "tempo"]) {
      const page = await browser.newPage({
        reducedMotion: mode === "system" ? "reduce" : "no-preference",
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      });
      const moving = mode === "normal";
      await page.setContent(`<style>${css}</style><body data-still="${mode === "tempo"}"></body>`);
      await page.evaluate(() => {
        document.addEventListener("transitionrun", (event) => {
          if (event.propertyName === "opacity" || event.propertyName === "translate") {
            document.title = [document.title, event.propertyName].filter(Boolean).join(" ");
          }
        });
      });
      await page.addScriptTag({ content: bundle });
      const tick = page.getByText("Tick");
      const ring = page.locator(".ring");
      const settle = () => page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        await Promise.all(document.getAnimations().map((a) => a.finished));
        await new Promise(requestAnimationFrame);
        return document.title;
      });
      await tick.waitFor();
      const entrance = moving ? "translate" : "";
      expect(await settle()).toBe(entrance);
      expect(await ring.count()).toBe(0);
      expect(await page.locator("section").evaluate(el => getComputedStyle(el).translate)).toBe("none");
      expect(await page.locator("svg").evaluateAll(nodes => nodes.map(el =>
        [el.clientWidth === el.parentElement?.clientWidth, getComputedStyle(el).pointerEvents]
      ))).toEqual(Array(3).fill([true, "none"]));
      await tick.tap();
      await tick.focus();
      await page.keyboard.press("Space");
      await ring.waitFor({ state: "attached" });
      expect(await tick.evaluate(el => el === document.activeElement)).toBe(true);
      const once = moving ? "translate opacity" : "";
      expect(await settle()).toBe(once);
      expect(await ring.evaluate(el => {
        const s = getComputedStyle(el);
        return [s.pointerEvents, s.opacity, s.scale, el.getAnimations().length];
      })).toEqual(["none", "0", "none", 0]);
      await page.getByText("Render").click();
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.evaluate(() => { document.body.dataset.still = "false"; });
      expect(await settle()).toBe(once);
      await tick.tap();
      await tick.tap();
      expect(await settle()).toBe(moving ? "translate opacity opacity" : "opacity");
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 30000);

test("a successful TaskRow move rings at the original checkbox only", async () => {
  const bundle = fixture();
  const css = await Bun.file(import.meta.dir + "/world.css").text();
  const browser = await launchChrome({ executablePath: Bun.which("chromium") ?? chromium.executablePath() });
  try {
    for (const mode of ["normal", "system", "tempo"]) {
      const page = await browser.newPage({ reducedMotion: mode === "system" ? "reduce" : "no-preference" });
      page.setDefaultTimeout(4000);
      await page.setContent(`<style>${css} input{width:32px;height:32px}</style><body data-move></body>`);
      await page.evaluate((still) => {
        document.body.dataset.still = String(still);
        document.addEventListener("transitionrun", (event) => {
          const el = event.target;
          if (!(el instanceof HTMLElement) || !el.matches(".tp-world-ripple") || event.propertyName !== "opacity") return;
          // Compare exact layout coordinates, then the rendered center when scale finishes.
          const style = el.computedStyleMap();
          const px = (key: string) => (style.get(key) as CSSUnitValue).value;
          document.title += JSON.stringify([
            px("left") + px("width") / 2,
            px("top") + px("height") / 2,
            getComputedStyle(el).pointerEvents,
            getComputedStyle(el).transformOrigin,
          ]);
          const scale = el.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === "scale");
          void scale?.finished.then(() => {
            const rect = el.getBoundingClientRect();
            document.title += JSON.stringify([rect.x + rect.width / 2, rect.y + rect.height / 2]);
          });
        });
      }, mode === "tempo");
      await page.addScriptTag({ content: bundle });
      const open = page.locator("section").first().getByRole("checkbox");
      const completed = page.locator("section").last().getByRole("checkbox");
      const settle = () => page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        await Promise.all(document.getAnimations().map(a => a.finished));
        await new Promise(requestAnimationFrame);
        return document.title;
      });
      await open.waitFor({ timeout: 3000 });
      expect(await settle()).toBe("");
      await open.click();
      await page.getByText("Retry").waitFor({ timeout: 3000 });
      expect(await settle()).toBe("");
      const original = await open.elementHandle();
      const point = await open.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
      });
      await open.click();
      await completed.waitFor({ timeout: 3000 });
      expect(await original.evaluate(el => el.isConnected)).toBe(false);
      expect(await completed.isChecked()).toBe(true);
      const signal = mode === "normal" ? JSON.stringify([...point, "none", "21px 21px"]) + JSON.stringify(point) : "";
      expect(await settle()).toBe(signal);
      expect(await page.locator(".tp-world-ripple").count()).toBe(0);
      await completed.click();
      await open.waitFor({ timeout: 3000 });
      expect(await settle()).toBe(signal);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 30000);

let script: string;
function fixture() {
  if (script) return script;
  const bundle = Bun.spawnSync([
    "bun", "build", "./world.fixture.tsx", "--target=browser", "--format=iife",
    "--loader", ".css:text", "--minify", "--define", "process.env={}",
  ], { cwd: import.meta.dir });
  expect(bundle.exitCode, bundle.stderr.toString()).toBe(0);
  script = bundle.stdout.toString();
  return script;
}

test("Strip leaves clear space above its natural edge", async () => {
  const browser = await launchChrome({ executablePath: Bun.which("chromium") ?? chromium.executablePath() });
  try {
    const page = await browser.newPage();
    await page.setContent("<body></body>");
    await page.addScriptTag({ content: fixture() });
    const pixels = await page.locator("svg").first().evaluate(async svg => {
      // Paint every token with currentColor so the alpha check needs no theme.
      const source = new XMLSerializer().serializeToString(svg).replace(/var\(--tp-\w+\)/g, "currentColor");
      const image = new Image();
      image.src = "data:image/svg+xml," + encodeURIComponent(source);
      await image.decode();
      return [160, 390, 1280, 1440].map(width => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = Math.round(width * svg.clientHeight / svg.clientWidth);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Missing canvas");
        context.drawImage(image, 0, 0, width, canvas.height);
        const painted = (y: number) => context.getImageData(0, y, width, 1).data
          .filter((value, i) => i % 4 === 3 && value > 0).length;
        return [painted(0), painted(canvas.height - 2) > 0];
      });
    });
    expect(pixels).toEqual(Array(4).fill([0, true]));
  } finally {
    await browser.close();
  }
}, 15000);

test("a desktop dialog stays centered throughout its single entrance", async () => {
  const css = await Bun.file(import.meta.dir + "/world.css").text();
  const browser = await launchChrome({ executablePath: Bun.which("chromium") ?? chromium.executablePath() });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    // DialogContent's translate utilities and open-state float.
    await page.setContent(`<style>
      [data-slot="dialog-content"] {
        position:fixed; top:50%; left:50%; width:560px; height:320px;
        --tw-translate-x:-50%; --tw-translate-y:-50%;
        translate:var(--tw-translate-x) var(--tw-translate-y);
        animation:fixture-float 200ms;
      }
      @keyframes fixture-float { from { opacity:0 } }
      ${css}
    </style><body></body>`);
    const samples = await page.evaluate(async () => {
      const dialog = document.createElement("div");
      dialog.dataset.slot = "dialog-content";
      dialog.className = "tp-world-sheet";
      document.body.append(dialog);
      const animations = dialog.getAnimations();
      const entrance = animations.find(a => a instanceof CSSTransition);
      if (!entrance) throw new Error("Missing entrance");
      entrance.pause();
      const frames = [0, 110, 220].map(time => {
        entrance.currentTime = time;
        const rect = dialog.getBoundingClientRect();
        return [rect.left, rect.top];
      });
      return { frames, count: animations.length };
    });
    expect(samples.frames.map(f => f[0])).toEqual([360, 360, 360]);
    expect(samples.frames[0][1]).toBe(306);
    expect(samples.frames[2][1]).toBe(290);
    expect(samples.count).toBe(1);
  } finally {
    await browser.close();
  }
}, 15000);
