import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`early logo navigation survives router startup and Back at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    let release!: () => void;
    const scripts = new Promise<void>((ready) => {
      release = ready;
    });
    await page.route("**/_next/**/*.js*", async (route) => {
      await scripts;
      await route.continue();
    });
    const logo = page.locator('header a[href="#top"]');
    try {
      await page.goto("/coming-soon", { waitUntil: "commit" });
      await logo.click();
      await expect(page).toHaveURL("/coming-soon#top");
      // Reproduce the router replacing an early fragment with the original path.
      await page.evaluate(() => history.replaceState(history.state, "", location.pathname));
      await expect(page.locator("#top:target")).toHaveCount(1);
    } finally {
      release();
    }
    await expect(page.getByRole("button", { name: "Join the waitlist" })).toBeEnabled();
    await expect(page).toHaveURL("/coming-soon#top");
    await expect(page.locator("#top")).toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL("/coming-soon");
    await logo.press("Enter");
    await expect(page).toHaveURL("/coming-soon#top");
  });
}
