import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

async function inspect(page: AreaWalk["page"], scene: string) {
  const size = page.viewportSize()!;
  for (const width of size.width === 1280 ? [768, 1440, 1280] : [size.width]) {
    await page.setViewportSize({ width, height: size.height });
    await page.screenshot({ path: `playwright-report/day-${width}-${scene}.jpg` });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
}

const raw = ["buy masking tape today", "measure the wall", "blue thing???", "לקנות נייר",
  "clean brushes", "pack clay", "find mug", "plan picnic", "wash tray", "open kiln"].join("\n");

export const daily: AreaStep[] = [{
  name: "save ten thoughts before deciding",
  async run({ flow, page, rows, user, button }) {
    await flow("tasks");
    const count = async () => (await rows`select count(*) from tasks where user_id=${user.id}`)[0].count;
    const before = await count();
    await button("Empty my head").click();
    await page.getByLabel("Type or dictate your thoughts").fill(raw);
    await button("Save and read back").click();
    await expect(page.getByRole("dialog").locator("li")).toHaveText(raw.split("\n"));
    await expect(page.getByRole("dialog").locator("mark").first()).toBeVisible();
    await expect(page.getByText("What would you like to change?")).toBeVisible();
    await inspect(page, "dump");
    assert.equal(await count(), before);
    assert.equal((await rows`select id from notes where user_id=${user.id} and body=${raw}`).length, 1);
  },
}];

daily.push({
  name: "save a short plan with the remainder visible",
  async run({ flow, rows, user, page, button }) {
    await rows`insert into tasks(user_id,title,status,priority,time_estimate,description,created_at,updated_at)
      select ${user.id}, 'Studio '||n,'todo','high',1,'Bring paper',n,n from generate_series(1,6) n`;
    await flow("today");
    await button("Choose today’s tasks").click();
    await expect(page.getByRole("dialog").getByText(/First ·/)).toBeVisible();
    await page.getByText(/^Parked \(/).click();
    await expect(page.getByRole("dialog").getByText("Studio 6")).toBeVisible();
    await inspect(page, "plan");
    await button("Save priorities").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const [plan] = await rows`select cardinality(top_task_ids) as n from day_plans where user_id=${user.id} order by updated_at desc limit 1`;
    assert(plan.n > 0 && plan.n <= 3);
  },
});
