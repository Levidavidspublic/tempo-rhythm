import { expect, test } from "@playwright/test";
import { openPreviewPage, previewRetryDelayMs } from "./preview-navigation";

test("delays a full minute without a usable header and supports HTTP dates", () => {
  const now = Date.UTC(2026, 0, 1);
  expect(previewRetryDelayMs(null, now)).toBe(60_000);
  expect(previewRetryDelayMs("invalid", now)).toBe(60_000);
  expect(previewRetryDelayMs("2025-12-31T00:00:00Z", now)).toBe(60_000);
  expect(previewRetryDelayMs("01/01/2026", now)).toBe(60_000);
  expect(previewRetryDelayMs(new Date(now + 5000).toUTCString(), now)).toBe(5000);
  expect(previewRetryDelayMs("Thursday, 01-Jan-26 00:00:05 GMT", now)).toBe(5000);
  expect(previewRetryDelayMs("Thu Jan  1 00:00:05 2026", now)).toBe(5000);
  expect(previewRetryDelayMs("Thu Jan 01 00:01:25 2026", now)).toBe(85_000);
  expect(previewRetryDelayMs(new Date(now - 5000).toUTCString(), now)).toBe(0);
});

test("honors Retry-After before one preview navigation retry", async ({ page }) => {
  const url = "http://fixture.test/sign-in";
  const times: number[] = [];
  await page.route(url, (route) => {
    times.push(Date.now());
    return times.length === 1
      ? route.fulfill({ status: 429, headers: { "retry-after": "1" } })
      : route.fulfill({ status: 200, body: "Sign in" });
  });
  expect((await openPreviewPage(page, url))?.status()).toBe(200);
  expect(times).toHaveLength(2);
  expect(times[1] - times[0]).toBeGreaterThanOrEqual(1000);
});

test("retains a persistent 429 failure after one retry", async ({ page }) => {
  const url = "http://fixture.test/today";
  let requests = 0;
  await page.route(url, (route) => {
    requests++;
    return route.fulfill({ status: 429, headers: { "retry-after": "0" } });
  });
  await expect(openPreviewPage(page, url)).rejects.toThrow("remained rate limited");
  expect(requests).toBe(2);
});

test("fails without retry when the provider asks for more than the test budget", async ({ page }) => {
  const url = "http://fixture.test/sign-up";
  let requests = 0;
  await page.route(url, (route) => {
    requests++;
    return route.fulfill({ status: 429, headers: { "retry-after": "600" } });
  });
  await expect(openPreviewPage(page, url)).rejects.toThrow("beyond the 90-second test budget");
  expect(requests).toBe(1);
});

test("preserves ordinary failures without a retry", async ({ page }) => {
  const url = "http://fixture.test/sign-in";
  let requests = 0;
  await page.route(url, (route) => {
    requests++;
    return route.fulfill({ status: 500 });
  });
  expect((await openPreviewPage(page, url))?.status()).toBe(500);
  expect(requests).toBe(1);
});
