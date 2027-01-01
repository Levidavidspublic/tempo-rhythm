// Link anything with @, on the real build and database: a page, a task and a Coach message, both directions.
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const folder = "playwright-report/part-links";
const picture = (page: Page, name: string) => {
  mkdirSync(folder, { recursive: true });
  return page.screenshot({ path: join(folder, name + ".png"), fullPage: true });
};
const told = (step: AreaStep): AreaStep => ({ ...step, run: async (w) => {
  try { await step.run(w); } catch (error) {
    console.error(w.width, step.name, String(error instanceof Error ? error.stack : error).replaceAll(/\x1b\[[0-9;]*m/g, "").slice(0, 1800));
    await picture(w.page, w.width + "-failed-" + steps.findIndex(({ name }) => name === step.name));
    throw error;
  }
} });
const ids = new Map<string, { task: string; second: string; page: string; habit: string }>();
const of = (w: AreaWalk) => ids.get(w.user.id + w.width)!;
const herbs = (w: AreaWalk) => "Water the herbs " + w.width;
const list = (page: Page) => page.getByRole("listbox", { name: "Link to" });
const option = (page: Page, name: string) => list(page).getByRole("option", { name: new RegExp(name) });

/** A screen that just opened draws itself once more when its rows come, and folds the list again. */
const unfold = (page: Page, line: string, place: string, name: string) => expect(async () => {
  const button = page.locator(".at-places").getByRole("button", { name: place });
  if (!(await button.isVisible())) await page.getByText(line).click({ timeout: 2000 });
  await picture(page, name);
  await button.click({ timeout: 2000 });
}).toPass({ timeout: 30000 });

export const steps: AreaStep[] = ([
  {
    name: "a page links a task with a tap and a habit with Enter",
    async run(w) {
      const { page, rows, user, other, width, flow } = w;
      const now = Date.now();
      const made = { task: crypto.randomUUID(), second: crypto.randomUUID(), page: crypto.randomUUID(), habit: crypto.randomUUID() };
      ids.set(user.id + width, made);
      await rows`insert into public.tasks(id,user_id,title,description,status,priority,created_at,updated_at) values
        (${made.task},${user.id},${herbs(w)},'Use the small can','todo','medium',${now},${now}),
        (${made.second},${user.id},${"Buy a can " + width},'','todo','medium',${now},${now}),
        (${crypto.randomUUID()},${other.id},${"Water of the other " + width},'','todo','medium',${now},${now})`;
      await rows`insert into public.habits(id,user_id,name,cadence,created_at,updated_at) values(${made.habit},${user.id},${"Waltz " + width},'daily',${now},${now})`;
      await rows`insert into public.notes(id,user_id,title,body,created_at,updated_at) values(${made.page},${user.id},${"Garden " + width},'Plan.',${now},${now})`;
      await flow("notes/" + made.page);
      const editor = page.getByLabel("Page content");
      await editor.click();
      await page.keyboard.press("Control+End");
      await page.keyboard.type(" me@example.com and @");
      await page.waitForTimeout(500);
      await expect(list(page)).toHaveCount(0);
      await page.keyboard.type("wat");
      await expect(option(page, herbs(w))).toBeVisible();
      await expect(option(page, "of the other " + width)).toHaveCount(0);
      expect(await list(page).getByRole("option").count()).toBeLessThanOrEqual(6);
      await picture(page, width + "-page-list");
      await option(page, herbs(w)).click();
      await page.keyboard.type("then @walt");
      await expect(option(page, "Waltz " + width)).toBeVisible();
      await page.keyboard.press("Enter");
      await page.keyboard.type("and @wat");
      await expect(list(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(list(page)).toHaveCount(0);
      await page.keyboard.type("er later");
      await expect(editor.locator("[data-at]")).toHaveText(["@" + herbs(w), "@Waltz " + width]);
      await page.getByRole("button", { name: "Save page" }).click();
      const words = `Plan. me\\@example.com and @${herbs(w)} then @Waltz ${width} and @water later`;
      await expect.poll(async () => (await rows`select body from public.notes where id=${made.page}`)[0].body.trim()).toBe(words);
      await picture(page, width + "-page");
      await page.getByRole("button", { name: "Preview", exact: true }).click();
      await page.locator(".prose .at-link", { hasText: herbs(w) }).click();
      const sheet = page.getByRole("dialog", { name: "Task details" });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByText("Mentioned in 1 place")).toBeVisible();
      await unfold(page, "Mentioned in 1 place", "Garden " + width, width + "-task-mentioned");
      await expect(page.getByLabel("Page content")).toBeVisible();
    },
  },
  {
    name: "a task links a task, and the words stay when the search fails",
    needs: ["a page links a task with a tap and a habit with Enter"],
    async run(w) {
      const { page, rows, width, flow, button } = w;
      await flow("tasks");
      await button("Buy a can " + width).click();
      const sheet = page.getByRole("dialog", { name: "Task details" });
      const field = sheet.locator('textarea[name="description"]');
      await page.route("**/api/flow/links", (route) => route.abort());
      await field.click();
      await page.keyboard.type("For @wat");
      await page.waitForTimeout(600);
      await expect(field).toHaveValue("For @wat");
      await page.unroute("**/api/flow/links");
      await page.keyboard.type("er the");
      await option(page, herbs(w)).click();
      await expect(field).toHaveValue(`For @${herbs(w)} `);
      await picture(page, width + "-task");
      await sheet.getByRole("button", { name: "Save", exact: true }).click();
      await expect.poll(async () => (await rows`select description from public.tasks where id=${of(w).second}`)[0].description).toBe("For @" + herbs(w));
      await button("Buy a can " + width).click();
      await sheet.locator(".at-row").getByRole("button", { name: herbs(w) }).click();
      await expect(sheet.getByLabel("Title")).toHaveValue(herbs(w));
      await expect(sheet.getByText("Mentioned in 2 places")).toBeVisible();
    },
  },
  {
    name: "a Coach message links a habit, help stays first, and a removed task is plain words",
    needs: ["a task links a task, and the words stay when the search fails"],
    async run(w) {
      const { page, rows, width, flow, user } = w;
      await flow("coach");
      const box = page.getByRole("textbox", { name: "Message", exact: true });
      await box.click();
      await page.keyboard.type("I want to kill myself @walt");
      await expect(list(page)).toBeVisible();
      for (const number of ["101", "1201"]) await page.locator(`a[href="tel:${number}"]:visible`).first().click({ trial: true });
      await picture(page, width + "-coach-help");
      await box.fill("");
      await page.keyboard.type("Help me start @walt");
      await option(page, "Waltz " + width).click();
      await expect(box).toHaveValue(`Help me start @Waltz ${width} `);
      await picture(page, width + "-coach");
      await box.fill("");
      // A saved talk, because no AI answers here.
      const chat = crypto.randomUUID(), now = Date.now();
      await rows`insert into public.conversations(id,user_id,title,created_at,updated_at) values(${chat},${user.id},${"Morning " + width},${now},${now})`;
      await rows`insert into public.messages(id,user_id,conversation_id,role,content,created_at,updated_at)
        values(${crypto.randomUUID()},${user.id},${chat},'user',${"Help me start @Waltz " + width},${now},${now})`;
      await flow("coach");
      await page.getByRole("button", { name: "Continue last chat" }).click();
      const said = page.locator('.tp-msg[data-role="user"]');
      await expect(said.getByRole("button", { name: "Waltz " + width, exact: true })).toBeVisible();
      await picture(page, width + "-coach-said");
      await said.getByRole("button", { name: "Waltz " + width, exact: true }).click();
      await expect(page.getByText("Mentioned in 2 places")).toBeVisible();
      await flow("habits/" + of(w).habit);
      await unfold(page, "Mentioned in 2 places", "Morning " + width, width + "-habit-mentioned");
      await page.getByRole("button", { name: "Waltz " + width, exact: true }).click();
      await expect(page.getByText("Mentioned in 2 places")).toBeVisible();
      await rows`update public.tasks set deleted_at=${now} where id=${of(w).task}`;
      await flow("notes/" + of(w).page);
      await expect(page.getByLabel("Page content").locator("[data-at]")).toHaveText(["@Waltz " + width]);
      await expect(page.getByLabel("Page content")).toContainText("@" + herbs(w));
      await picture(page, width + "-gone");
    },
  },
] satisfies AreaStep[]).map(told);
