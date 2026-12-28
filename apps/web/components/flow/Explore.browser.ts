import { spawnSync } from "bun";
import { existsSync } from "node:fs";
import { expect, test } from "bun:test";
import { chromium, expect as check } from "@playwright/test";

test("Find from Study opens a page or task and recovers from no matches", async () => {
  const bundle = spawnSync([
    process.execPath, "build", import.meta.dir + "/review.fixture.tsx",
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}',
    "--loader", ".css:text",
  ]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync),
  });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.route("**/*", (route) =>
        route.request().url() === "http://localhost/"
          ? route.fulfill({ contentType: "text/html", body: "<body></body>" })
          : route.abort()
      );
      await page.goto("http://localhost/");
      await page.addScriptTag({ content: bundle.stdout.toString() });
      await page.waitForFunction(() => window.reviewFixture);
      await page.evaluate(() => window.reviewFixture.open("/study"));
      await page.getByText("Add card", { exact: true }).waitFor();
      const input = page.locator("[cmdk-input]");
      await page.keyboard.press("Control+k");
      await check(input).toBeFocused();
      await input.fill("pa");
      await check(page.getByRole("option", { name: "Pages", exact: true })).toHaveAttribute("aria-selected", "true");
      await input.fill("zzzzz");
      await page.getByRole("button", { name: "Clear search" }).click();
      await check(input).toBeFocused();
      await check(input).toHaveValue("");
      await input.fill("bef");
      await check(page.getByRole("option", { name: /Inline/ })).toBeVisible();
      await input.press("Enter");
      await check(page).toHaveURL(/\/notes\//);
      await page.keyboard.press("Control+k");
      await input.fill("Tw");
      await check(page.getByRole("option", { name: /Two/ })).toBeVisible();
      await input.press("Enter");
      expect(new URL(page.url()).pathname).toBe("/tasks");
      await page.evaluate(() => window.reviewFixture.open("/search"));
      const field = page.locator(".content input[type=search]");
      await field.fill("zzzzz");
      await page.getByRole("button", { name: "Clear search" }).click();
      await check(field).toBeFocused();
      await field.fill("Before");
      await check(page.locator(".content .result")).toHaveCount(1);
      await page.locator(".content .result").click();
      await check(page).toHaveURL(/\/notes\//);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 60000);
