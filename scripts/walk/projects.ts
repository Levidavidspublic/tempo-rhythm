// Browser steps of the projects area. scripts/tempo-walk.ts runs them at 1280 and 390.
// Run only this area: TEMPO_WALK_AREAS=projects bun scripts/tempo-walk.ts
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const pictures = "/home/user/w/reports/projects";

async function shot(walk: AreaWalk, name: string, width: number) {
  const { page, rows, user } = walk;
  mkdirSync(pictures, { recursive: true });
  const [saved] = await rows`select theme from user_preferences where user_id=${user.id} and deleted_at is null`;
  if (!saved) await rows`insert into user_preferences(user_id) values(${user.id})`;
  for (const theme of ["light", "dark"] as const) {
    await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
    await page.reload();
    await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
    await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
    await expect(page.getByText("Loading…", { exact: true })).toHaveCount(0);
    await page.screenshot({
      path: join(pictures, `fix1-${width}-${theme}-${name}.jpg`),
      quality: 82,
    });
  }
  await rows`update user_preferences set theme=${saved?.theme ?? "light"} where user_id=${user.id}`;
  await page.reload();
  await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
  await expect(page.getByText("Loading…", { exact: true })).toHaveCount(0);
}

async function openProject(walk: AreaWalk, title: string) {
  await walk.flow("projects");
  await walk.page.getByRole("button", { name: title }).first().click();
  await walk.page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
  await expect(walk.page.getByRole("heading", { name: title })).toBeVisible();
}

