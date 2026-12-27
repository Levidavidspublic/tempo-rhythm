import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const historySteps: AreaStep[] = [
  {
    name: "Coach history and Activity open their destinations",
    async run({ page, width, flow, navigate }) {
      const content = page.locator(".content > fieldset");
      await flow("today");
      await navigate("history");
      const coach = content.getByRole("button", { name: "Coach", exact: true });
      await coach.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator('[data-screen="coach"]')).toBeVisible();

      const title = "Garden notebook " + width;
      await flow("notes");
      await page.getByRole("button", { name: "New page", exact: true }).click();
      await page.locator("input[name=title]").fill(title);
      await page.getByRole("button", { name: "Start blank", exact: true }).click();
      await page.getByRole("button", { name: "Save page", exact: true }).click();
      await expect(content).toHaveAttribute("aria-busy", "false");
      await navigate("activity");
      const entry = content.getByRole("button", { name: new RegExp(title) }).first();
      await expect(entry.locator("time")).toHaveText(/^\d\d:\d\d$/);
      await entry.focus();
      await page.keyboard.press("Enter");
      await expect(content.getByLabel("Title", { exact: true })).toHaveValue(title);
    },
  },
];
