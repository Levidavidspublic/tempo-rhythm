import { expect, type Page, test } from "@playwright/test";
import { openPreviewPage } from "./preview-navigation";
import { readSmokeContract, type SmokeContract } from "./preview-surface";

const baseURL = process.env.PLAYWRIGHT_BASE_URL;

// Older release environments still use link-based sign-in until they migrate.
const submitName = process.env.PREVIEW_AUTH_BACKEND === "insforge"
  ? "Request sign-in code"
  : "Send magic link";

function url(path: string): string {
  return new URL(path, baseURL ?? "http://localhost:3000").toString();
}

// The surface the preview serves decides which contract each test checks (tests/e2e/preview-surface.ts).
// An unknown or unreadable surface makes beforeAll throw, so every test fails; nothing is skipped.
let contract: SmokeContract | undefined;

function servedContract(): SmokeContract {
  if (!contract) throw new Error("The served surface was not detected");
  return contract;
}

/** The launch-only answer for a path the app does not serve there: a plain 404, no sign-in form. */
async function expectNotServed(page: Page, path: string) {
  const response = await openPreviewPage(page, url(path));
  expect(response?.status(), `${path} document HTTP status on launch-only`).toBe(404);
  await expect(page).toHaveURL(url(path));
  await expect(page.locator("#sign-in-email, #sign-up-email")).toHaveCount(0);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
}

/** Largest contentful paint and cumulative layout shift of the open page, after one second. */
async function measurePaint(page: Page) {
  return page.evaluate(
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
}

test.describe("preview smoke", () => {
  test.beforeAll(async ({ playwright }) => {
    if (!baseURL) return;
    const request = await playwright.request.newContext();
    try {
      contract = await readSmokeContract(request, baseURL);
    } finally {
      await request.dispose();
    }
    console.info(`Preview serves the ${contract} surface contract.`);
  });

  test.beforeEach(() => {
    test.skip(!baseURL, "preview-only: needs PLAYWRIGHT_BASE_URL");
  });

  test("sign-in shows the configured passwordless flow (404 on launch-only)", async ({ page }) => {
    if (servedContract() === "launch-only") {
      await expectNotServed(page, "/sign-in");
      return;
    }
    await openPreviewPage(page, url("/sign-in"));
    await expect(page.locator("#sign-in-email")).toBeVisible();
    await expect(page.getByRole("button", { name: submitName, exact: true })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("sign-up shows the configured passwordless flow (404 on launch-only)", async ({ page }) => {
    if (servedContract() === "launch-only") {
      await expectNotServed(page, "/sign-up");
      return;
    }
    await openPreviewPage(page, url("/sign-up"));
    await expect(page.locator("#sign-up-email")).toBeVisible();
    await expect(page.getByRole("button", { name: submitName, exact: true })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("signed-out /today redirects (404 on launch-only)", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    if (servedContract() === "launch-only") {
      await expectNotServed(page, "/today");
      await context.close();
      return;
    }
    await openPreviewPage(page, url("/today"));
    await expect(page).toHaveURL(/\/sign-in\?/);
    await context.close();
  });

  test("sign-in LCP (landing and waitlist LCP on launch-only)", async ({ page }) => {
    if (servedContract() === "launch-only") {
      // The landing's hero blurs in from opacity 0, and Chromium records no LCP entry for content
      // that first paints invisible. With reduced motion (which the page honours) the same content
      // paints at once, so LCP measures how fast the landing loads.
      await page.emulateMedia({ reducedMotion: "reduce" });
      const response = await openPreviewPage(page, url("/"));
      expect(response?.status(), "Landing document HTTP status").toBe(200);
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.locator("#tf-email-hero")).toBeVisible();
      await expect(page.getByRole("button", { name: "Join the waitlist", exact: true })).toBeVisible();
      await expect(page.locator("#sign-in-email, #sign-up-email")).toHaveCount(0);

      const { lcp, cls } = await measurePaint(page);
      expect(lcp).toBeGreaterThan(0);
      expect(lcp).toBeLessThan(2500);
      expect(cls).toBeLessThan(0.1);

      // The waitlist API is routed on launch-only. An empty body is rejected before anything is stored.
      const join = await page.request.post(url("/api/waitlist"), {
        data: {},
        headers: { origin: new URL(url("/")).origin },
      });
      expect(join.status(), "Waitlist API answers an empty join with 400").toBe(400);
      expect(await join.json()).toEqual({ ok: false, reason: "invalid" });
      return;
    }
    const response = await openPreviewPage(page, url("/sign-in"));
    expect(response?.status(), "Sign-in document HTTP status").toBe(200);
    await expect(page.locator("#sign-in-email")).toBeVisible();

    const { lcp, cls } = await measurePaint(page);

    expect(lcp).toBeGreaterThan(0);
    expect(lcp).toBeLessThan(2500);
    expect(cls).toBeLessThan(0.1);
  });
});
