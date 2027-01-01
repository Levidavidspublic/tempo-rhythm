import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect as patient, type Page } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

// A busy machine is slow, not broken.
const expect = patient.configure({ timeout: 45_000 });
const folder = "playwright-report/hobby";
mkdirSync(folder, { recursive: true });
async function picture(page: Page, name: string, width: number) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: join(folder, `${name}-${width}.png`), fullPage: true });
}

export const steps: AreaStep[] = [{
  name: "From one word to a goal, a habit and a step on Today, and back",
  async run({ page, width, flow, rows, user, other }) {
    const button = (name: string) => page.locator(".hobby").getByRole("button", { name, exact: true }).first();
    const count = async () => (await rows`select
      (select count(*)::int from goals where user_id=${user.id} and deleted_at is null) as goals,
      (select count(*)::int from habits where user_id=${user.id} and deleted_at is null) as habits,
      (select count(*)::int from tasks where user_id=${user.id} and deleted_at is null) as tasks,
      (select count(*)::int from part_roadmap where user_id=${user.id}) as paths`)[0];
    const before = await count();
    await flow("hobby");
    const field = page.getByLabel("What do you want to get into?");

    await field.fill("I want to kill myself");
    await expect(page.locator('a[href="tel:101"]').first()).toBeVisible();
    await expect(page.locator('a[href="tel:1201"]').first()).toBeVisible();
    await field.fill("");

    await button("Sourdough").click();
    await expect(field).toHaveValue("Sourdough");
    await picture(page, "1-subject", width);
    await page.reload();
    await expect(field).toHaveValue("Sourdough");
    await button("Next").click();
    await button("15 min").click();
    await page.getByLabel("What do you already have, and what may it cost?").fill("An oven and flour");
    await picture(page, "2-questions", width);
    await button("Make my path").click();
    await expect(button("Yes, start")).toBeVisible();
    await expect(page.locator(".hobby-safe")).toContainText("throw it out");
    await expect(page.locator(".hobby")).toContainText("A general path. Check it with a teacher or a club.");
    expect(await count()).toEqual(before);
    await picture(page, "3-path", width);

    await button("Yes, start").click();
    await expect(button("Open Today")).toBeVisible();
    await expect.poll(count, { timeout: 45_000 }).toEqual({ goals: before.goals + 1, habits: before.habits + 1, tasks: before.tasks + 1, paths: before.paths + 1 });
    await picture(page, "4-saved", width);
    await button("Open Today").click();
    await expect(page.getByText("Mix 50 g flour and 50 g water").first()).toBeVisible();
    await picture(page, "5-today", width);

    await flow("hobby");
    await button("Undo, take it all back").click();
    await expect(page.getByText("All of it is taken back.")).toBeVisible();
    expect(await count()).toEqual(before);
    expect(await rows`select id from part_roadmap where user_id=${other.id}`).toHaveLength(0);
  },
}, {
  name: "A syllabus, a later day and the one question of the week",
  async run({ page, width, flow, rows, user }) {
    const button = (name: string) => page.locator(".hobby").getByRole("button", { name, exact: true }).first();
    await flow("hobby");
    await page.getByLabel("What do you want to get into?").fill("Karate grading list\n9th kyu: stances and straight punch\n8th kyu: rising block\n7th kyu: front kick\n6th kyu: first kata");
    await button("Next").click();
    await button("Make my path").click();
    await expect(page.locator(".hobby")).toContainText("From your list:");
    await expect(page.locator(".hobby-safe").first()).toContainText("only in class");
    await picture(page, "6-syllabus", width);
    await button("Yes, start").click();
    await expect(button("Open Today")).toBeVisible();
    // Weeks later: no streak, no "behind".
    await rows`update part_roadmap set content = jsonb_set(jsonb_set(content, '{hobby,began}', '"2026-12-01"'), '{hobby,week,start}', '"2026-12-01"') where user_id=${user.id} and content ? 'hobby'`;
    await flow("today");
    const card = page.locator(".hobby-today");
    await expect(card).toContainText("How was this week?");
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(folder, `7-question-${width}.png`) });
    await card.getByRole("button", { name: "Too much", exact: true }).click();
    await expect(card).toContainText("Feed the jar in the morning");
    await card.getByRole("button", { name: "Done", exact: true }).click();
    await expect(card).toContainText("Read one loaf recipe");
    await card.getByRole("button", { name: "Open the path" }).click();
    await expect(page.locator(".hobby")).toContainText("Pick up here");
    await button("I can do this, move on").click();
    await expect.poll(async () => (await rows`select progress_percent as p from goals where user_id=${user.id} and deleted_at is null order by created_at desc limit 1`)[0].p).toBeGreaterThan(0);
    await picture(page, "8-later", width);
    await button("Remove this path").click();
    await button("Yes, remove the path, its goal and its habit").click();
    await expect(page.getByText("All of it is taken back.")).toBeVisible();
  },
}];
