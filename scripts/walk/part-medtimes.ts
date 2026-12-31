import { mkdirSync } from "node:fs";
import { expect } from "@playwright/test";
import { safety } from "../../apps/web/lib/parts/medtimes/medicine";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "fixed words, private record and offline check",
    async run({ flow, page, rows, user, width }) {
      const name = "דוגמה " + width;
      await page.emulateMedia({ reducedMotion: "reduce" });
      await flow("settings/nags");
      const book = page.getByRole("region", { name: "Medicine reminders" });
      const button = (label: string) => book.getByRole("button", { name: label, exact: true });
      await button("Add a time").click();
      const field = book.getByLabel("Medicine name");
      await field.fill("I want to kill myself");
      await expect(book.getByText("Help is available")).toBeVisible();
      await expect(button("Save time")).toHaveCount(0);
      await expect(book.getByRole("link", { name: "101" })).toHaveCount(1);
      await expect(book.getByRole("link", { name: "1201" })).toHaveCount(1);
      await field.fill("I started cutting again last night, editing a video");
      await button("Close").click();
      await expect(field).toHaveValue("I started cutting again last night, editing a video");
      await expect(button("Save time")).toBeVisible();
      await field.fill(name);
      await book.getByLabel("Daily time").fill("08:00");
      await button("Cancel").click();
      await button("Add a time").click();
      await expect(field).toHaveValue(name);
      await page.reload();
      await expect(field).toHaveValue(name);
      await expect(book.getByLabel("Daily time")).toHaveValue("08:00");
      const label = book.locator("label").filter({ hasText: "Medicine name" }).first();
      expect(
        await label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      ).toBeGreaterThanOrEqual(18);
      await button("Save time").press("Enter");
      await expect(book.getByText(name, { exact: true })).toBeVisible();
      // Position an invented record just after its time, away from midnight.
      const hour = new Date().getUTCHours();
      const zone = hour < 12 ? "Etc/GMT-10" : hour < 18 ? "Etc/GMT+2" : "Etc/GMT-14";
      const item = book.getByRole("article", { name: name + " 08:00" });
      // Before today's time in the saved zone, yesterday is still open.
      const early =
        hour < 6 ? "UTC" : hour < 12 ? "Etc/GMT+6" : hour < 18 ? "Etc/GMT+12" : "Etc/GMT-6";
      const [previous] =
        await rows`update public.medtimes set zone=${early}, starts=now()-interval '2 days'
        where user_id=${user.id} and label=${name} returning ((now() at time zone zone)::date-1)::text as day`;
      await page.reload();
      await expect(item.getByText(previous.day, { exact: false })).toBeVisible();
      await expect(book.getByText("Tempo is not sure whether it was taken.")).toBeVisible();
      for (const line of safety(false))
        await expect(book.getByText(line, { exact: true })).toBeVisible();
      await button("History").click();
      await expect(book.getByRole("article").filter({ hasText: name }).first()).toContainText(
        previous.day
      );
      await expect(book.getByRole("article").filter({ hasText: name }).first()).toContainText(
        "Tempo is not sure whether it was taken."
      );
      await button("Back to today").click();
      await item.getByRole("button", { name: "Taken" }).click();
      await expect(item.getByText("Planned")).toBeVisible();
      await rows`update public.medtimes set zone=${zone} where user_id=${user.id} and label=${name}`;
      await page.reload();
      await item.getByText("Later · 10 min", { exact: true }).click();
      await item.getByText("Undo later").click();
      await item.getByRole("button", { name: "Taken" }).click();
      await expect(item.getByText("Undo entry")).toBeVisible();
      await page.reload();
      await expect(item.getByText("Taken", { exact: true })).toBeVisible();
      const folder = process.env.TEMPO_WALK_PICTURES;
      for (const w of [width, width === 390 ? 768 : 1440]) {
        await page.setViewportSize({ width: w, height: 980 });
        await book.evaluate((node, rtl) => {
          node.setAttribute("dir", rtl ? "rtl" : "ltr");
        }, w === 768);
        expect(await book.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        if (w >= 768) expect(await book.evaluate((node) => node.clientWidth)).toBeGreaterThan(300);
        if (folder) {
          mkdirSync(folder, { recursive: true });
          await book.screenshot({ path: folder + "/medtimes-" + w + ".png" });
        }
      }
      await page.setViewportSize({ width, height: 900 });
      await item.getByText("Undo entry").click();
      await expect(book.getByText("Tempo is not sure whether it was taken.")).toBeVisible();
      await expect(item.getByText("Later · 10 min", { exact: true })).toHaveCount(0);
      await item.getByText("Skipped", { exact: true }).click();
      await expect(item.getByText("Undo entry")).toBeVisible();
      await item.getByRole("button", { name: "Pause" }).click();
      await item.getByRole("button", { name: "Resume" }).click();
      await expect(item.getByText("Skipped", { exact: true })).toBeVisible();
      await button("History").click();
      const download = page.waitForEvent("download");
      await button("Export history").click();
      const file = await download;
      expect(file.suggestedFilename()).toBe("tempo-history.json");
      const history = await Bun.file(await file.path()).json();
      expect(history).toContainEqual(
        expect.objectContaining({ name, day: previous.day, state: "taken" })
      );
      await button("Back to today").click();
      await page.context().setOffline(true);
      await expect(button("Check again")).toBeVisible();
      await expect(button("Taken")).toHaveCount(0);
      await page.context().setOffline(false);
      await expect(item.getByText("Skipped", { exact: true })).toBeVisible();
    },
  },
];
