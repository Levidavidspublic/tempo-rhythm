import { expect, test } from "@playwright/test";

const storageStatePath = process.env.TEMPO_E2E_STORAGE_STATE;

test.describe("sign out", () => {
  test.use({ storageState: storageStatePath });

  test("sign-out button is visible", async ({ page, baseURL }) => {
    test.skip(
      Boolean(process.env.PLAYWRIGHT_BASE_URL) && !storageStatePath,
      "needs TEMPO_E2E_STORAGE_STATE",
    );

    await page.goto("/today");
    expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test.describe("signed in", () => {
    test.skip(!storageStatePath, "needs TEMPO_E2E_STORAGE_STATE");

    test("sign out lands on sign-in", async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on("console", (message) => {
        if (message.type() === "error") {
          consoleErrors.push(message.text());
        }
      });

      await page.goto("/today");
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/sign-in/);

      await page.goto("/notes");
      await expect(page).toHaveURL(/\/sign-in\?next=%2Fnotes/);

      expect(consoleErrors).toEqual([]);
    });
  });
});
