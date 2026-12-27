import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

test("listening, keyboard stop and return to typing", async () => {
  const bundle = spawnSync([process.execPath, "build", import.meta.dir + "/voice.fixture.tsx",
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}', "--loader", ".css:text"]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const browser = await chromium.launch();
  try {
    const paper = readFileSync(`${import.meta.dir}/../flow/art/paper.svg`).toString("base64");
    const css = readFileSync(`${import.meta.dir}/voice.css`, "utf8") +
      readFileSync(`${import.meta.dir}/voice.fixture.css`, "utf8")
      .replace("../flow/art/paper.svg", `data:image/svg+xml;base64,${paper}`);
    const font = (name: string, file: string) => {
      const data = readFileSync(import.meta.dir + "/../../fonts/" + file).toString("base64");
      return `@font-face{font-family:"${name}";src:url(data:font/woff2;base64,${data});font-weight:200 800}`;
    };
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 },
        deviceScaleFactor: 2, reducedMotion: "reduce" });
      await page.setContent("<!doctype html><body style='margin:0'></body>");
      await page.addStyleTag({ content: font("Source Sans 3", "source-sans-3/SourceSans3-latin.woff2")
        + font("Newsreader", "newsreader/Newsreader-latin.woff2") + css });
      await page.addScriptTag({ content: bundle.stdout.toString() });
      const stop = page.getByRole("button", { name: "Stop", exact: true });
      await stop.waitFor({ timeout: 4000 });
      expect(await page.locator("[data-fixture-shell]").count()).toBe(1);
      expect(await stop.getAttribute("data-fixture-action")).toBe("Stop");
      expect(await page.locator(".voice-meter").getAttribute("data-mood")).toBe("listening");
      await page.evaluate(() => document.fonts.ready);
      expect(await page.locator("h1").evaluate(h => getComputedStyle(h).fontStyle)).toBe("normal");
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
      expect(await stop.boundingBox()).toMatchObject({ width: 84, height: 84 });
      if (width === 390) {
        expect((await stop.boundingBox())!.y).toBeCloseTo(594, 0);
        if (process.env.VOICE_PROOF) await page.screenshot({ path: process.env.VOICE_PROOF });
      }
      expect(await page.locator("header button svg").count()).toBe(1);
      expect(await page.locator("header > svg .voice-t").count()).toBe(1);
      await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
      expect(await page.locator("h1").evaluate(h => parseFloat(getComputedStyle(h).fontSize))).toBe(80);
      expect(await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        return rect(".voice-words").bottom <= rect(".voice-meter").top &&
          rect(".voice-meter").bottom <= rect(".voice-actions").top &&
          document.body.scrollWidth === innerWidth;
      })).toBe(true);
      await stop.focus();
      await page.keyboard.press("Enter");
      expect(await page.getByRole("button", { name: "Talk", exact: true }).count()).toBe(1);
      await page.getByText("Type instead").click();
      expect(await page.title()).toBe("Typing");
      await page.close();
      const playback = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
      await playback.setContent("<!doctype html><title>Playback</title><body></body>");
      await playback.addStyleTag({ content: css });
      await playback.addScriptTag({ content: bundle.stdout.toString() });
      await playback.getByText("Start with voice next time?").waitFor({ timeout: 3000 });
      for (const [event, mood] of [["playing","talking"], ["idle","idle"], ["confirmed","happy"], ["unavailable","resting"]]) {
        await playback.evaluate(event => window.dispatchEvent(new Event(event)), event);
        expect(await playback.locator(".voice-meter").getAttribute("data-mood")).toBe(mood);
        if (event === "idle") expect(await playback.getByRole("button", { name: "Talk", exact: true }).count()).toBe(1);
        expect(await playback.evaluate(() => document.getAnimations().length)).toBe(0);
      }
      await playback.getByRole("button", { name: "Skip" }).click();
      expect(await playback.getByText("Start with voice next time?").count()).toBe(0);
      await playback.close();
    }
  } finally {
    await browser.close();
  }
}, 30000);
