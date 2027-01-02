// Today and Tasks in the new look, with a real account and a real database. today.ts uses these when the look is on.
import assert from "node:assert/strict";
import { expect, type Locator, type Page } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import type { AreaStep } from "../tempo-walk";

/** Whether this run has the new look. Shared steps then follow a button to its new place. */
export const look = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1";
const ready = ".tf .content > fieldset[aria-busy=false]";
const zoneOf = (page: Page) => page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
export const row = (page: Page, title: string) => page.locator(".look-row", { hasText: title });
export async function more(page: Page, title: string, action: string) {
  await row(page, title).locator(".look-more").click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}
const dayButton = (page: Page) => page.getByRole("button", { name: /^Day to work on it/ });
// Some browsers write "Fri 1 January" and some "Fri, 1 January".
const said = (day: string) => new Date(day + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric" }).replace(",", "");
const named = (before: string, day: string) => new RegExp("^" + before + said(day).replace(" ", ",? ") + "$");
/** The circle that finishes a task, on Today and on Tasks. A line of the new look says what its circle does. */
export const circle = (page: Page, title: string) => page.getByRole("checkbox", { name: (look ? "Done: " : "") + title, exact: true });
/** The day that Quick add would plan. */
export async function plannedDay(page: Page) {
  if (!look) return page.locator("input[name=do]").inputValue();
  const words = (await dayButton(page).getAttribute("aria-label"))!.split(": ")[1];
  const at = new Date(words + " 12:00");
  const day = [at.getFullYear(), String(at.getMonth() + 1).padStart(2, "0"), String(at.getDate()).padStart(2, "0")].join("-");
  assert.equal(said(day), words.replace(",", ""));
  return day;
}
export async function expectDay(page: Page, day: string) {
  if (look) await expect(dayButton(page)).toHaveAttribute("aria-label", named("Day to work on it: ", day));
  else await expect(page.locator("input[name=do]")).toHaveValue(day);
}
/** Our own month: to the right month, then the day. */
export async function pickIn(page: Page, button: Locator, day: string) {
  const words = (await button.getAttribute("aria-label"))!.split(": ")[1];
  const from = words === "Choose a day" ? new Date() : new Date(words + " 12:00");
  await button.click();
  const grid = page.getByRole("grid");
  await grid.waitFor();
  for (let left = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 - from.getFullYear() * 12 - from.getMonth(); left; left -= Math.sign(left))
    await page.getByRole("button", { name: left > 0 ? "Month after" : "Month before" }).click();
  await grid.getByRole("button", { name: named("", day) }).click();
}
export async function chooseDay(page: Page, day: string) {
  await pickIn(page, dayButton(page), day);
  await expectDay(page, day);
}
/** The field "Day" inside one line of a list that is looked over before it is saved. */
export async function setRowDay(page: Page, line: Locator, day: string) {
  if (look) await pickIn(page, line.getByRole("button", { name: /^Day: / }), day);
  else await line.getByLabel("Day").fill(day);
  await expectRowDay(line, day);
}
export async function expectRowDay(line: Locator, day: string) {
  if (look) await expect(line.getByRole("button", { name: named("Day: ", day) })).toBeVisible();
  else await expect(line.getByLabel("Day")).toHaveValue(day);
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
      // The steps before these had tasks with the same names and have removed them. Whoever looks by name has to leave those out.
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
      const status = async () => (await rows`select status from tasks where user_id=${user.id} and title=${title} and deleted_at is null`)[0].status;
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
      // An earlier step has started fresh. Its five minutes of Undo are over here, as they are for a person who comes back.
      await rows`update today_fresh set previous='[]',until_ms=0 where user_id=${user.id}`;
      await flow("today");
      const title = "Earlier" + width;
      const day = calendar(await zoneOf(page)).date();
      const planned = async () => (await rows`select do_on::text as day from tasks where user_id=${user.id} and title=${title} and deleted_at is null`)[0].day;
      const before = await planned();
      await button("Left over from before").click();
      await more(page, title, "Tomorrow");
      await expect.poll(planned, { timeout: 15000 }).toBe(shift(day, 1));
      await undo(page).click();
      await expect.poll(planned, { timeout: 15000 }).toBe(before);
      await flow("today");
      await button("Left over from before").click();
      await button("Start fresh").click();
      await button("Undo start fresh").waitFor();
      assert.equal(await planned(), null);
      await button("Undo start fresh").click();
      await expect.poll(planned, { timeout: 15000 }).toBe(before);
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
      const title = "Plant peas " + width;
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
      const title = "Plant peas " + width;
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
      const title = "Plant peas " + width;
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
