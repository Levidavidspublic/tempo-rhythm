import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

// NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE=1 TEMPO_WALK_AREAS=part-agentgive bun scripts/tempo-walk.ts
export const steps: AreaStep[] = [{
  name: "give the dentist away, and make the answer a task",
  async run({ page, rows, user, flow, button, width }) {
    // Agent parts belong to people with a paid account.
    await rows`update account_gate set user_type='paid' where user_id=${user.id}`;
    const title = "Book the dentist " + width, now = Date.now();
    await rows`insert into tasks(id,user_id,title,description,status,priority,created_at,updated_at)
      values(${crypto.randomUUID()},${user.id},${title},'Left tooth','todo','medium',${now},${now})`;
    const saved = async () => (await rows`select description from tasks where user_id=${user.id} and title=${title}`)[0].description as string;
    await flow("tasks");
    await button(title).click();
    const sheet = page.getByRole("dialog", { name: "Task details" });
    await sheet.getByLabel("Who does this?").selectOption("Pip");
    await expect(sheet.getByText("I can’t book or call.", { exact: false }).last()).toBeVisible();
    await expect.poll(saved).toContain("Left tooth\n\nYou · " + title + "\nPip · I can’t book");
    await page.screenshot({ path: `${process.env.TEMPO_WALK_PICTURES ?? "playwright-report"}/give-${width}.png` });
    // The person's own words and the answer both stay when the sheet is saved after it.
    await sheet.getByRole("button", { name: "Save", exact: true }).click();
    await expect(sheet).toHaveCount(0);
    expect(await saved()).toContain("Pip · I can’t book");
    expect(await saved()).toContain("Left tooth");
    await button(title).click();
    await sheet.getByRole("button", { name: "Make it a task" }).click();
    await sheet.getByRole("button", { name: "Open task" }).click();
    await expect(page.getByRole("link", { name: "Back to message" })).toBeVisible();
    const made = await rows`select checklist from tasks where user_id=${user.id} and title like 'Review: I can%'`;
    expect(JSON.stringify(made[0].checklist)).toContain("5 min");
  },
}];
