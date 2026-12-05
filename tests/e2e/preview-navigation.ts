import { test, type Page } from "@playwright/test";

const fallbackDelayMs = 60_000;
const maximumDelayMs = 90_000;

export function previewRetryDelayMs(retryAfter: string | null, now = Date.now()): number {
  if (!retryAfter) return fallbackDelayMs;
  if (/^\d+$/.test(retryAfter)) return Number(retryAfter) * 1000;
  const retryAt = Date.parse(retryAfter);
  return Number.isFinite(retryAt) ? Math.max(0, retryAt - now) : fallbackDelayMs;
}

export async function openPreviewPage(page: Page, url: string) {
  const response = await page.goto(url, { waitUntil: "load" });
  if (response?.status() !== 429) return response;

  const delayMs = previewRetryDelayMs(await response.headerValue("retry-after"));
  if (delayMs > maximumDelayMs) {
    throw new Error("Preview returned HTTP 429 with Retry-After beyond the 90-second test budget");
  }
  // Add only the server backoff to the ordinary product assertion budget.
  const info = test.info();
  info.setTimeout(info.timeout + delayMs);
  console.info(`Preview returned HTTP 429. Retrying the document once after ${delayMs} ms.`);
  await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
  const retry = await page.goto(url, { waitUntil: "load" });
  if (retry?.status() === 429) {
    throw new Error("Preview document remained rate limited after one delayed retry");
  }
  return retry;
}
