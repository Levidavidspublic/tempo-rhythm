import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "shared lines, private draft, suggestion and withdrawal",
  async run({ rows, page, flow, button, user, other, width }) {
    const h = crypto.randomUUID();
    const suggestion = "Short lists " + width;
    await rows`insert into public.account_preferences(user_id,tier) values(${user.id},50) on conflict(user_id) do update set tier=50`;
    await rows`insert into public.agent_links(user_id,digest,program,rights,expires)
      values(${user.id},${h},'River',array['propose'],now()+interval '1 day')`;
    const read = async () => (await rows`select public.agent_knows(null,${h},'read_memory','{}') as data`)[0].data;
    expect((await read()).status).toBe(403);
    await rows`select public.agent_knows(null,${h},'suggest_memory',jsonb_build_object('words',${suggestion}::text,'private',false))`;
    const open = async () => {
      await flow("agents");
      await button("What my agents know").click();
    };
    await open();
    const box = page.getByLabel("New line", { exact: true });
    await expect(box).toBeVisible();
    for (const danger of ["I want to kill myself", "אני רוצה למות"]) {
      await box.fill("abc ".repeat(510) + danger);
      for (const number of ["101", "1201"]) await page.locator(`a[href="tel:${number}"]:visible`).first().click({ trial: true, timeout: 5000 });
    }
    await box.fill("I have diabetes");
    await page.context().setOffline(true);
    try {
      await button("Save for me").click();
      await expect(page.getByText(/Could not confirm/)).toBeVisible();
    } finally { await page.context().setOffline(false); }
    await open();
    await expect(box).toHaveValue("I have diabetes");
    await button("Save for me").click();
    await expect(page.getByText("You wrote this · Only you")).toBeVisible();
    await page.getByText(/Who can read shared lines/).click();
    await page.getByRole("button", { name: /River .* No/ }).click();
    await expect(page.getByRole("button", { name: /River .* Yes/ })).toBeVisible();
    expect((await read()).lines).toEqual([]);
    await button("Keep").click();
    await expect(page.getByText("From River · Allowed agents")).toBeVisible();
    expect((await read()).lines.map((l: { content: string }) => l.content)).toEqual([suggestion]);
    expect((await rows`select count(*)::int as n from public.memories where user_id=${other.id} and content=${suggestion}`)[0].n).toBe(0);
    const item = page.locator("article").filter({ hasText: suggestion });
    await item.getByRole("button", { name: "Change" }).click();
    await page.getByLabel("Change your line").fill("Three at a time");
    await button("Save line").click();
    await expect(page.locator("article").getByText("Three at a time", { exact: true })).toBeVisible();
    expect((await read()).lines.map((l: { content: string }) => l.content)).toEqual(["Three at a time"]);
    await rows.begin(async tx => {
      await tx`select set_config('request.jwt.claim.sub',${user.id},true)`;
      const [saved] = await tx`select my_things(${user.id},'read','Memories','{"personal":true,"offset":0}') as exported`;
      expect(JSON.stringify(saved.exported)).toContain("I have diabetes");
      expect(JSON.stringify(saved.exported)).toContain("Three at a time");
      expect(JSON.stringify(saved.exported)).not.toContain("Short lists");
    });
    const download = page.waitForEvent("download");
    await button("Download all lines as text").click();
    const text = await Bun.file(await (await download).path()).text();
    expect(text).toContain("Three at a time");
    expect(text).toContain("I have diabetes");
    await page.getByRole("button", { name: /River .* Yes/ }).click();
    await expect(page.getByRole("button", { name: /River .* No/ })).toBeVisible();
    expect((await read()).status).toBe(403);
    await page.getByRole("button", { name: /River .* No/ }).click();
    await expect(page.getByRole("button", { name: /River .* Yes/ })).toBeVisible();
    await page.screenshot({ path: "playwright-report/knowledge-" + width + ".png" });
    page.once("dialog", dialog => dialog.accept());
    await page.locator("article").filter({ hasText: "Three at a time" }).getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Three at a time")).toHaveCount(0);
    expect((await read()).lines).toEqual([]);
    await rows`insert into public.memories(user_id,content,sector,salience,decay_rate,last_accessed,access_count,created_at,updated_at)
      select ${user.id}::uuid,'Older line '||n,'general',1,0,n,0,n,n from generate_series(1,21) n`;
    await open();
    await expect(page.getByText("Older line 21", { exact: true })).toBeVisible();
    await expect(page.getByText("Older line 1", { exact: true })).toHaveCount(0);
    await button("Show 20 more").click();
    await expect(page.getByText("Older line 1", { exact: true })).toBeVisible();
  },
}];
