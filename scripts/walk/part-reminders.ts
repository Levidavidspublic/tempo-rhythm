import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "Today reports a broken inbox and can retry",
  async run({ page }) {
    const path = "**/api/flow/reach";
    await page.route(path, route => route.request().postDataJSON().op === "inbox"
      ? route.fulfill({ json: { items: [null] } })
      : route.continue());
    const notice = page.locator(".today-rest").getByRole("alert").filter({ hasText: "messages" });
    try {
      await page.goto(new URL("/today", page.url()).href);
      await expect(page.locator(".today-day")).toBeVisible();
      await expect(notice).toBeVisible();
    } finally {
      await page.unroute(path);
    }
    await notice.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(".today-rest .reach[data-loaded]")).toBeAttached();
    await expect(notice).toHaveCount(0);
  },
}, {
  name: "save, deliver once, defer and undo",
  async run({ page, width, flow, rows, user, tick }) {
    await flow("notifications");
    const step = page.getByLabel("First small step");
    expect(await step.evaluate(el => parseFloat(getComputedStyle(el.closest("label")!).fontSize))).toBeGreaterThanOrEqual(18);
    await step.fill("I want to kill myself");
    await page.getByRole("button", { name: "Save reminder" }).click();
    await expect(page.locator('a[href="tel:101"]').first()).toBeVisible();
    expect(await rows`select id from part_reminders where user_id=${user.id}`).toHaveLength(0);
    await expect(page.getByRole("heading", { name: "Help is available" })).toHaveCount(1);
    await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
    await expect(step).toHaveValue("I want to kill myself");
    await step.fill("a".repeat(241));
    await page.getByRole("button", { name: "Save reminder" }).click();
    await expect(page.getByText("Use 240 characters or fewer.")).toBeVisible();
    await expect(step).toHaveValue("a".repeat(241));
    await step.fill("Open the green notebook");
    const when = new Date(Date.now() + 3600000);
    const local = new Date(when.getTime() - when.getTimezoneOffset() * 60000);
    await page.getByLabel("When", { exact: true }).fill(local.toISOString().slice(0, 16));
    await flow("today");
    await flow("notifications");
    await expect(step).toHaveValue("Open the green notebook");
    await page.reload();
    await expect(step).toHaveValue("Open the green notebook");
    await expect(page.getByLabel("When", { exact: true })).toHaveValue(local.toISOString().slice(0, 16));
    const folder = process.env.TEMPO_WALK_PICTURES;
    if (folder) await page.screenshot({ path: folder + "/reminders-" + width + ".png" });
    await page.getByRole("button", { name: "Save reminder" }).click();
    await expect(page.getByText("Reminder saved.")).toBeVisible();
    await expect(page.getByText("Reminder saved.")).toBeFocused();
    await expect(step).toHaveValue("");
    const [item] = await rows`select due from part_reminders where user_id=${user.id}`;
    const now = Number(item.due);
    await rows`update outreach_settings set quiet_from=(to_timestamp(${now}/1000.0) at time zone timezone + interval '2 hours')::time,
      quiet_to=(to_timestamp(${now}/1000.0) at time zone timezone + interval '3 hours')::time where user_id=${user.id}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await tick(now);
      expect(result.status).toBe(200);
      expect(result.data.ok).toBe(true);
      if (attempt === 0) expect(await rows`select id from part_reminder_log where user_id=${user.id}`).toHaveLength(1);
    }
    expect(await rows`select id from part_reminder_log where user_id=${user.id}`).toHaveLength(1);
    await flow("notifications");
    const article = page.getByRole("article").filter({ hasText: "Open the green notebook" }).first();
    await article.getByText("Not now").click();
    await article.getByText("10 minutes", { exact: true }).click();
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect(article).toContainText("Ready now");
    await page.getByText("Delivery history").click();
    if (folder && width === 1280) {
      const size = page.viewportSize();
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.screenshot({ path: folder + "/reminders-1440.png" });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.locator(".tf").first().evaluate(el => el.setAttribute("dir", "rtl"));
      await step.fill("לפתוח את המחברת");
      await page.screenshot({ path: folder + "/reminders-768.png" });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (size) await page.setViewportSize(size);
    }
    await expect(page.getByText(/In Tempo ·/).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  },
}];
