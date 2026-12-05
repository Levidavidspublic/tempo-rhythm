import { expect, test } from "@playwright/test";
import { openPreviewPage } from "./preview-navigation";

const baseURL = process.env.PLAYWRIGHT_BASE_URL;

// Older release environments still use link-based sign-in until they migrate.
const submitName = process.env.PREVIEW_AUTH_BACKEND === "insforge"
  ? "Request sign-in code"
  : "Send magic link";

function url(path: string): string {
  return new URL(path, baseURL ?? "http://localhost:3000").toString();
}

test.describe("preview smoke", () => {
  test.beforeEach(() => {
    test.skip(!baseURL, "preview-only: needs PLAYWRIGHT_BASE_URL");
  });

  test("sign-in shows the configured passwordless flow", async ({ page }) => {
    await openPreviewPage(page, url("/sign-in"));
    await expect(page.locator("#sign-in-email")).toBeVisible();
    await expect(page.getByRole("button", { name: submitName, exact: true })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("sign-up shows the configured passwordless flow", async ({ page }) => {
    await openPreviewPage(page, url("/sign-up"));
    await expect(page.locator("#sign-up-email")).toBeVisible();
    await expect(page.getByRole("button", { name: submitName, exact: true })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("signed-out /today redirects", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await openPreviewPage(page, url("/today"));
    await expect(page).toHaveURL(/\/sign-in\?/);
    await context.close();
  });

  test("sign-in LCP", async ({ page }) => {
    const response = await openPreviewPage(page, url("/sign-in"));
    expect(response?.status(), "Sign-in document HTTP status").toBe(200);
    await expect(page.locator("#sign-in-email")).toBeVisible();

    const { lcp, cls } = await page.evaluate(
      () =>
        new Promise<{ lcp: number; cls: number }>((resolve) => {
          let lcpValue = 0;
          let clsValue = 0;

          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              lcpValue = entry.startTime;
            }
          }).observe({ type: "largest-contentful-paint", buffered: true });

          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as Array<
              PerformanceEntry & { value: number; hadRecentInput: boolean }
            >) {
              if (!entry.hadRecentInput) {
                clsValue += entry.value;
              }
            }
          }).observe({ type: "layout-shift", buffered: true });

          setTimeout(() => resolve({ lcp: lcpValue, cls: clsValue }), 1000);
        }),
    );

    expect(lcp).toBeGreaterThan(0);
    expect(lcp).toBeLessThan(2500);
    expect(cls).toBeLessThan(0.1);
  });
});
