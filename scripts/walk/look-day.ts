// Today and Tasks in the new look, with a real account and a real database. today.ts uses these when the look is on.
import assert from "node:assert/strict";
import { expect, type Page } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import type { AreaStep } from "../tempo-walk";

const ready = ".tf .content > fieldset[aria-busy=false]";
const zoneOf = (page: Page) => page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
const row = (page: Page, title: string) => page.locator(".look-row", { hasText: title });
async function more(page: Page, title: string, action: string) {
  await row(page, title).locator(".look-more").click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}
const undo = (page: Page) => page.locator(".undo").getByRole("button", { name: "Undo", exact: true });

export const steps: AreaStep[] = [
  {
    name: "new look: one next thing, a tick and Undo in its line",
    async run({ page, flow, rows, user, other, width }) {
      const zone = await zoneOf(page);
      await rows`insert into user_preferences(user_id,time_zone) values(${user.id},${zone}) on conflict do nothing`;
      await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      const day = calendar(zone).date();
      await rows`update tasks set deleted_at=1 where user_id=${user.id} and deleted_at is null`;
      for (const [i, title] of ["Sketch", "Read", "Write", "Garden"].entries())
        await rows`insert into tasks(user_id,title,status,priority,do_on,created_at,updated_at)
          values(${user.id},${title + width},'todo','high',${day},${i + 1},${i + 1})`;
      await rows`insert into tasks(user_id,title,status,priority,do_on,created_at,updated_at)
        values(${user.id},${"Earlier" + width},'todo','high',${shift(day, -3)},9,9)`;
      await rows`insert into tasks(user_id,title,status,priority,do_on,created_at,updated_at)
        values(${other.id},${"Private" + width},'todo','high',${day},1,1)`;
      await flow("today");
      const card = page.locator(".look-hero");
      await expect(card).toHaveCount(1);
      const title = await card.getByRole("heading").innerText();
      await card.getByRole("button", { name: "Done: " + title }).click();
      await expect(card.getByRole("heading")).not.toHaveText(title);
      const status = async () => (await rows`select status from tasks where user_id=${user.id} and title=${title}`)[0].status;
      await expect.poll(status).toBe("done");
      await page.getByRole("button", { name: "Undo, " + title }).click();
      await expect(card.getByRole("heading")).toHaveText(title);
      await expect.poll(status).toBe("todo");
      await expect(page.getByText("Private" + width)).toHaveCount(0);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    },
  },
  {
    name: "new look: left over from before moves behind three dots",
    needs: ["new look: one next thing, a tick and Undo in its line"],
    async run({ page, flow, rows, user, width, button }) {
      await flow("today");
      const title = "Earlier" + width;
      const day = calendar(await zoneOf(page)).date();
      const planned = async () => (await rows`select do_on::text as day from tasks where user_id=${user.id} and title=${title}`)[0].day;
      const before = await planned();
      await button("Left over from before").click();
      await more(page, title, "Tomorrow");
      await expect.poll(planned).toBe(shift(day, 1));
      await undo(page).click();
      await expect.poll(planned).toBe(before);
      await flow("today");
      await button("Left over from before").click();
      await button("Start fresh").click();
      await button("Undo start fresh").waitFor();
      assert.equal(await planned(), null);
      await button("Undo start fresh").click();
      await expect.poll(planned).toBe(before);
    },
  },
  {
    name: "new look: the second of two tabs is told that the task changed",
    needs: ["new look: one next thing, a tick and Undo in its line"],
    async run({ page, flow, rows, user, width }) {
      await flow("tasks");
      const title = "Garden" + width;
      await rows`update tasks set updated_at=updated_at+1,do_on=null where user_id=${user.id} and title=${title}`;
      await more(page, title, "Tomorrow");
      await expect(page.locator("#flow-error")).toContainText("This record changed or expired");
      assert.equal((await rows`select do_on from tasks where user_id=${user.id} and title=${title}`)[0].do_on, null);
      await page.locator("#flow-error").getByRole("button", { name: "Reload" }).click();
      await page.locator(ready).waitFor();
      await expect(page.locator("#flow-error")).toHaveCount(0);
    },
  },
  {
    name: "new look: help comes before a request",
    needs: ["new look: one next thing, a tick and Undo in its line"],
    async run({ page, flow, rows, user, button }) {
      await flow("today");
      const title = await page.locator(".look-hero").getByRole("heading").innerText();
      const calls: string[] = [];
      page.on("request", (r) => {
        if (r.url().endsWith("/api/flow/coach") && r.postDataJSON()?.op === "stuck") calls.push("stuck");
      });
      const danger = "בלעתי קופסה שלמה";
      await rows`update tasks set title=${danger},updated_at=updated_at+1 where user_id=${user.id} and title=${title}`;
      try {
        await flow("today");
        await expect(page.locator(".look-hero")).toContainText(danger);
        await button("I'm stuck").click();
        const help = page.getByRole("alert").filter({ hasText: "Help is available" });
        await expect(help.locator('a[href="tel:101"]')).toBeFocused();
        await help.locator('a[href="tel:101"]').click({ trial: true });
        assert.deepEqual(calls, []);
      } finally {
        await rows`update tasks set title=${title},updated_at=updated_at+1 where user_id=${user.id} and title=${danger}`;
      }
    },
  },
  {
    name: "new look: add for tomorrow, with words that survive a reload",
    async run({ page, flow, rows, user, width, button }) {
      await flow("tasks");
      const title = "Plant beans " + width;
      const day = calendar(await zoneOf(page)).date();
      const field = page.getByLabel("Quick add", { exact: true });
      await field.fill(title);
      await expect(field).toHaveValue(title);
      await page.waitForTimeout(500);
      await page.reload();
      await page.locator(ready).waitFor();
      await expect(field).toHaveValue(title);
      const tomorrow = shift(day, 1);
      await page.getByRole("button", { name: /Day to work on it/ }).click();
      if (tomorrow.slice(0, 7) !== day.slice(0, 7)) await page.getByRole("button", { name: "Month after" }).click();
      await page.getByRole("grid").locator("button:not([data-other])").getByText(String(Number(tomorrow.slice(8))), { exact: true }).click();
      await button("Add task").click();
      await row(page, title).waitFor();
      const [saved] = await rows`select do_on::text as day,due_at from tasks where user_id=${user.id} and title=${title} and deleted_at is null`;
      assert.deepEqual({ ...saved }, { day: tomorrow, due_at: null });
    },
  },
  {
    name: "new look: Remove, another screen, and Undo",
    needs: ["new look: add for tomorrow, with words that survive a reload"],
    async run({ page, rows, user, width }) {
      const title = "Plant beans " + width;
      const gone = async () => (await rows`select deleted_at from tasks where user_id=${user.id} and title=${title}`)[0].deleted_at !== null;
      await more(page, title, "Remove");
      const line = page.locator(".look-gone");
      await expect(line).toContainText("Removed.");
      await expect.poll(gone).toBe(true);
      const go = (name: string) => page.locator(width === 390 ? ".dock" : ".rail").getByRole("button", { name, exact: true }).click();
      await go("Today");
      await page.locator(".look-hero").waitFor();
      await go("Tasks");
      await line.getByRole("button", { name: "Undo" }).click();
      await row(page, title).locator(".look-more").waitFor();
      await expect.poll(gone).toBe(false);
    },
  },
  {
    name: "new look: a date chosen in the task is saved as that day",
    needs: ["new look: Remove, another screen, and Undo"],
    async run({ page, rows, user, width }) {
      const title = "Plant beans " + width;
      await page.getByRole("button", { name: title, exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "Task details" });
      await expect(page.locator('input[type="date"], input[type="time"]')).toHaveCount(0);
      await sheet.getByRole("button", { name: /Must be done by/ }).click();
      await page.getByRole("grid").locator('[aria-current="date"]').click();
      await sheet.getByRole("button", { name: "Save", exact: true }).click();
      await expect(sheet).toHaveCount(0);
      const [saved] = await rows`select due_on::text as day from tasks where user_id=${user.id} and title=${title}`;
      assert.equal(saved.day, calendar(await zoneOf(page)).date());
      await rows`update tasks set deleted_at=1 where user_id=${user.id} and deleted_at is null`;
    },
  },
];
