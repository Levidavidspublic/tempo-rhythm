import { createHmac, randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

// Only the local walk imports this ephemeral fixture. No external gateway is contacted.
const key = randomUUID();
export const mailFixture = {
  TEMPO_MAIL_ADDRESS: "tempo@example.invalid",
  TEMPO_MAIL_URL: "https://example.invalid",
  TEMPO_MAIL_SIGNING_KEY: key,
  TEMPO_MAIL_API_KEY: randomUUID(),
};

export const steps: AreaStep[] = [{
  name: "connect, keep a draft, restore a thought and unlink",
  async run({ page, width, button, navigate, rows, user, beta, flow }) {
    for (const path of ["today", "tasks"]) {
      await flow(path);
      await page.waitForLoadState("load");
      const bytes = await page.evaluate(() => (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter(r => /\.(js|css)$/.test(new URL(r.name).pathname))
        .reduce((n, r) => n + r.decodedBodySize, 0));
      console.log("First load JS + CSS", path, width, bytes);
    }
    if (process.env.NEXT_PUBLIC_TEMPO_PART_MESSAGES !== "1") {
      await navigate("dump");
      await expect(button("Mail and Telegram")).toHaveCount(0);
      const response = await page.request.post(beta + "/api/parts/messages", { headers: { "accept-encoding": "identity" } });
      expect(response.status()).toBe(404);
      return;
    }
    const from = "tea" + width + "@example.invalid";
    const deliver = async (text: string, id = randomUUID(), subject = "") => {
      const data = JSON.stringify({ from, to: mailFixture.TEMPO_MAIL_ADDRESS, subject, text, id, verified: true });
      const time = String(Math.floor(Date.now()/1000));
      const response = await page.request.post(beta + "/api/parts/messages?via=mail", {
        data, headers: { "accept-encoding": "identity", "content-type": "application/json", "x-tempo-time": time,
          "x-tempo-signature": createHmac("sha256", key).update(time + "." + data).digest("hex") },
      });
      return response.status();
    };
    await navigate("dump");
    const box = page.getByLabel("What’s on your mind?");
    await box.fill("Pack the blue scarf");
    await button("Mail and Telegram").click();
    await button("Mail").click();
    await button("Get a code").click();
    const command = await page.locator(".tempo-messages strong[dir=ltr]").innerText();
    expect(await deliver(command)).toBe(200);
    await button("Check connection").click();
    const morning = page.getByLabel("Morning plan", { exact: true });
    await expect(morning).not.toBeChecked();
    await expect(morning).toBeEnabled();
    await morning.press("Space");
    await expect(page.getByLabel("Morning plan", { exact: true })).toBeChecked();
    const [saved] = await rows`select morning, reminders from message_links where user_id=${user.id} and channel='mail'`;
    expect(saved.morning).toBe(true);
    expect(saved.reminders).toBe(false);
    await page.locator(".tempo-messages").screenshot({ path: "playwright-report/messages-settings-" + width + ".png" });
    await button("Back to thoughts").click();
    const id = randomUUID();
    const subject = "מחר";
    const body = "לקנות תה";
    const words = subject + "\n" + body;
    expect(await deliver(body, id, subject)).toBe(200);
    expect(await deliver(body, id, subject)).toBe(200);
    await button("Check messages").click();
    await expect(page.locator(".tempo-messages article").filter({ hasText: words })).toHaveCount(1);
    await button("Add to the box").click();
    await expect(box).toHaveValue("Pack the blue scarf\n" + words);
    await button("Undo adding").click();
    await expect(box).toHaveValue("Pack the blue scarf");
    await button("Save away").click();
    await button("Undo move").click();
    await expect(button("Add to the box")).toBeVisible();
    const panel = page.locator(".tempo-messages");
    await panel.scrollIntoViewIfNeeded();
    const size = page.viewportSize()!;
    for (const w of width === 1280 ? [1280,768,1440] : [390]) {
      await page.setViewportSize({ width: w, height: size.height });
      await panel.evaluate((el, rtl) => el.setAttribute("dir", rtl ? "rtl" : "ltr"), w === 768);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await panel.screenshot({ path: "playwright-report/messages-" + w + ".png" });
    }
    await page.setViewportSize(size);
    await button("Mail · linked").click();
    await expect(page.getByLabel("Morning plan", { exact: true })).toBeChecked();
    await button("Unlink").click();
    await expect(button("Get a code")).toBeVisible();
    expect(await deliver("An unlinked thought")).toBe(403);
    const [row] = await rows`select destination, morning from message_links where user_id=${user.id} and channel='mail'`;
    expect(row.destination).toBeNull();
    expect(row.morning).toBe(false);
    await button("Back to thoughts").click();
    await button("Save away").click();
    await expect(button("Undo move")).toBeVisible();
  },
}];
