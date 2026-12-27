import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "pause, reload, accept and restore the week",
  async run({ user, other, rows, page, flow, button, api }) {
    const title = "Draw the garden path";
    const [task] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
      values(${user.id},${title},'todo','high',1,1) returning id`;
    await flow("calendar");
    const dialog = page.getByRole("dialog");
    const click = (name: string) => dialog.getByRole("button", { name, exact: true }).click();
    await button("Plan my week").click();
    await click("Normal");
    await expect(dialog.getByText("What is left over?")).toBeVisible();
    const open = await api("week", "week.open");
    expect(open.status).toBe(200);
    for (const item of open.data.tasks) await click(item.id === task.id ? "This week" : "Later");
    await click("Add a fixed time");
    const field = dialog.getByLabel("What’s missing?");
    await field.fill("Garden visit");
    await click("Close");
    page.once("dialog", d => d.accept());
    await page.reload();
    await button("Plan my week").click();
    await expect(field).toHaveValue("Garden visit");
    await click("Cancel");
    await click("See priorities");
    await click("See the week");
    await expect(dialog.getByText(title, { exact: true })).toBeVisible();
    expect((await api("week", "week.open")).data.saved).toBeNull();
    await click("Accept");
    await expect(dialog.getByText("Your accepted week")).toBeVisible();
    const saved = (await api("week", "week.open")).data.saved;
    expect(saved.plan.blocks.map((b: { id: string }) => b.id)).toEqual([task.id]);
    const [foreign] = await rows`select public.flow_week(${other.id},'open','{}') result`;
    expect(foreign.result.saved?.id).not.toBe(saved.id);
    expect(foreign.result.busy.some((b: { title: string }) => b.title === title)).toBe(false);
    await page.reload();
    await button("Plan my week").click();
    await click("Undo");
    await expect(dialog).toHaveCount(0);
    expect((await api("week", "week.open")).data.saved).toBeNull();
    const [after] = await rows`select do_on from tasks where user_id=${user.id} and id=${task.id}`;
    expect(after.do_on).toBeNull();
  },
}];
