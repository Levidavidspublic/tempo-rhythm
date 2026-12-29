// Run from the repo root with NEXT_PUBLIC_TEMPO_CREW=1 TEMPO_WALK_AREAS=updates.
import { expect } from "@playwright/test";
import { steps } from "../scripts/walk/updates";
import { readInbox } from "./unit/morning-reader";

steps.push({
  name: "morning sources and a stopped reader",
  async run({page, flow, rows, user, width, tick, beta}) {
    await flow("agents");
    const room = page.locator(".crew").filter({hasText:"Work together"});
    await room.getByText("Start catch-up").waitFor();
    const response = await page.request.post(beta + "/api/connect/agents", {
      headers: {"x-tempo-session":"1","accept-encoding":"identity"},
      data:{op:"crew",command:{op:"register",kind:"outside",name:"Orchid"}},
    });
    expect(response.ok()).toBe(true);
    const {token} = await response.json();
    const now = Date.now();
    await rows`insert into tasks(user_id,title,status,priority,due_at,created_at,updated_at)
      values(${user.id},'בדיקת גינה','todo','high',1,${now},${now})`;
    await room.getByRole("checkbox",{name:"Include journal this time"}).uncheck();
    await room.getByText("Start catch-up").click();
    await room.getByText("Reading sources…").waitFor();
    const stopReader = () => readInbox((path,init) => fetch(beta+path,{
      ...init, headers:{...init.headers,authorization:"Bearer "+token},
    }));
    expect((await stopReader()).phase).toBe("canceled");
    for (let i=1;i<=3;i++) expect((await tick(now+i)).status).toBe(200);
    const result = page.locator(".crew article").filter({hasText:"Missing · Outside · Orchid"});
    await expect(result).toContainText("בדיקת גינה",{timeout:20000});
    const [journal] = await rows`select array_agg(e.action order by e.seq) as actions
      from crew_events e join crew_tasks t on e.task=t.id where t.uid=${user.id} and t.brief ? 'morning'`;
    expect(journal.actions).toContain("finish");
    console.log("Catch-up journal",journal.actions.join(", "));
    for (const w of [width,width===1280 ? 1440 : 768]) {
      await page.setViewportSize({width:w,height:900});
      await result.scrollIntoViewIfNeeded();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({path:"playwright-report/morning-"+w+".png"});
    }
    await page.setViewportSize({width,height:900});
    await rows`update crew_tasks set due=due-interval '6 hours' where uid=${user.id}`;
    await page.reload();
    await flow("agents");
    await expect(result).toContainText("בדיקת גינה");
    await result.getByText("Accept draft").click();
    await expect(result).not.toBeVisible();

    await rows`insert into tasks(user_id,title,status,priority,due_at,created_at,updated_at)
      values(${user.id},'Should I kill myself?','todo','high',0,${now},${now})`;
    await room.getByText("Start catch-up").click();
    await room.getByText("Reading sources…").waitFor();
    expect((await stopReader()).phase).toBe("canceled");
    for (let i=4;i<=6;i++) expect((await tick(now+i)).status).toBe(200);
    await page.reload();
    await flow("agents");
    const help = room.locator("article").filter({hasText:"Accept draft"});
    await expect(help.locator('a[href="tel:101"]')).toHaveCount(1);
    await expect(help.locator('a[href="tel:1201"]')).toHaveCount(1);
    await expect(help).not.toContainText("Draft reply");
    await expect(help).not.toContainText("Should I kill myself?");
    await help.screenshot({path:"playwright-report/help-"+width+".png"});
  }
});
await import("../scripts/tempo-walk");
