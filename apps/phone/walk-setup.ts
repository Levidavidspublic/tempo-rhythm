import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";

// Dedicated first-run regression. The walk supplies an approved account that has no profile yet.
export async function walkSetup(page: Page, email: string, inbox: () => string | undefined) {
  const bundle = process.env.PHONE_EXPORT;
  const output = process.env.PHONE_PICTURES;
  const browser = page.context().browser();
  assert(bundle && output && browser);
  const service = "https://127.0.0.1:" + process.env.TEMPO_WALK_INSFORGE_PORT;
  const phone = await browser.newPage({ ignoreHTTPSErrors: true });
  let failOnce = true;
  let saveOnce = true;
  let reads = 0;
  let writes = 0;
  await phone.route("**/*", route => {
    const req = route.request();
    const { origin, pathname } = new URL(req.url());
    if (origin !== service) return route.abort();
    if (pathname.startsWith("/api/")) {
      if (pathname.endsWith("/sessions") && failOnce) {
        failOnce = false;
        return route.abort();
      }
      if (pathname.endsWith("/profiles") && req.method() === "PATCH") {
        if (saveOnce) {
          saveOnce = false;
          return route.abort();
        }
        writes++;
      }
      if (pathname.endsWith("/tasks")) reads++;
      return route.continue();
    }
    const path = resolve(bundle, "." + (pathname === "/" ? "/index.html" : pathname));
    return path.startsWith(resolve(bundle) + "/") ? route.fulfill({ path }) : route.abort();
  });
  const button = (name: string) => phone.getByRole("button", { name, exact: true });
  const field = phone.getByLabel("What should we call you?");
  const alert = phone.getByRole("alert");
  async function pictures(step: string) {
    for (const width of [390, 1280]) {
      await phone.setViewportSize({width, height: width === 390 ? 844 : 900});
      for (const colorScheme of ["light", "dark"] as const) {
        await phone.emulateMedia({colorScheme});
        await phone.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); });
        assert(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await phone.screenshot({path: output + "/" + step + "-" + width + "-" + colorScheme + ".png"});
      }
    }
  }
  async function login(offline: boolean) {
    await phone.getByLabel("Email address").fill(email);
    await button("Send code").click();
    const digits = phone.getByLabel("Six-digit code");
    await digits.waitFor();
    const code = inbox();
    assert(code);
    await digits.fill(code);
    if (offline) {
      await button("Sign in").click();
      await alert.waitFor();
      assert((await digits.inputValue()) === code);
    }
    await button("Sign in").click();
  }
  try {
    await phone.goto(service);
    await login(true);
    await field.waitFor();
    await pictures("first-time");
    const start = button("Start my day");
    await field.fill("   ");
    await expect(start).toBeDisabled();
    await field.press("Enter");
    await field.fill("  Rowan  ");
    await start.click();
    await alert.waitFor();
    await expect(field).toHaveValue("  Rowan  ");
    assert.equal(reads, 0);
    assert.equal(writes, 0);
    await start.click();
    const today = phone.getByRole("heading", { name: "Today", exact: true });
    await today.waitFor();
    assert.equal(writes, 1);
    assert(reads > 0);
    await pictures("first-today");
    await button("More").click();
    await button("Settings").click();
    await button("Sign out").click();
    await login(false);
    await today.waitFor();
    await expect(field).toHaveCount(0);
    assert.equal(writes, 1);
  } finally {
    await phone.close();
  }
}
