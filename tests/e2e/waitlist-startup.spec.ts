import { expect, test } from "@playwright/test";

test("early Enter stays local, then a failed join can be retried", async ({ page }) => {
  const email = "local-check@example.invalid";
  let release!: () => void;
  const scripts = new Promise<void>((ready) => {
    release = ready;
  });
  const calls: string[] = [];
  await page.route("**/_next/**/*.js*", async (route) => {
    await scripts;
    await route.continue();
  });
  await page.route("**/api/waitlist", async (route) => {
    const req = route.request();
    expect(req.method()).toBe("POST");
    expect(req.postDataJSON().email).toBe(email);
    calls.push(req.method());
    await route.fulfill({ status: calls.length === 1 ? 502 : 200, json: { ok: calls.length > 1 } });
  });
  const field = page.getByLabel("Your email");
  const join = page.getByRole("button", { name: "Join the waitlist" });
  try {
    await page.goto("/coming-soon", { waitUntil: "commit" });
    await expect(page.locator("form[data-join]")).toHaveAttribute("method", "post");
    await expect(join).toBeDisabled();
    await field.fill(email);
    await field.press("Enter");
    await expect(page).toHaveURL("/coming-soon");
    expect(calls).toHaveLength(0);
  } finally {
    release();
  }
  await expect(join).toBeEnabled();
  await expect(field).toHaveValue(email);
  await field.press("Enter");
  await expect(page.locator(".tf-page [role=alert]")).toBeVisible();
  await expect(field).toHaveValue(email);
  await join.click();
  await expect(page.locator("[data-joined]")).toBeVisible();
  await expect(page.locator(".tf-page [role=alert]")).toBeHidden();
  await expect(page).toHaveURL("/coming-soon");
  expect(calls).toHaveLength(2);
});
