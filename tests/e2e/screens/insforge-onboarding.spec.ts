import { expect, test } from "@playwright/test";

const state = process.env.TEMPO_E2E_STORAGE_STATE;
const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

test.describe("returning invited InsForge tester", () => {
  test.skip(!state || process.env.NEXT_PUBLIC_DATA_BACKEND !== "insforge",
    "Requires authenticated storage state for an approved account that completed setup");
  test.use({ storageState: state });

  test("resumes the requested planner after setup", async ({ page }) => {
    await page.goto(new URL("/onboarding?next=%2Fplan", base).href);
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.getByTestId("plan-day")).toBeVisible();
  });

  test("a nested onboarding destination returns to today once", async ({ page }) => {
    await page.goto(new URL("/onboarding?next=%2Fonboarding%3Fstep%3D5", base).href);
    await expect(page).toHaveURL(/\/today$/);
    await page.reload();
    await expect(page).toHaveURL(/\/today$/);
  });
});
