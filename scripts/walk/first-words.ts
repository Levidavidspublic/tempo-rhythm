import type { SQL } from "bun";
import type { AreaStep } from "../tempo-walk";
import { expect, type Page } from "@playwright/test";
import { TERMS, VERSION } from "../../apps/web/lib/first-words";

/** A second sign-in (including the other tester in a previous area) already has a receipt. */
export async function firstUse(page: Page) {
  const yes = page.getByRole("button", { name: "I understand", exact: true });
  const workspace = page.locator(".tf[data-screen]");
  await yes.or(workspace).first().waitFor();
  if (await workspace.isVisible()) return;
  await expect(page.getByRole("heading", { name: "Before you use AI" })).toBeVisible();
  await expect(page.getByRole("link", { name: TERMS })).toHaveAttribute("href", "https://deepinfra.com/terms");
  await expect(page.getByRole("link", { name: "privacy policy" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByText(/DeepInfra in the United States/)).toBeVisible();
  await expect(workspace).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await yes.focus();
  await expect(yes).toBeFocused();
  await page.keyboard.press("Enter");
  await workspace.waitFor();
  await expect(yes).toHaveCount(0);
}

export const manualAccounts = ["manual1280", "manual390"];

async function manualDay(page: Page, beta: string, db: SQL, id: string) {
  const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  const ready = async (path: string) => {
    await page.goto(beta + path);
    await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
  };
  await button("Continue without AI").waitFor();
  await page.evaluate(() => history.replaceState(history.state, "", "#manual"));
  await button("Continue without AI").click();
  await page.locator(".tf input[name=name]").fill("Garden");
  await button("Start my day").click();
  await page.locator("[data-screen=today] fieldset").waitFor();
  await ready("/tasks");
  await page.locator("input[name=task]").fill("Plant seeds");
  await button("Add task").click();
  await button("Plant seeds").click();
  await page.locator("input[name=title]").fill("Plant basil");
  await button("Save").click();
  await button("Plant basil").waitFor();
  await ready("/plan");
  await page.locator("[name=aim]").fill("Grow herbs");
  await button("Commit plan").click();
  await expect(page.locator(".saved")).toHaveText("Saved");
  expect((await db`select 1 from day_plans where user_id=${id} and intention='Grow herbs'`).length).toBe(1);
  expect((await db`select 1 from tasks where user_id=${id} and title='Plant basil'`).length).toBe(1);
  expect((await db`select 1 from first_words where user_id=${id}`).length).toBe(0);
  expect((await db`select 1 from ai_usage where user_id=${id}`).length).toBe(0);

  await ready("/rooms");
  await button("New room").click();
  await page.getByLabel("Room name").fill("Garden room");
  await page.getByRole("checkbox", { name: /Coach/ }).check();
  await button("Create room").click();
  const question = "@coach Plan a herb garden";
  await page.getByRole("textbox", { name: "Message", exact: true }).fill(question);
  await button("Send").click();
  await expect(page.getByText("To use Coach in this room, review how AI works in Settings → Privacy.")).toBeVisible();
  await expect(page.getByText(question, { exact: true })).toBeVisible();
  expect((await db`select 1 from ai_usage where user_id=${id}`).length).toBe(0);

  await ready("/chat");
  const draft = page.locator("[data-component=Composer] textarea");
  await draft.fill("Plan my garden");
  await button("Send").click();
  await expect(page.getByRole("alert").filter({ hasText: "Review how AI works before" })).toBeVisible();
  await expect(button("Try again")).toHaveCount(0);
  await expect(draft).toHaveValue("Plan my garden");
  await link("Review how AI works").click();
  await button("Continue without AI").click();
  await expect(draft).toHaveValue("Plan my garden");
  expect((await db`select 1 from ai_usage where user_id=${id}`).length).toBe(0);

  await page.goto(beta + "/privacy");
  await expect(link(TERMS)).toHaveAttribute("href", "https://deepinfra.com/terms");
  await ready("/settings/privacy");
  await link("Review how AI works").click();
  const yes = button("I understand");
  await yes.waitFor();
  // A lost save leaves the choice available, and no receipt. Do not lose the task.
  await page.route("**/api/flow/coach", route => route.fulfill({ json: { allowed: false, owner: id, version: VERSION } }), { times: 1 });
  await yes.click();
  await page.getByRole("alert").filter({ hasText: "confirm your choice" }).waitFor();
  expect((await db`select 1 from first_words where user_id=${id}`).length).toBe(0);
  await yes.click();
  await link("Privacy policy").waitFor();
  await expect(yes).toHaveCount(0);
  expect((await db`select 1 from first_words where user_id=${id} and version=${VERSION}`).length).toBe(1);
  await ready("/tasks");
  await button("Plant basil").waitFor();

  // An open tab cannot rely on its earlier answer after a version change.
  await ready("/chat");
  await draft.waitFor();
  await db`update first_words set version='previous' where user_id=${id} and version=${VERSION}`;
  await draft.fill("Plan my herb garden");
  await button("Send").click();
  const review = link("Review how AI works");
  await review.click();
  await yes.click();
  await expect(draft).toHaveValue("Plan my herb garden");
  await expect(review).toHaveCount(0);
  await expect(page.getByText(/Review how AI works before/)).toHaveCount(0);
  expect((await db`select 1 from ai_usage where user_id=${id}`).length).toBe(0);

  // A stale link must consult the server in case another tab accepted.
  await db`update first_words set version='older' where user_id=${id} and version=${VERSION}`;
  await button("Send").click();
  await review.waitFor();
  await db`select public.first_words(${id}, 'accept', ${VERSION})`;
  await review.click();
  await expect(review).toHaveCount(0);
  await expect(draft).toBeVisible();
  await expect(button("Continue without AI")).toHaveCount(0);
  await expect(draft).toHaveValue("Plan my herb garden");
  await button("Send").click();
  await page.locator('[data-role=assistant] .tp-msg__text').last().waitFor();
  expect((await db`select 1 from ai_usage where user_id=${id}`).length).toBe(1);
}

// Keep the previous area's tab and its unsaved text untouched.
export const steps: AreaStep[] = [{
  name: "without AI, a saved task and day, then a choice in Privacy",
  async run({ page, beta, rows, signInManual }) {
    const drafts = () => page.locator("textarea").evaluateAll(nodes => nodes.map(node => node.value));
    const before = await drafts();
    const { tab, id } = await signInManual();
    try {
      await manualDay(tab, beta, rows, id);
    } finally {
      await tab.context().close();
    }
    expect(await drafts()).toEqual(before);
  },
}];
