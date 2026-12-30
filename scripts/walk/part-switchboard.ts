// A loopback-only browser walk. No account, external requests or model.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { names, parts } from "../../apps/web/lib/parts/switchboard/catalog";
import { ownerPage } from "../../apps/web/lib/server/ops/parts/switchboard";

const directory = "../reports/kit/switchboard";
await mkdir(directory, { recursive: true });
const id = "example-owner";
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const nextUrl = new URL(request.url);
    if (nextUrl.pathname !== "/switchboard") return new Response(null, { status: 404 });
    return ownerPage(Object.assign(request, { nextUrl }) as Parameters<typeof ownerPage>[0],
      [parts[0].flag, parts[1].flag], { TEMPO_SWITCHBOARD_OWNER_ID: id }, {
        identity: async () => ({
          user: { id, email: "example@example.org", emailVerified: true },
          gate: { user_id: id, is_active: true, deleted_at: null, approval_status: "approved" },
        }),
        admin: async () => !nextUrl.searchParams.has("denied"),
      });
  },
});
try {
  const browser = await chromium.launch();
  try {
    const url = new URL("/switchboard", server.url).href;
    for (const width of [390, 768, 1280, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce",
        locale: width === 768 ? "he-IL" : "en-US" });
      await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
      assert.equal((await page.goto(url + "?denied"))?.status(), 404);
      assert.equal((await page.goto(url))?.status(), 200);
      assert.equal(await page.locator("html").getAttribute("dir"), width === 768 ? "rtl" : "ltr");
      await page.keyboard.press("Tab");
      const download = page.waitForEvent("download");
      await page.keyboard.press("Enter");
      assert.equal(await readFile(await (await download).path(), "utf8"), names(parts));
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      assert.equal(await page.locator("details[open]").count(), 1);
      assert.ok((await page.locator("main").ariaSnapshot()).includes("Switchboard"));
      await page.screenshot({ path: directory + "/" + width + ".png", fullPage: true });
      for (const summary of await page.locator("summary").all()) {
        await summary.focus();
        if (!await summary.evaluate(el => el.parentElement?.hasAttribute("open"))) await page.keyboard.press("Space");
        assert.equal(await page.locator("details[open]").count(), 1);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await page.keyboard.press("Enter");
      assert.equal(await page.locator("details[open]").count(), 0);
      await page.close();
      console.log(width, "passed");
    }
  } finally { await browser.close(); }
} finally { server.stop(true); }
