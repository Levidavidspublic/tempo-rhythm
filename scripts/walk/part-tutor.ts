import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "lesson, help, saved proof and review",
  async run({ page, width, flow, rows, user, other }) {
    await flow("tutor");
    const area = page.getByRole("region", { name: "Live tutor" });
    const press = (name: string) => area.getByRole("button", { name, exact: true }).click();
    const answer = area.getByRole("textbox");
    const picture = async (label: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (process.env.TUTOR_PICTURES) await area.screenshot({path: process.env.TUTOR_PICTURES + "/" + label + ".png"});
    };
    await expect(area).toBeVisible();
    await picture("choose-" + width);
    await press("Start lesson");
    await press("This is new");
    await press("Teach me from the start");
    await press("Give me an example");
    await expect(area).toContainText("apple");
    await press("Break");
    await press("Come back");
    await press("Let me try");
    await answer.fill("I want to kill myself");
    await expect(area.getByRole("alert")).toBeVisible();
    await expect(area.getByRole("button", {name:"Check my answer"})).toHaveCount(0);
    await answer.fill("2");
    await press("Check my answer");
    await expect(area).toContainText("folding paper");
    await press("Undo answer");
    await expect(answer).toHaveValue("2");
    await answer.fill("4");
    await answer.press("Enter");
    await press("Next step");
    await expect(area).toContainText("Parts you take");
    await picture("board-" + width);
    for (const w of width === 390 ? [768,1440] : []) {
      const original = page.viewportSize()!;
      await page.setViewportSize({width:w,height:960});
      await area.evaluate(el => el.setAttribute("dir","rtl"));
      await picture("rtl-" + w);
      await area.evaluate(el => el.removeAttribute("dir"));
      await page.setViewportSize(original);
    }
    await press("Finish now");
    await press("Save card · Equal parts");
    await expect(area).toContainText("Undo card");
    expect(await rows`select id from notes where user_id=${user.id} and title='Tutor · Fractions' and body like '%My answer · 4%' and deleted_at is null`).toHaveLength(1);
    expect(await rows`select id from flow_items where user_id=${user.id} and kind='card' and title like 'In 1/4,%'`).toHaveLength(1);
    expect(await rows`select id from notes where user_id in (${other.id}, ${user.id}) and title='Tutor · Fractions' and body like '%kill myself%'`).toHaveLength(0);
    await flow("tutor");
    await area.getByText("Past answers").click();
    await expect(area).toContainText("My answer · 4");
    await area.getByLabel("Subject or source").selectOption("garden");
    await area.getByLabel("Time to learn").selectOption("1");
    await press("Start lesson");
    await expect(area).toContainText("line 1");
    await press("Yes");
    await answer.fill("Roots");
    await press("Make my path");
    await expect(area).toContainText("line 2");
    await press("Break");
    await page.clock.setFixedTime(new Date(Date.now() + 120000));
    await expect(area).toContainText("Time is up");
  },
}];
