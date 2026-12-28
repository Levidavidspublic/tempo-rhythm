import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";

test("the dock reserves a row and keeps tap targets clear on a phone", async () => {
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
    await page.addStyleTag({ path: import.meta.dir + "/flow.css" });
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
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return el.contains(hit) && parseFloat(getComputedStyle(el).fontSize) >= 16;
        });
        expect(clear).toBe(true);
      }
    }
  } finally {
    await browser.close();
  }
}, 30000);
