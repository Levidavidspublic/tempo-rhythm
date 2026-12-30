import { join } from "node:path";
import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "free plan, limited links, reload and undo",
  async run({ page, width, beta, rows, user, other, button }) {
    const folder = process.env.TEMPO_WALK_PICTURES;
    async function picture(size: number, tag = "") {
      await page.setViewportSize({ width: size, height: size === 390 ? 844 : 960 });
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (folder) await page.screenshot({ fullPage: true, path: join(folder, "plans-" + size + tag + ".png") });
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(beta + "/settings");
    await page.getByRole("link", { name: "My plan", exact: true }).click();
    await expect(page.getByText(/free during the test/)).toBeVisible();
    await expect(page.getByText(/Proposed price/)).toHaveCount(2);
    await expect(page.locator("script[src*='paddle.com']")).toHaveCount(0);
    await picture(width);
    const manage = page.getByText("Make and manage coupons");
    let id: string;
    if (width === 1280) {
      await picture(1440);
      await manage.focus();
      await page.keyboard.press("Enter");
      await page.getByLabel("Ends at your local time").fill("2035-09-10T12:30");
      await button("Make link").click();
      const link = page.getByRole("link", { name: /plans#/ }).first();
      await expect(link).toBeVisible();
      id = new URL((await link.getAttribute("href"))!).hash.slice(1);
      await button("Stop link").click();
      await button("Undo stop").click();
      await expect(button("Stop link")).toBeVisible();
      await picture(1280, "-owner");
    } else {
      await expect(manage).toHaveCount(0);
      const [link] = await rows`insert into plan_links(creator,plan,cap,percent,expires)
        values(${other.id},'essential',1,20,now()+interval '1 day') returning id`;
      id = link.id;
      const response = await page.request.post(beta + "/api/plans", {
        headers: { "x-tempo-session": "1" }, data: { op: "stop", code: id, boss: true },
      });
      expect(response.status()).toBe(403);
    }
    await page.goto(beta + "/plans#" + id);
    await button("Try coupon").click();
    await expect(button("Undo test use")).toBeVisible();
    await page.reload();
    await expect(button("Undo test use")).toBeVisible();
    const [saved] = await rows`select user_id from plan_orders where coupon=${id}`;
    expect(saved.user_id).toBe(user.id);
    if (width === 390) {
      await picture(390, "-coupon");
      await page.evaluate(() => { document.documentElement.dir = "rtl"; document.documentElement.lang = "he"; });
      await picture(768);
    }
    await button("Undo test use").click();
    await expect(button("Try coupon")).toBeVisible();
    expect(await rows`select id from plan_orders where coupon=${id}`).toHaveLength(0);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  },
}];
