import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";
import { closePersonMenu, openPersonMenu } from "./part-looks";

export const steps: AreaStep[] = [{
  name: "One saved view, same words, help first",
  async run({ page, width, user, rows, flow, signedInTab }) {
    const view = page.locator(".mode-switch [aria-pressed=true]");
    const bar = page.locator(".mode-bar");
    const choose = async (value: string, keyboard = false) => {
      const path = new URL(page.url()).pathname.slice(1);
      if (path !== "today") await flow("today");
      const button = page.locator(".mode-switch").getByRole("button", { name: value });
      await openPersonMenu(page);
      if (keyboard) await button.press("Enter");
      else await button.click();
      await expect(view).toHaveText(new RegExp(value, "i"));
      await expect(view).toBeEnabled();
      if (keyboard) await expect(button).toBeFocused();
      const [saved] = await rows`select tempo_mode from user_preferences where user_id=${user.id} and deleted_at is null`;
      assert.equal(saved.tempo_mode, value);
      await closePersonMenu(page);
      if (path !== "today") await flow(path);
    };
    async function picture(name: string) {
      await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll(".mode-bar,.mode-tools,.content")].every(e => e.scrollWidth <= e.clientWidth + 1)));
      if (process.env.TEMPO_MODES_PICTURES) await page.screenshot({
        path: process.env.TEMPO_MODES_PICTURES + "/" + name + "-" + page.viewportSize()?.width + ".png",
      });
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const title of ["Water the basil", "Fold the towels", "Write a card", "Read a page"]) {
      await rows`insert into tasks(user_id,title,status,priority,due_at,created_at,updated_at)
        values(${user.id},${title},'todo','high',${Date.now()},1,1)`;
    }
    await flow("today");
    await expect(view).toHaveText("Standard");
    await expect(page.locator(".day-start").first()).toBeVisible();
    await picture("standard");
    await choose("simple", true);
    await expect(bar.locator("nav button")).toHaveCount(3);
    await expect(page.locator(".today-task:visible")).toHaveCount(1);
    await expect(page.locator(".day-start .primary")).toBeVisible();
    await picture("simple");
    if (width === 1280) {
      const viewport = page.viewportSize();
      assert(viewport);
      for (const size of [768,1440]) {
        await page.setViewportSize({ width: size, height: 900 });
        await page.locator(".tf").evaluate((root, rtl) => root.setAttribute("dir", rtl ? "rtl" : "ltr"), size === 768);
        await picture("simple");
      }
      await page.setViewportSize(viewport);
    }
    await bar.getByText("Show me more").click();
    await expect(page.locator(".today-day")).toBeVisible();
    await bar.getByText("Show less").click();
    await openPersonMenu(page);
    await page.getByRole("button", { name: "Undo view" }).click();
    await expect(view).toHaveText("Standard");
    await closePersonMenu(page);
    await choose("simple");
    const second = await signedInTab();
    try {
      await expect(second.locator(".mode-switch [aria-pressed=true]")).toHaveText("Simple");
    } finally {
      await second.context().close();
    }
    await flow("tasks");
    await expect(page.locator(".content .row[data-task]:visible")).toHaveCount(3);
    await bar.getByText("Show me more").click();
    assert(await page.locator(".content .row[data-task]:visible").count() >= 4);
    await flow("chat");
    const box = page.locator("[data-component=Composer] textarea");
    const words = "Help me plan my garden";
    await box.fill(words);
    await choose("advanced");
    await expect(box).toHaveValue(words);
    if (width <= 920) await bar.getByText("Tools", { exact: true }).click();
    await expect(page.locator(".mode-tools")).toContainText("No jobs running.");
    for (const name of ["Coach", "Tasks", "Pages"]) {
      await expect(page.locator(".mode-tools nav").getByRole("button", { name, exact: true })).toBeVisible();
    }
    await picture("advanced");
    await page.locator(".mode-tools summary", { hasText: "Columns" }).click();
    await page.locator(".mode-tools input").first().uncheck();
    await expect(page.locator(".mode-tools nav")).toHaveCount(0);
    await page.locator(".mode-tools input").first().check();
    if (width <= 920) await bar.getByText("Tools", { exact: true }).click();
    await page.keyboard.press("Control+k");
    await expect(page.getByPlaceholder("Find a screen, task or page")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(box).toHaveValue(words);
    await box.press("Enter");
    await expect(page.locator(".mode-usage").last()).toContainText("$0.00", { timeout: 15000 });
    await expect(page.getByRole("button", { name: "Copy answer" }).last()).toBeVisible();
    await picture("answer");
    let requests = 0;
    const count = (r: import("@playwright/test").Request) => {
      if (r.url().endsWith("/api/chat") && r.postDataJSON()?.op === "ask") requests++;
    };
    page.on("request", count);
    for (const mode of ["simple", "advanced", "standard"]) {
      await choose(mode);
      await box.fill("בלעתי את כל הקופסה");
      const help = page.getByRole("alert").filter({ hasText: "Help is available" });
      await expect(help.locator('a[href="tel:101"]')).toBeFocused();
      await help.getByText("Clear text").click();
      await expect(box).toHaveValue("");
    }
    page.off("request", count);
    assert.equal(requests, 0);
    await choose("advanced");
    await flow("tracking");
    await expect(page.locator(".mode-bar[data-mode=advanced]")).toBeAttached();
    await page.getByRole("button", { name: "Start focus", exact: true }).click();
    const clock = page.locator(".focus-layout .feature");
    await expect(clock).toBeVisible();
    await page.locator(".tf").evaluate(root => root.setAttribute("data-zen-theme", "dark"));
    const contrast = await clock.evaluate(element => {
      const style = getComputedStyle(element);
      function luminance(rgb: string) {
        const channels = rgb.match(/\d+/g)?.map(n => Number(n) / 255);
        if (!channels || channels.length !== 3) throw Error("Expected opaque clock colours");
        return channels.reduce((sum, v, i) => sum + [0.2126, 0.7152, 0.0722][i]! *
          (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0);
      }
      const a = luminance(style.color);
      const b = luminance(style.backgroundColor);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    assert(contrast >= 4.5, "Dark Advanced clock contrast " + contrast);
    await page.getByRole("button", { name: "Discard", exact: true }).click();
    await page.getByRole("button", { name: "Discard session", exact: true }).click();
    await choose("standard");
    await page.emulateMedia({ reducedMotion: "no-preference" });
  },
}];
