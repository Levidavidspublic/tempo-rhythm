import { expect, test } from "@playwright/test";

const state = process.env.TEMPO_E2E_STORAGE_STATE;
const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

test.describe("InsForge personal notes", () => {
  test.skip(!state || process.env.NEXT_PUBLIC_DATA_BACKEND !== "insforge",
    "Requires an invited InsForge test account with authenticated storage state");
  test.use({ storageState: state });

  test("a tab keeps the open template draft when the editor remounts", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("tempo-lang", "en"));
    await page.goto(new URL("/notes", base).href);
    await page.getByRole("link", { name: "New page", exact: true }).click();
    await page.getByRole("button", { name: "Start a plain note" }).click();
    const marker = `Unsaved ${crypto.randomUUID()}`;
    await page.getByLabel("Plain note").fill(marker);
    await page.goBack();
    await expect(page.getByRole("heading", { name: "My pages" })).toBeVisible();
    await page.goForward();
    await expect(page.getByLabel("Plain note")).toHaveValue(marker);
  });

  test("save a template, reopen it, update the content, and reload", async ({ page }) => {
    const marker = `Acceptance ${crypto.randomUUID()}`;
    await page.addInitScript(()=>localStorage.setItem("tempo-lang","en"));
    await page.goto(new URL("/notes/new?lang=en", base).href);
    await page.getByRole("button", { name: "Start a plain note" }).click();
    await page.getByLabel("Plain note").fill(marker);
    await page.getByRole("button", { name: "Save page" }).click();
    await expect(page).toHaveURL(/\/notes\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel("Page text")).toHaveValue(marker);
    await page.getByLabel("Title", { exact: true }).fill(marker);
    await page.getByLabel("Page text").fill(`${marker} edited`);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved");
    await page.reload();
    await expect(page.getByLabel("Page text")).toHaveValue(`${marker} edited`);
    await page.getByRole("link", { name: "All pages" }).click();
    await page.getByRole("link", { name: marker, exact: true }).click();
    await expect(page.getByLabel("Page text")).toHaveValue(`${marker} edited`);
  });
});
