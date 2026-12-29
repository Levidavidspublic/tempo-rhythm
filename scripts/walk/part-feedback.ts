import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "help, offline feedback and reply",
    async run({ page, flow, rows, user, width }) {
      await flow("today");
      await page.locator(".feedback-launch").click();
      const ui = page.locator("[data-feedback] dialog");
      const note = ui.locator("#feedback-note");
      await note.fill("I want to kill myself");
      await ui.getByText("Send", { exact: true }).click();
      await expect(ui.getByRole("alert")).toBeVisible();
      await note.fill("The date moved.");
      await ui.getByText("Add picture").click();
      await ui.locator("svg").focus();
      await page.keyboard.press("Space");
      await ui.getByText("Undo brush").click();
      if (process.env.TEMPO_WALK_PICTURES)
        await page.screenshot({
          path: process.env.TEMPO_WALK_PICTURES + "/feedback-" + width + ".png",
        });
      await page.context().setOffline(true);
      try {
        await ui.getByText("Send", { exact: true }).click();
        await expect(ui.getByText("Try again", { exact: true })).toBeVisible();
      } finally {
        await page.context().setOffline(false);
      }
      await expect(
        ui.getByText("Undo send", { exact: true }).first(),
      ).toBeVisible();
      const reports =
        await rows`select id from part_feedback where user_id=${user.id}`;
      expect(reports).toHaveLength(1);
      await rows`update part_feedback set answer='Date fixed' where user_id=${user.id}`;
      await page.keyboard.press("Escape");
      await page.locator(".feedback-launch").click();
      await expect(ui.getByText("Date fixed")).toBeVisible();
      await ui.getByText("Undo send").click();
      await expect(ui.getByText("Removed.")).toBeVisible();
    },
  },
];
