import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`an FAQ opened before hydration stays open and interactive at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    let release!: () => void;
    const scripts = new Promise<void>((ready) => {
      release = ready;
    });
    let mismatches = 0;
    page.on("console", (message) => {
      if (/tree hydrated|hydration failed/i.test(message.text())) mismatches++;
    });
    await page.route("**/_next/**/*.js*", async (route) => {
      await scripts;
      await route.continue();
    });
    const button = page.locator("summary").filter({ hasText: "Is there a trial timer?" });
    const answer = button.locator("..").locator(".tp-a");
    try {
      await page.goto("/pricing", { waitUntil: "commit" });
      await button.click();
      await expect(answer).toBeVisible();
    } finally {
      release();
    }
    await page.waitForLoadState("networkidle");
    await expect(answer).toBeVisible();
    await button.click();
    await expect(answer).toBeHidden();
    await button.press("Enter");
    await expect(answer).toBeVisible();
    expect(mismatches).toBe(0);
  });
}
