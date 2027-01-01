import { expect, test, type Page } from "@playwright/test";
import { open, prepare } from "./jan-help-page";

test.use({ viewport: { width: 390, height: 480 }, reducedMotion: "reduce" });
test.beforeAll(prepare);

async function links(page: Page, numbers: string[]) {
  const panel = page.getByRole("alert").filter({ hasText: /118|ambulance|אמבולנס/ });
  await expect(panel).toBeVisible();
  await expect(panel.locator('a[href^="tel:"]')).toHaveCount(numbers.length);
  for (const number of numbers) {
    const link = panel.getByRole("link", { name: number, exact: true });
    await expect(link).toHaveAttribute("href", "tel:" + number);
    await link.click({ trial: true });
  }
}

for (const path of ["coach", "brain-dump", "sign-in", "tasks", "week", "notes/new", "today", "rooms"]) {
  test(path + " shows local emergency links while typing at 390", async ({ page }) => {
    test.setTimeout(90000);
    const calls: string[] = [];
    if (path === "sign-in") {
      await page.goto("/sign-in");
      await expect(page.getByLabel("Email", { exact: true })).toBeEditable();
    } else {
      await open(page, path, true, { rooms: [], runs: [], proposals: [], available: true });
    }
    if (path === "today") await page.getByRole("button", { name: "Plan my day with me" }).click();
    if (path === "rooms") await page.getByRole("button", { name: "New room" }).click();
    const box = path === "coach" ? page.locator("[data-component=Composer] textarea")
      : path === "brain-dump" ? page.locator(".capture textarea")
      : path === "today" ? page.getByLabel(/What is on your mind\?/)
      : page.getByLabel(({ "sign-in": "Email", tasks: "Quick add", week: "Title", "notes/new": "Ask the coach", rooms: "Room name" } as Record<string, string>)[path], { exact: true });
    await expect(box).toBeEditable();
    page.on("request", r => {
      if (/hitting|chest pain|מרביץ|נושם/.test(r.postData() ?? "")) calls.push(r.method());
    });
    const text = path === "brain-dump" ? "בעלי מרביץ לי" : "My husband is hitting me";
    await box.fill(text);
    await links(page, ["100", "118", "101"]);
    await expect(box).toHaveValue(text);
    await box.fill(path === "coach" ? "הבן שלי לא נושם" : "chest pain");
    await links(page, ["101"]);
    await page.waitForTimeout(600);
    expect(calls).toEqual([]);
  });
}
