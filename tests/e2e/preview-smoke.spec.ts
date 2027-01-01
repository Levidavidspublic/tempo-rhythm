import { expect, type Page, test } from "@playwright/test";
import { openPreviewPage } from "./preview-navigation";
import { readSmokeContract, type SmokeContract } from "./preview-surface";

const baseURL = process.env.PLAYWRIGHT_BASE_URL;

// Older release environments still use link-based sign-in until they migrate.
const submitName = process.env.PREVIEW_AUTH_BACKEND === "insforge"
  ? "Request sign-in code"
  : "Send magic link";

// The invite beta only runs on the InsForge backend (lib/surface.ts falls back to launch-only otherwise),
// so its sign-in form always asks for an email code.
const EMAIL_CODE_SUBMIT = "Request sign-in code";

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

/** Sign-in form label for the served contract. */
function signInSubmitName(served: SmokeContract): string {
  return served === "invite-beta" ? EMAIL_CODE_SUBMIT : submitName;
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

/** TEMPO_BETA_OPEN_PAGES is a server setting, so the answer of /sign-up tells which way it stands. */
async function signUpOpen(page: Page) {
  const status = (await page.request.get(url("/sign-up"), { maxRedirects: 0 })).status();
  expect([200, 307]).toContain(status);
  return status === 200;
}

/**
 * The public front door on launch-only and invite-beta: the landing renders with its waitlist form and
 * no sign-in form, loads fast, and the waitlist API is routed (a join without a browser token is
 * challenged with 428, and an empty join with a token is rejected before anything is stored).
 */
async function expectLandingAndWaitlist(page: Page, path = "/") {
  // The landing's hero blurs in from opacity 0, and Chromium records no LCP entry for content
  // that first paints invisible. With reduced motion (which the page honours) the same content
  // paints at once, so LCP measures how fast the landing loads.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = await openPreviewPage(page, url(path));
  expect(response?.status(), "Landing document HTTP status").toBe(200);
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page.locator("#tf-email-hero")).toBeVisible();
  await expect(page.getByRole("button", { name: "Join the waitlist", exact: true })).toBeVisible();
  await expect(page.locator("#sign-in-email, #sign-up-email")).toHaveCount(0);

  const { lcp, cls } = await measurePaint(page);
  expect(lcp).toBeGreaterThan(0);
  expect(lcp).toBeLessThan(2500);
  expect(cls).toBeLessThan(0.1);

  // The waitlist reads a join only from a browser holding its signed token
  // (apps/web/app/api/waitlist/route.ts). Without one, any join answers 428 browser_required and
  // the answer sets a fresh token cookie, before the body is read. The join form retries once with
  // that cookie (WaitlistForm.tsx), and so does this check. The cookie goes in an explicit header,
  // so the context's cookie jar (Secure, SameSite=Strict) cannot change what is sent.
  const waitlist = url("/api/waitlist");
  const origin = new URL(url("/")).origin;
  const challenge = await page.request.post(waitlist, {
    data: {},
    headers: { origin, cookie: "" },
  });
  expect(challenge.status(), "Waitlist API answers a join without a browser token with 428").toBe(428);
  expect(await challenge.json()).toEqual({ ok: false, reason: "browser_required" });
  const token = challenge
    .headersArray()
    .find((header) => header.name.toLowerCase() === "set-cookie")
    ?.value.split(";")[0];
  expect(token, "The 428 answer issues the waitlist browser token").toMatch(
    /^tempo_waitlist_browser=\S+$/
  );

  const join = await page.request.post(waitlist, {
    data: {},
    headers: { origin, cookie: token ?? "" },
  });
  expect(join.status(), "Waitlist API answers an empty join with 400").toBe(400);
  expect(await join.json()).toEqual({ ok: false, reason: "invalid" });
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
    // The older link way asks about the age here, because it cannot tell new people from old ones. The beta asks
    // here where sign-up is closed, because a new person then has only this form.
    const asks = servedContract() === "invite-beta" ? !(await signUpOpen(page)) : submitName !== EMAIL_CODE_SUBMIT;
    await expect(page.locator("#age-statement")).toHaveCount(asks ? 1 : 0);
    await expect(
      page.getByRole("button", { name: signInSubmitName(servedContract()), exact: true })
    ).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("sign-up shows the configured passwordless flow (404 on launch-only, open sign-up on invite-beta)", async ({
    page,
  }) => {
    if (servedContract() === "launch-only") {
      await expectNotServed(page, "/sign-up");
      return;
    }
    if (servedContract() === "invite-beta") {
      if (!(await signUpOpen(page))) {
        // Closed, as on the live site: sign-in with the way back, and no link to an address that is closed.
        await openPreviewPage(page, url("/sign-up"));
        await expect(page).toHaveURL(/\/sign-in\?next=%2Fsign-up$/);
        await expect(page.locator("#sign-in-email")).toBeVisible();
        await expect(page.locator('a[href^="/sign-up"]')).toHaveCount(0);
        await expect(page.locator('input[type="password"]')).toHaveCount(0);
        return;
      }
      // Anyone can sign up on the beta with an email code. A new account waits for approval, so the page
      // shows its form and nothing of the app.
      await openPreviewPage(page, url("/sign-up"));
      await expect(page).toHaveURL(/\/sign-up$/);
      await expect(page.locator("#sign-up-email")).toBeVisible();
      await expect(
        page.getByRole("button", { name: signInSubmitName(servedContract()), exact: true })
      ).toBeVisible();
      await expect(page.locator("#sign-in-email")).toHaveCount(0);
      await expect(page.locator(".tf")).toHaveCount(0);
      await expect(page.locator('input[type="password"]')).toHaveCount(0);
      return;
    }
    await openPreviewPage(page, url("/sign-up"));
    if (submitName === EMAIL_CODE_SUBMIT) {
      await expect(page.locator("#sign-up-email")).toBeVisible();
      await expect(page.getByRole("button", { name: submitName, exact: true })).toBeVisible();
    } else {
      // The older backend cannot keep the age statement, so it takes no new accounts.
      await expect(page.getByText("New accounts can’t be made on this site.")).toBeVisible();
      await expect(page.locator("input")).toHaveCount(0);
    }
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

  test("checkout is closed (invite-beta and launch-only)", async ({ request }) => {
    // The full app serves checkout through Polar; this smoke test never opens a payment flow there.
    if (servedContract() === "auth") return;
    for (const path of ["/checkout", "/api/checkout"]) {
      const response = await request.get(url(path), { maxRedirects: 0 });
      expect(response.status(), `${path} HTTP status on ${servedContract()}`).toBe(404);
    }
  });

  test("sign-in LCP (landing and waitlist LCP on launch-only and invite-beta)", async ({ page }) => {
    if (servedContract() === "launch-only") {
      await expectLandingAndWaitlist(page);
      return;
    }
    if (servedContract() === "invite-beta") {
      // The start page of the live site.
      await expectLandingAndWaitlist(page);
      // The landing's beta link opens the email-code sign-in (it stays disabled on launch-only).
      await expect(page.locator('a.tf-beta[href="/sign-in"]').first()).toBeAttached();
      if (await signUpOpen(page)) await expectLandingAndWaitlist(page, "/coming-soon");
      else expect((await page.request.get(url("/coming-soon"), { maxRedirects: 0 })).status()).toBe(307);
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