export const steps: AreaStep[] = [
  {
    name: "open a project and see the next step",
    async run(walk) {
      const { rows, user, page, width } = walk;
      const now = Date.now();
      const project = crypto.randomUUID();
      await rows`insert into notes(id,user_id,title,body,page_type,created_at,updated_at)
        values(${project},${user.id},${"Kitchen " + width},'Paint.','project',${now},${now})`;
      await rows`insert into tasks(user_id,title,status,priority,project_id,project_name,created_at,updated_at)
        values
          (${user.id},${"Measure the wall " + width},'todo','medium',${project},${"Kitchen " + width},${now},${now}),
          (${user.id},${"Buy tape " + width},'todo','medium',${project},${"Kitchen " + width},${now + 1},${now + 1}),
          (${user.id},${"Cover the floor " + width},'todo','medium',${project},${"Kitchen " + width},${now + 2},${now + 2})`;
      await walk.flow("projects");
      await expect(page.getByRole("button", { name: "+ New", exact: true })).toBeVisible();
      await expect(page.getByText("Kitchen " + width)).toBeVisible();
      await shot(walk, "projects", width);
      await openProject(walk, "Kitchen " + width);
      await expect(page.getByText("Next small step")).toBeVisible();
      await expect(page.getByRole("button", { name: "Measure the wall " + width, exact: true })).toBeVisible();
      await shot(walk, "next", width);
    },
  },
  {
    name: "start the next step",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("button", { name: "Start", exact: true }).click();
      await expect(page.getByRole("button", { name: /Pause|Start focus|Open current timer|Start this step/ })).toBeVisible({
        timeout: 15000,
      });
      const [saved] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Measure the wall " + width}`;
      assert.equal(saved.status, "in_progress");
    },
  },
  {
    name: "a cancelled drag does not move on a later tap",
    needs: ["start the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const card = page.locator(".projects-card").filter({ hasText: "Buy tape " + width });
      const doing = page.getByRole("heading", { name: "Doing now" });
      const title = page.getByRole("heading", { name: "Kitchen " + width });
      await card.scrollIntoViewIfNeeded();
      const from = await card.boundingBox();
      const away = await title.boundingBox();
      assert.ok(from && away);
      await page.mouse.move(from.x + 8, from.y + 8);
      await page.mouse.down();
      await page.mouse.move(away.x + 8, away.y + 8, { steps: 10 });
      await page.mouse.up();
      await doing.click();
      const [row] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Buy tape " + width}`;
      assert.equal(row.status, "todo");
    },
  },
  {
    name: "board drag and keyboard",
    needs: ["start the next step", "a cancelled drag does not move on a later tap"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      await expect(page.getByRole("heading", { name: "To do" })).toBeVisible();
      await shot(walk, "board", width);
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const tape = page.locator(".projects-card").filter({ hasText: "Buy tape " + width });
      const doing = page.locator("section[aria-label='Doing now']");
      await tape.scrollIntoViewIfNeeded();
      await doing.scrollIntoViewIfNeeded();
      await tape.locator("bdi").dragTo(doing);
      await expect(doing.getByText("Buy tape " + width)).toBeVisible();
      const floor = page.locator(".projects-card").filter({ hasText: "Cover the floor " + width });
      await floor.press("ArrowRight");
      await expect(doing.getByText("Cover the floor " + width)).toBeVisible();
      const [dragged] = await rows`select status, waiting_for from tasks where user_id = ${user.id} and title = ${"Buy tape " + width}`;
      const [keyed] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Cover the floor " + width}`;
      assert.equal(dragged.status, "in_progress");
      assert.equal(keyed.status, "in_progress");
    },
  },
  {
    name: "reload shows Doing now on Today and Tasks",
    needs: ["board drag and keyboard"],
    async run(walk) {
      const { page, width } = walk;
      await page.reload();
      await walk.flow("today");
      await expect(
        page
          .getByRole("button", { name: "Buy tape " + width, exact: true })
          .or(page.getByRole("button", { name: "Cover the floor " + width, exact: true }))
          .or(page.getByRole("button", { name: "Measure the wall " + width, exact: true }))
          .first()
      ).toBeVisible();
      const { rows, user } = walk;
      const [tape] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Buy tape " + width}`;
      const [floor] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Cover the floor " + width}`;
      assert.equal(tape.status, "in_progress");
      assert.equal(floor.status, "in_progress");
      await walk.flow("tasks");
      await expect(page.getByRole("button", { name: "Buy tape " + width, exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Buy tape " + width, exact: true }).click();
      await expect(page.getByText(/In progress|Doing now/).first()).toBeVisible();
      const [again] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Buy tape " + width}`;
      assert.equal(again.status, "in_progress");
    },
  },
  {
    name: "four views",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, width } = walk;
      await openProject(walk, "Kitchen " + width);
      for (const name of ["Next step", "List", "Board", "Dates"] as const) {
        await page.getByRole("tab", { name }).click();
        await expect(page.getByText("Next small step")).toBeVisible();
        await expect(page.getByRole("tab", { name, selected: true })).toBeVisible();
        if (name === "List") await expect(page.getByRole("button", { name: "Buy tape " + width, exact: true })).toBeVisible();
        if (name === "Dates") {
          await expect(page.getByText("Must be done by").first()).toBeVisible();
          await expect(page.getByRole("button", { name: /Must be done by/ }).first()).toBeVisible();
        }
        await shot(walk, name.toLowerCase().replace(" ", "-"), width);
      }
    },
  },
  {
    name: "rest and wake",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("button", { name: "Put to rest", exact: true }).click();
      await expect(page.getByText("This project is resting")).toBeVisible();
      const [held] = await rows`select resting_at, title from notes where user_id = ${user.id} and title = ${"Kitchen " + width}`;
      assert.ok(held.resting_at);
      await walk.flow("projects");
      await expect(page.getByRole("heading", { name: "Resting" })).toBeVisible();
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("button", { name: "Wake", exact: true }).click();
      await expect(page.getByRole("button", { name: "Put to rest", exact: true })).toBeVisible();
      const [awake] = await rows`select resting_at, title from notes where user_id = ${user.id} and title = ${"Kitchen " + width}`;
      assert.equal(awake.resting_at, null);
      assert.equal(awake.title, "Kitchen " + width);
    },
  },
  {
    name: "two tabs",
    needs: ["board drag and keyboard"],
    async run(walk) {
      const { page, width, beta } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const other = await page.context().newPage();
      await other.goto(beta + "/projects");
      await other.getByRole("button", { name: "Kitchen " + width }).first().click();
      await other.getByRole("tab", { name: "Board" }).click();
      await other.locator(".tf .content > fieldset[aria-busy='false']").waitFor();
      await other.locator(".projects-card").filter({ hasText: "Buy tape " + width }).getByRole("button", { name: "Move" }).click();
      await other.getByRole("menuitem", { name: "Done", exact: true }).click();
      await expect(other.locator("section[aria-label='Done']").getByText("Buy tape " + width)).toBeVisible();
      await page.locator(".tf .content > fieldset[aria-busy='false']").waitFor();
      await page.locator(".projects-card").filter({ hasText: "Buy tape " + width }).getByRole("button", { name: "Move" }).click();
      await page.getByRole("menuitem", { name: "To do", exact: true }).click();
      await expect(page.getByText(/another tab|back where it was/i).first()).toBeVisible();
      await other.close();
    },
  },
  {
    name: "account b reads nothing",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { rows, other, user, width } = walk;
      const seen = await rows`select title from notes where user_id = ${user.id} and title = ${"Kitchen " + width}`;
      assert.equal(seen.length, 1);
      const [before] = await rows`select onboarded_at from profiles where user_id = ${other.id}`;
      await rows.begin(async (tx) => {
        const stamp = Date.now();
        await tx`insert into profiles(user_id, name, onboarded_at, created_at, updated_at) values (${other.id}, 'Walk', ${stamp}, ${stamp}, ${stamp})
          on conflict (user_id) do update set name = coalesce(profiles.name, 'Walk'), onboarded_at = coalesce(profiles.onboarded_at, ${stamp})`;
        const [ready] = await tx`select onboarded_at from profiles where user_id = ${other.id}`;
        assert.ok(ready?.onboarded_at);
        await tx`set local role authenticated`;
        await tx`select set_config('request.jwt.claim.sub', ${other.id}, true), set_config('request.jwt.claim.role', 'authenticated', true)`;
        const hidden = await tx`select title from notes where title = ${"Kitchen " + width}`;
        assert.equal(hidden.length, 0);
        const tasks = await tx`select title from tasks where title in (${"Measure the wall " + width}, ${"Buy tape " + width}, ${"Cover the floor " + width})`;
        assert.equal(tasks.length, 0);
      });
      if (!before) await rows`delete from profiles where user_id = ${other.id}`;
      else if (before.onboarded_at == null)
        await rows`update profiles set onboarded_at = null where user_id = ${other.id}`;
    },
  },
  {
    name: "quick add writes one task with its day",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "List" }).click();
      await page.locator("input[name=task]").fill("Retry " + width);
      await page.getByRole("button", { name: "Add task", exact: true }).click();
      await expect(page.getByRole("button", { name: "Retry " + width, exact: true })).toBeVisible();
      const saved = await rows`select id, do_on::text as do_on, due_at from tasks where user_id = ${user.id} and title = ${"Retry " + width} and deleted_at is null`;
      assert.equal(saved.length, 1);
      assert.ok(saved[0].do_on);
      assert.equal(saved[0].due_at, null);
    },
  },
  {
    name: "keys in a waiting field do not move the card",
    needs: ["board drag and keyboard"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const card = page.locator(".projects-card").filter({ hasText: "Cover the floor " + width });
      await card.getByRole("button", { name: "Move" }).click();
      await page.getByRole("menuitem", { name: "Waiting for", exact: true }).click();
      const field = page.locator(".projects-card").filter({ hasText: "Cover the floor " + width }).locator("input").first();
      await field.fill("Alice");
      await field.press("Tab");
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      await field.click();
      await field.press("ArrowRight");
      const [row] = await rows`select status, waiting_for, completed_at from tasks where user_id = ${user.id} and title = ${"Cover the floor " + width}`;
      assert.equal(row.status, "in_progress");
      assert.equal(row.waiting_for, "Alice");
      assert.equal(row.completed_at, null);
    },
  },
  {
    name: "a tick in the same tab still lets the next move save",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "List" }).click();
      await page.getByRole("checkbox", { name: "Measure the wall " + width }).click();
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      await page.getByRole("tab", { name: "Board" }).click();
      await page.locator(".projects-card").filter({ hasText: "Measure the wall " + width }).getByRole("button", { name: "Move" }).click();
      await page.getByRole("menuitem", { name: "To do", exact: true }).click();
      await expect(page.getByText(/another tab/i)).toHaveCount(0);
      const [row] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Measure the wall " + width}`;
      assert.equal(row.status, "todo");
    },
  },
];
