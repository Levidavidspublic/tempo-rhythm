// Run with node apps/web/english.browser.ts against the local Playwright dev server.
// The app routes use the same local auth bypass as task-views-core and calendar-views.
import { chromium, expect } from "@playwright/test";

const publicPages = ["/", "/coming-soon", "/pricing", "/contact", "/privacy", "/terms", "/sign-up", "/sign-in"];
const appPages = ["/today", "/tasks", "/tasks/priority", "/tasks/energy", "/calendar"];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "he-IL" });
  await page.addInitScript(() => localStorage.setItem("tempo-lang", "he"));
  for (const path of [...publicPages, ...appPages]) {
    const url = new URL(path + "?lang=he", "http://localhost:3000");
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 90000 });
    expect(response?.status(), path).toBe(200);
    await expect(page.locator(appPages.includes(path) ? "main h1" : "h1").first()).toBeVisible();
    await expect(page).toHaveURL(url.href);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator('[dir="rtl"], [lang="he"], select[name="locale"]')).toHaveCount(0);
    const copy = await page.evaluate(() => [
      document.title,
      document.body.innerText,
      ...Array.from(document.querySelectorAll("[aria-label],[placeholder],[alt],[title]")).flatMap(
        (element) => ["aria-label", "placeholder", "alt", "title"].map((key) => element.getAttribute(key))
      ),
    ].join("\n"));
    expect(copy, path).not.toMatch(/\p{Script=Hebrew}/u);
  }
} finally {
  await browser.close();
}
