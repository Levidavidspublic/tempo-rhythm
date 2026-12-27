import { expect, type Dialog } from "@playwright/test";
import { assertSurface, assertTodayTap } from "./surface";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "pause, reload, accept and restore the week",
  async run({ width, user, other, rows, page, beta, flow, button, api }) {
    // Leave the previous area before clearing this tab so its unload handler
    // cannot write drafts back. Keep the signed-in cookies and all saved data.
    const empty = beta + "/week-walk-empty";
    await page.route(empty, route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }), { times: 1 });
    const leavePrevious = (d: Dialog) => d.type() === "beforeunload" ? d.accept() : d.dismiss();
    page.once("dialog", leavePrevious);
    try {
      await page.goto(empty);
    } finally {
      page.off("dialog", leavePrevious);
    }
    expect(await page.evaluate(() => {
      sessionStorage.clear();
      return sessionStorage.length;
    })).toBe(0);
    const title = "Draw the garden path";
    const [task] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
      values(${user.id},${title},'todo','high',1,1) returning id`;
    await flow("calendar");
    const dialog = page.getByRole("dialog");
    const readPlan = async () => {
      const [snapshot] = await rows`select
        (select to_jsonb(w) from week_acceptances w where user_id=${user.id}) as week,
        (select jsonb_agg(b order by id) from time_blocks b where user_id=${user.id}) as blocks`;
      return snapshot;
    };
    const click = (name: string) => dialog.getByRole("button", { name, exact: true }).click();
    await button("Plan my week").click();
    async function clearOfDock(name: string) {
      if (width !== 390) return;
      const action = dialog.getByRole("button", { name, exact: true });
      await action.evaluate(el => el.scrollIntoView({ block: "end" }));
      const dock = await page.locator(".dock").boundingBox();
      const bounds = await action.boundingBox();
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(dock!.y);
      expect(bounds!.y).toBeGreaterThanOrEqual(0);
      console.log("Week", name, "bottom", bounds!.y + bounds!.height, "dock", dock!.y);
      await page.mouse.click(36, dock!.y + 22);
      await expect(action).toBeVisible();
    }
    await clearOfDock("Normal");
    await assertSurface(page, dialog);
    await assertTodayTap(page, readPlan);
    await click("Normal");
    await expect(dialog.getByText("What is left over?")).toBeVisible();
    await assertSurface(page, dialog);
    const open = await api("today", "week.open");
    expect(open.status).toBe(200);
    for (const item of open.data.tasks) await click(item.id === task.id ? "This week" : "Later");
    await click("Add a fixed time");
    const field = dialog.getByLabel("What’s missing?");
    await field.fill("Garden visit");
    await assertSurface(page, dialog);
    await click("Close");
    const warning = page.waitForEvent("dialog").then(async d => {
      await d.accept();
      expect(d.type()).toBe("beforeunload");
    });
    await Promise.all([warning, page.reload()]);
    await button("Plan my week").click();
    await expect(field).toHaveValue("Garden visit");
    await assertSurface(page, dialog);
    await click("Cancel");
    await click("See priorities");
    await assertSurface(page, dialog);
    await click("See the week");
    await expect(dialog.getByText(title, { exact: true })).toBeVisible();
    expect((await api("today", "week.open")).data.saved).toBeNull();
    await clearOfDock("Accept");
    await assertSurface(page, dialog);
    await assertTodayTap(page, readPlan);
    expect((await api("today", "week.open")).data.saved).toBeNull();
    await click("Accept");
    await expect(dialog.getByText("Your accepted week")).toBeVisible();
    await assertSurface(page, dialog);
    const saved = (await api("today", "week.open")).data.saved;
    expect(saved.plan.blocks.map((b: { id: string }) => b.id)).toEqual([task.id]);
    const [foreign] = await rows`select public.flow_week(${other.id},'open','{}') result`;
    expect(foreign.result.saved?.id).not.toBe(saved.id);
    expect(foreign.result.busy.some((b: { title: string }) => b.title === title)).toBe(false);
    await page.reload();
    await button("Plan my week").click();
    await expect(dialog.getByText("Your accepted week")).toBeVisible();
    await assertSurface(page, dialog);
    await click("Undo");
    await expect(dialog).toHaveCount(0);
    expect((await api("today", "week.open")).data.saved).toBeNull();
    const [after] = await rows`select do_on from tasks where user_id=${user.id} and id=${task.id}`;
    expect(after.do_on).toBeNull();
  },
}];
