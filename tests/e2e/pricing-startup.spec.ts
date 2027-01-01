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
    // A native disclosure works even if hydration never runs. Observe the
    // pricing component's effect before exercising it a second time.
    await page.addInitScript(() => {
      const listen = MediaQueryList.prototype.addEventListener;
      MediaQueryList.prototype.addEventListener = function (...args) {
        listen.apply(this, args);
        if (this.media === "(prefers-reduced-transparency: reduce)") {
          document.documentElement.dataset.pricingReady = "true";
        }
      };
    });
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() === "script") await scripts;
      await route.continue();
    });
    const button = page.locator("summary").filter({ hasText: "Who can sign in?" });
    const answer = button.locator("..").locator(".tp-a");
    try {
      await page.goto("/pricing", { waitUntil: "commit" });
      await button.click();
      await expect(answer).toBeVisible();
    } finally {
      release();
    }
    await expect(page.locator("html")).toHaveAttribute("data-pricing-ready", "true");
    await expect(answer).toBeVisible();
    await button.click();
    await expect(answer).toBeHidden();
    await button.press("Enter");
    await expect(answer).toBeVisible();
    // The live page lets React notice, once, that the reader was faster. What they opened stays open.
    expect(mismatches).toBeLessThanOrEqual(1);
  });
}
