import * as Bun from "bun";
import { expect, test } from "bun:test";
import { chromium } from "@playwright/test";

test("one entrance and one ring per completion, including preference changes", async () => {
  // Keep the fixture build separate from other suites' Bun plugins.
  const bundle = Bun.spawnSync(["bun", "build", "./world.fixture.tsx", "--target=browser", "--format=iife"], {
    cwd: import.meta.dir,
  });
  expect(bundle.exitCode, bundle.stderr.toString()).toBe(0);
  const css = await Bun.file(import.meta.dir + "/world.css").text();
  const browser = await chromium.launch({ executablePath: Bun.which("chromium") ?? chromium.executablePath() });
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
      await page.addScriptTag({ content: bundle.stdout.toString() });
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
