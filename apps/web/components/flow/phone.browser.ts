import { build, spawnSync } from "bun";
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";

test("phone layout keeps dock targets clear, Calendar titles unclipped and crisis help free of artwork", async () => {
  const built = spawnSync([
    process.execPath, "build", import.meta.dir + "/review.fixture.tsx",
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}',
    "--loader", ".css:text",
  ]);
  if (!built.success) throw new Error(built.stderr.toString());
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.route("**/*", (route) =>
      route.request().url() === "http://127.0.0.1/"
        ? route.fulfill({ contentType: "text/html", body: "<body></body>" })
        : route.abort()
    );
    await page.goto("http://127.0.0.1/");
    await page.addStyleTag({ content: "* { box-sizing: border-box } body { margin: 0 }" });
    // Load the app's typography and hit targets. This fixture blocks all network imports.
    const web = resolve(import.meta.dir, "../..");
    const from = resolve(web, "app/globals.css");
    const load = createRequire(resolve(web, "package.json"));
    const globals = await load("postcss")([load("@tailwindcss/postcss")({ base: web })])
      .process(readFileSync(from), { from });
    await page.addStyleTag({ content: globals.css });
    await page.addStyleTag({ path: resolve(web, "../../packages/ui/src/theme/tempo-flow-tokens.css") });
    for (const file of ["flow.css", "areas/calendar.css", "../help/help.css"]) {
      const styles = await build({
        entrypoints: [resolve(import.meta.dir, file)],
        external: ["*.woff2"],
      });
      if (!styles.success) throw new AggregateError(styles.logs);
      await page.addStyleTag({ content: await styles.outputs[0].text() });
    }
    await page.addScriptTag({ content: built.stdout.toString() });
    await page.waitForFunction(() => window.reviewFixture);
    for (const path of ["/today", "/command", "/calendar"]) {
      await page.evaluate((path) => window.reviewFixture.open(path), path);
      await page.locator(".content > fieldset").waitFor();
      const bounds = await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const paper = rect(".content");
        return paper.bottom <= rect(".dock").top && paper.top >= rect(".topbar").bottom;
      });
      expect(bounds).toBe(true);
      const buttons = page.locator(".dock button");
      expect(await buttons.count()).toBe(5);
      const targets = page.locator(".dock button, .content button:enabled:visible");
      for (const element of await targets.all()) {
        const clear = await element.evaluate((el) => {
          el.scrollIntoView({ block: "nearest", behavior: "instant" });
          const timeline = el.closest(".cal-scroll");
          if (timeline && el.getBoundingClientRect().height > timeline.clientHeight) {
            el.scrollIntoView({ block: "center", behavior: "instant" });
          }
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return el.contains(hit) && parseFloat(getComputedStyle(el).fontSize) >= 16;
        });
        expect(clear).toBe(true);
      }
    }

    // The last screen is Calendar. Exercise actual time-grid buttons with a saved event.
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("New").click();
    await button("Add event").click();
    await page.locator('input[name="title"]').fill("Lunch outside");
    await page.locator('input[name="startTime"]').fill("13:00");
    await page.locator('input[name="endTime"]').fill("14:00");
    await button("Save").click();
    const event = page.locator(".cal-scroll .cal-move").filter({ hasText: "Lunch outside" });
    const free = page.locator(".cal-scroll .cal-free").first();
    for (const control of [event, free]) {
      const radius = await control.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
      expect(radius).toBeLessThanOrEqual(16);
    }

    // A paste opens full-page help. Typing keeps the composer and opening text together.
    await page.evaluate(() => window.reviewFixture.open("/coach"));
    const start = page.locator(".coach-space .coach-start");
    const display = () => start.evaluate((el) => getComputedStyle(el, "::before").display);
    expect(await display()).toBe("block");
    const box = page.locator("[data-component=Composer] textarea");
    const text = "I want to kill myself";
    await box.click();
    await box.pressSequentially(text, { delay: 15 });
    expect(await box.inputValue()).toBe(text);
    await page.getByRole("alert").filter({ hasText: "Help is available" }).waitFor({ timeout: 5000 });
    expect(await display()).toBe("none");
  } finally {
    await browser.close();
  }
}, 30000);
