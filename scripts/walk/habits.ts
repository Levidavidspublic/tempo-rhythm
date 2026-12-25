import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import type { AreaStep } from "../tempo-walk";

const pictures = "playwright-report/habits";
mkdirSync(pictures,{recursive:true});

export const steps: AreaStep[] = [{
  name: "amounts, timer, three views and a smaller day",
  async run({ user, other, page, width, rows, flow, button, api }) {
    // These pairs straddle the date line at the same wall time. Pick the pair
    // at least an hour from midnight. No test-only clock in the server.
    const now = Date.now();
    const [zone, tomorrow] = [9,10].includes(new Date(now).getUTCHours())
      ? ["Etc/GMT+12","Etc/GMT-12"] : ["Pacific/Honolulu","Pacific/Kiritimati"];
    const date = calendar(zone).date(now);
    assert.equal(calendar(tomorrow).date(now),shift(date,1));
    const [pref] = await rows`select time_zone,theme from user_preferences where user_id=${user.id} and deleted_at is null`;
    if (!pref) await rows`insert into user_preferences(user_id) values(${user.id})`;
    await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
    const [saved] = await rows`select time_zone from user_preferences where user_id=${user.id}`;
    assert.equal(saved.time_zone,zone);
    const list = async () => {
      const result = await api("habits" as Parameters<typeof api>[0],"list");
      assert.equal(result.status,200);
      return result.data;
    };
    assert.equal((await list()).day,date);
    const failures: string[] = [];
    const verify = async (label:string, check:()=>Promise<void>) => {
      try { await check(); }
      catch (error) {
        console.log(label, String(error).slice(0,350));
        failures.push(label);
      }
    };
    const verifyForm = async (label:string) => {
      const fields = page.locator(".habit-form :is(input, [data-slot=select-trigger]):visible");
      const boxes = await fields.evaluateAll(nodes => nodes.map(node=>{
        const {left,width} = node.getBoundingClientRect();
        return [left,width];
      }));
      assert(boxes.length>=6);
      console.log(label, width, boxes);
      assert(boxes.every(([x,w])=>Math.abs(x-boxes[0][0])<1 && Math.abs(w-boxes[0][1])<1));
      await page.screenshot({path:`${pictures}/fix2-${label}-${width}.png`,fullPage:true});
    };
    const select = async (name:string, option:string) => {
      await page.locator(`[data-name="${name}"]`).click();
      await page.getByRole("option",{name:option,exact:true}).click();
    };
    const add = async (name:string, unit:string, amount:number, part:string) => {
      await page.getByRole("button",{name:/^(New habit|\+ New)$/}).click();
      const sheet = page.getByRole("dialog");
      await sheet.locator("input[name=name]").fill(name);
      await sheet.locator("input[name=amount]").fill(String(amount));
      await select("unit",unit);
      await select("part",part);
      if (name==="Water") await sheet.getByLabel("After",{exact:true}).fill("breakfast");
      if (name==="Water") await verify("New fields",()=>verifyForm("form"));
      await button("Add habit").click();
      await sheet.waitFor({state:"hidden"});
      await page.getByRole("button",{name,exact:true}).first().waitFor();
      const [habit] = await rows`select * from habits where user_id=${user.id} and name=${name}`;
      assert.equal(habit.amount,amount);
      assert.equal(habit.unit,unit.toLowerCase());
      assert.equal(habit.day_part,part.toLowerCase());
      return habit.id as string;
    };
    const count = async (id:string,n:number) => {
      const [entry] = await rows`select total,local_date::text as day from habit_entries
        where user_id=${user.id} and habit_id=${id} and action in ('add','undo') order by sequence_id desc limit 1`;
      assert.equal(entry.total,n);
      assert.equal(entry.day,date);
    };
    await flow("habits");
    const water = await add("Water","Glasses",4,"Morning");
    const [anchor] = await rows`select after_label from habits where id=${water}`;
    assert.equal(anchor.after_label,"breakfast");
    await button("Water + 1").dblclick();
    const two = page.getByText(/2 of 4 glasses/);
    await two.waitFor();
    await count(water,2);
    await page.reload();
    await two.waitFor();
    await count(water,2);
    const walk = await add("Walk","Minutes",10,"Afternoon");
    await page.clock.install({time:new Date(now)});
    await page.locator(".habit-row").filter({hasText:"Walk"}).getByText("Start").click();
    await page.getByRole("timer").waitFor();
    await page.clock.fastForward(125000);
    await button("Save minutes").click();
    await page.getByText(/2 of 10 minutes/).waitFor();
    await count(walk,2);
    await page.clock.setSystemTime(new Date());
    const [legacy] = await rows`insert into habits(user_id,name,cadence,created_at,updated_at)
      values(${user.id},'Read','daily',1,1) returning id`;
    const [old] = await rows`select amount,unit,day_part,days_a_week,after_label from habits where id=${legacy.id}`;
    assert(Object.values(old).every(v=>v===null));
    await page.reload();
    await button("Read Did it").click();
    await button("Read Undo").waitFor();
    const [check] = await rows`select local_date::text as day from habit_check_ins
      where habit_id=${legacy.id} and user_id=${user.id} and deleted_at is null`;
    assert.equal(check.day,date);

    await verify("Did it counts once",async()=>{
      await button("Read Undo").click();
      await button("Read Did it").dblclick();
      await button("Read Undo").waitFor();
      await expect.poll(async()=> {
        const [row] = await rows`select total from habit_entries where habit_id=${legacy.id} order by sequence_id desc limit 1`;
        return row.total;
      }).toBe(1);
      await button("Read Undo").click();
      await button("Read Did it").waitFor();
      await count(legacy.id,0);
      await button("Read Did it").click();
      await button("Read Undo").waitFor();
    });
    const timerRow = page.locator(".habit-row").filter({hasText:"Walk"});
    await verify("Undo whole minutes",async()=>{
      await timerRow.getByText("Start").click();
      await page.getByRole("timer").waitFor();
      await page.clock.fastForward(185000);
      await button("Save minutes").click();
      await page.getByText(/5 of 10 minutes/).waitFor();
      for (const n of [2,0]) {
        await timerRow.getByText("Undo").click();
        await expect(timerRow).toContainText(n+" of 10 minutes");
        await count(walk,n);
      }
      await expect(button("Walk Start")).toBeFocused();
    });
    await verify("Long timer",async()=>{
      await button("Walk Start").click();
      await page.getByRole("timer").waitFor();
      await page.clock.fastForward(9*60*60*1000);
      await page.getByLabel(/Over eight hours/).fill("2");
      await button("Save minutes").click();
      await expect(timerRow).toContainText("2 of 10 minutes");
      await count(walk,2);
      await page.clock.setSystemTime(new Date());
    });
    await button("Water").click();
    await button("Edit habit").click();
    await button("Remove").waitFor();
    await verify("Edit fields",()=>verifyForm("edit"));
    const removed = page.waitForResponse(r=>r.url().endsWith("/api/flow/habits") && r.request().postDataJSON().op==="remove");
    await button("Remove").click();
    assert.equal((await removed).status(),200);
    await verify("Undo on refreshed detail",async()=>{
      await expect(button("Undo removing Water")).toBeVisible();
      await page.reload();
      await expect(button("Undo removing Water")).toBeVisible();
      await button("Back to habits").click();
      await button("Walk").waitFor();
      await expect(button("Undo removing Water")).toBeVisible();
    });
    await flow("habits");
    await verify("Undo on list",async()=>{
      await button("Undo removing Water").click({timeout:5000});
      await two.waitFor();
      await count(water,2);
    });
    assert.deepEqual(failures,[]);
    for (const theme of ["light","dark"]) {
      await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
      const [stored] = await rows`select theme from user_preferences where user_id=${user.id}`;
      assert.equal(stored.theme,theme);
      await flow("habits");
      await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme",theme);
      for (const view of ["Today","Week","Progress"]) {
        const tab = page.getByRole("tab",{name:view});
        await tab.focus();
        await tab.press("Enter");
        await expect(tab).toHaveAttribute("aria-selected","true");
        await expect(page.getByRole("tabpanel")).toContainText(
          view==="Today" ? "2 of 4 glasses" : view==="Week" ? "this week" : "of the last 28 days");
        assert(await tab.evaluate(el=>getComputedStyle(el).outlineStyle!=="none"));
        await expect(page.locator('.habits :is(button,input,select):not([aria-hidden=true]):not([data-slot])')).toHaveCount(0);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const minimum = await page.locator(".habits").evaluate(root => {
          const pixel = document.createElement("canvas").getContext("2d", {willReadFrequently:true})!;
          function luminance() {
            const values = Array.from(pixel.getImageData(0,0,1,1).data).map(c=>c/255)
              .map(v=>v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
            return values[0]*0.2126 + values[1]*0.7152 + values[2]*0.0722;
          }
          function paint(color:string) {
            pixel.fillStyle = color;
            pixel.fillRect(0,0,1,1);
          }
          const ratios = [];
          for (const el of root.querySelectorAll("*")) {
            if (!el.getClientRects().length || el.closest(".sr-only,[aria-hidden=true]") ||
              !Array.from(el.childNodes).some(n=>n.nodeType===3 && n.textContent?.trim())) continue;
            const layers = [];
            for (let parent:Element|null=el;parent;parent=parent.parentElement)
              layers.push(getComputedStyle(parent).backgroundColor);
            pixel.clearRect(0,0,1,1);
            layers.reverse().forEach(paint);
            const paper = luminance()+0.05;
            paint(getComputedStyle(el).color);
            const ink = luminance()+0.05;
            ratios.push(Math.max(ink/paper,paper/ink));
          }
          return ratios.length ? Math.min(...ratios) : 0;
        });
        console.log(width,theme,view,"minimum text contrast",minimum.toFixed(2));
        assert(minimum>=4.5);
        await page.screenshot({path:`${pictures}/fix2-${view}-${theme}-${width}.png`,fullPage:true});
      }
    }
    await page.getByRole("tab",{name:"Today"}).click();
    await page.locator(".habit-row").filter({hasText:"Water"}).getByText("Undo").click();
    await page.getByText(/1 of 4 glasses/).waitFor();
    await count(water,1);
    // Click in one browser task so the add response cannot arrive before Undo.
    const addResponse = page.waitForResponse(r=>r.url().endsWith("/api/flow/habits") && r.request().postDataJSON().op==="add");
    const undone = page.waitForResponse(r=>r.url().endsWith("/api/flow/habits") && r.request().postDataJSON().op==="undo");
    await expect(button("Water Undo")).toBeEnabled();
    await button("Water + 1").evaluate(add=>{
      const undo = add.closest(".habit-row")!.querySelector<HTMLButtonElement>('[aria-label="Water Undo"]')!;
      (add as HTMLButtonElement).click();
      undo.click();
    });
    assert.equal((await addResponse).status(),200);
    assert.equal((await undone).status(),200);
    await count(water,1);
    await expect(page.getByText(/changed in another tab/)).toHaveCount(0);
    await button("Keep only one").click();
    await page.getByRole("dialog").getByRole("button",{name:"Water"}).click();
    await button("Show all").waitFor();
    const [kept] = await rows`select habit_id from habit_entries where user_id=${user.id} and action='keep'`;
    assert.equal(kept.habit_id,water);
    await page.reload();
    await button("Show all").waitFor();
    await expect(page.locator(".habit-row")).toHaveCount(1);
    await rows`update user_preferences set time_zone=${tomorrow} where user_id=${user.id}`;
    assert.equal((await list()).day,shift(date,1));
    await button("Water + 1").click();
    await expect(page.locator(".habit-row")).toHaveCount(3);
    await expect.poll(async()=>{
      const [row] = await rows`select total from habit_entries where habit_id=${water}
        and local_date=${shift(date,1)} order by sequence_id desc limit 1`;
      return row?.total;
    }).toBe(1);
    await page.reload();
    await expect(page.locator(".habit-row")).toHaveCount(3);
    await button("Water").click();
    await button("Edit habit").click();
    await button("Water "+date).click();
    const past = page.getByRole("dialog").getByLabel("Amount in glasses");
    await expect(past).toHaveValue("1");
    const pastTotal = async () => {
      const [row] = await rows`select total from habit_entries where habit_id=${water}
        and local_date=${date} and action in ('add','undo','history') order by sequence_id desc limit 1`;
      return row.total;
    };
    assert.equal(await pastTotal(),1);
    await past.fill("3");
    await button("Save amount").click();
    await past.waitFor({state:"hidden"});
    assert.equal(await pastTotal(),3);
    await button("Water "+date).click();
    await button("Water Undo "+date).click();
    await past.waitFor({state:"hidden"});
    assert.equal(await pastTotal(),1);
    // Keep an editor open while a separate request changes this exact day.
    const tab = await page.context().newPage();
    try {
      await tab.goto(page.url());
      await tab.getByRole("button",{name:"Water "+date,exact:true}).click();
      const field = tab.getByRole("dialog").getByLabel("Amount in glasses");
      await expect(field).toHaveValue("1");
      await field.fill("3");
      const [otherWrite] = await rows`select flow_habits(${user.id},'history',jsonb_build_object(
        'id',id,'version',updated_at,'date',${date}::date,'request',gen_random_uuid(),'count',2,
        'seen',(select request_id from habit_entries where habit_id=${water} and local_date=${date}
          and action in ('add','history','undo') order by sequence_id desc limit 1))) as result
        from habits where id=${water}`;
      assert.equal(otherWrite.result.count,2);
      const save = tab.getByRole("button",{name:"Save amount"});
      await save.click();
      await expect(tab.getByRole("dialog")).toContainText("The latest amount is shown.");
      await expect(field).toHaveValue("2");
      assert.equal(await pastTotal(),2);
      await field.fill("1");
      await save.click();
      await field.waitFor({state:"hidden"});
      assert.equal(await pastTotal(),1);
    } finally {
      await tab.close();
    }
    await flow("habits");
    const stretch = await add("Stretch","Times",3,"Morning");
    const today = shift(date,1);
    const savedStretch = async (day:string, ticks:number) => {
      const [row] = await rows`select total, (select count(*)::int from habit_check_ins
        where habit_id=${stretch} and local_date=${day} and deleted_at is null) as ticks
        from habit_entries where habit_id=${stretch} and local_date=${day}
        order by sequence_id desc limit 1`;
      assert.equal(row.total,1);
      assert.equal(row.ticks,ticks);
    };
    const stretchRow = page.locator(".habit-row").filter({hasText:"Stretch"});
    await button("Stretch + 1").click();
    await expect(stretchRow).toContainText("1 of 3 times");
    await savedStretch(today,0);
    await button("Stretch").click();
    await button("Edit habit").click();
    const yesterday = button("Stretch "+date);
    await yesterday.click();
    await page.getByRole("dialog").getByLabel("Amount in times").fill("1");
    await button("Save amount").click();
    await page.getByRole("dialog").waitFor({state:"hidden"});
    await savedStretch(date,0);
    await page.locator(".habit-form input[name=amount]").fill("1");
    await button("Save").click();
    await button("Stretch Did it").waitFor();
    await savedStretch(today,0);
    await savedStretch(date,0);
    await verify("Lowered goal today",async()=>{
      await button("Stretch Did it").dblclick();
      await expect(stretchRow.locator("small")).toContainText("Done");
      await savedStretch(today,1);
      for (const view of ["Week","Progress"]) {
        await page.getByRole("tab",{name:view}).click();
        await expect(page.locator(".habit-facts > div").filter({hasText:"Stretch"}))
          .toContainText(view==="Week" ? "1 of 7 days this week" : "1 of the last 28 days");
      }
      await page.getByRole("tab",{name:"Today"}).click();
      await button("Stretch Undo").click();
      await button("Stretch Did it").waitFor();
      await savedStretch(today,0);
    });
    await page.getByRole("tab",{name:"Today"}).click();
    await button("Stretch").click();
    await button("Edit habit").click();
    await verify("Lowered goal yesterday",async()=>{
      await yesterday.click();
      await expect(yesterday).toHaveAttribute("aria-pressed","true");
      await savedStretch(date,1);
      await yesterday.click();
      await expect(yesterday).toHaveAttribute("aria-pressed","false");
      await savedStretch(date,0);
      await expect(page.getByText(/Could not confirm/)).toHaveCount(0);
    });
    assert.deepEqual(failures,[]);
    await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
    await flow("habits");
    await button("Water Undo").waitFor();
    await rows`update user_preferences set time_zone=${tomorrow} where user_id=${user.id}`;
    await button("Water Undo").click();
    await expect(page.getByText(/A new day has started/)).toBeVisible();
    await expect(page.getByText(/changed in another tab/)).toHaveCount(0);
    assert.equal(await pastTotal(),1);
    const [privateList] = await rows`select flow_habits(${other.id},'list',jsonb_build_object('u',${user.id}::text)) as data`;
    assert(!privateList.data.items.some((h:{id:string})=>[water,walk,legacy.id].includes(h.id)));
    const [denied] = await rows`select flow_habits(${other.id},'add',jsonb_build_object('id',${water}::text)) as data`;
    assert.equal(denied.data.error,"missing");
    await rows`update user_preferences set time_zone=${pref?.time_zone ?? "UTC"},theme=${pref?.theme ?? "system"} where user_id=${user.id}`;
  }
}];
