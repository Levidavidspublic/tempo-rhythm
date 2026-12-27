import { assertSurface } from "./surface";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, expect } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const pictures = process.env.TEMPO_HABITS_PICTURES || "playwright-report/habits";
mkdirSync(pictures,{recursive:true});

/** Puts the earlier habits away and starts with these, in a zone where the date is not about to change. */
async function begin({ user, rows, api }: AreaWalk, goals: [name:string, amount:number][]) {
  const now = Date.now();
  const [zone, tomorrow] = [9,10].includes(new Date(now).getUTCHours())
    ? ["Etc/GMT+12","Etc/GMT-12"] : ["Pacific/Honolulu","Pacific/Kiritimati"];
  const move = async (to:string) => {
    const done = await rows`update user_preferences set time_zone=${to} where user_id=${user.id} returning user_id`;
    assert.equal(done.length,1);
  };
  await move(zone);
  await rows`update habits set deleted_at=1 where user_id=${user.id} and deleted_at is null`;
  const ids: string[] = [];
  for (const [i,[name,amount]] of goals.entries()) {
    const [habit] = await rows`insert into habits(user_id,name,cadence,amount,unit,created_at,updated_at)
      values(${user.id},${name},'daily',${amount},'glasses',${i+1},${i+1}) returning id`;
    ids.push(habit.id);
  }
  const day = calendar(zone).date(now);
  const send = async (op:string, input:Record<string,unknown>) => {
    const result = await api("habits",op,{request:crypto.randomUUID(),date:day,today:true,...input});
    assert.equal(result.status,200);
    return result.data;
  };
  assert.equal((await send("list",{})).day,day);
  const ticks = async (id:string, date=day) => (await rows`select id,updated_at from habit_check_ins
    where user_id=${user.id} and habit_id=${id} and local_date=${date} and deleted_at is null`) as {id:string;updated_at:string}[];
  return { ids, day, zone, tomorrow, move, send, ticks };
}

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
      await assertSurface(page, sheet);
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
    await assertSurface(page, page.getByRole("dialog"));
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
    await assertSurface(page, page.getByRole("dialog"));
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
}, {
  name: "after midnight the first tap on Undo leaves the list in view",
  async run(walk) {
    const { width } = walk;
    const { ids:[water], day, tomorrow, move, send } = await begin(walk,[["Water מים",4],["Walk",4],["Read",4]]);
    await send("add",{id:water,version:1});
    // Chromium 151, Playwright's own, loses the content of a size container inside a fieldset when one
    // update adds a message and changes a row. A newer system Chromium does not, so ask for that one.
    const own = await chromium.launch().catch(()=>undefined);
    const context = await (own ?? walk.page.context().browser()!).newContext({
      storageState:await walk.page.context().storageState(), ignoreHTTPSErrors:true,
      viewport:{width,height:900}, serviceWorkers:"block",
    });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      await page.goto(walk.beta+"/habits");
      const undo = page.getByRole("button",{name:"Water מים Undo",exact:true});
      await undo.waitFor();
      await move(tomorrow);
      // Nothing measures the page before this tap: a forced layout can hide the fault.
      await undo.click();
      await page.getByText(/A new day has started/).waitFor();
      const box = await page.locator(".habits").evaluate(el=>{
        const containers = [];
        for (let node:Element|null = el.querySelector(".habit-row"); node && node.tagName!=="FIELDSET"; node = node.parentElement)
          if (getComputedStyle(node).containerType!=="normal") containers.push(node.className);
        return { list:el.getBoundingClientRect().height, containers,
          rows:Array.from(el.querySelectorAll(".habit-row"),row=>row.getBoundingClientRect().height) };
      });
      console.log(width,"after midnight",context.browser()?.version(),JSON.stringify(box));
      assert.equal(box.rows.length,3);
      assert(box.rows.every(height=>height>=44) && box.list>box.rows[0]*3,"the list has no height");
      assert.deepEqual(box.containers,[]);
      await expect(page.getByRole("button",{name:"Water מים + 1",exact:true})).toBeVisible();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    } finally {
      await context.close();
      await own?.close();
    }
    const [entry] = await walk.rows`select total from habit_entries where habit_id=${water}
      and local_date=${day} order by sequence_id desc limit 1`;
    assert.equal(entry.total,1);
  }
}, {
  name: "a past day keeps its tick after the goal was made larger",
  async run(walk) {
    const { page, flow, button, rows, width } = walk;
    const { ids:[water], day, send, ticks } = await begin(walk,[["Water",1]]);
    const past = shift(day,-1);
    await send("history",{id:water,version:1,date:past,today:false,past:true,count:1});
    const [earned] = await ticks(water,past);
    assert(earned);
    await flow("habits");
    await button("Water").click();
    await button("Edit habit").click();
    await page.locator(".habit-form input[name=amount]").fill("3");
    await button("Save").click();
    await expect(page.locator(".habit-row")).toContainText("0 of 3 glasses");
    await button("Water").click();
    await button("Edit habit").click();
    const entries = async () => (await rows`select count(*)::int as n from habit_entries
      where habit_id=${water} and action<>'noop'`)[0].n;
    const before = await entries();
    const cell = button("Water "+past);
    const field = page.getByRole("dialog").getByLabel("Amount in glasses");
    await expect(cell).toHaveAttribute("aria-pressed","true");
    await cell.click();
    await expect(field).toHaveValue("1");
    await button("Save amount").click();
    await field.waitFor({state:"hidden"});
    await expect(cell).toHaveAttribute("aria-pressed","true");
    assert.deepEqual(await ticks(water,past),[earned]);
    assert.equal(await entries(),before);
    // A larger amount keeps the tick too, before it reaches the goal and when it does.
    const note = page.getByRole("dialog").getByText("this day opens again");
    const save = async (amount:string, opens:boolean, saved:number) => {
      await cell.click();
      await expect(note).toHaveCount(0);
      await field.fill(amount);
      if (!opens) await expect(note).toHaveCount(0);
      else {
        await expect(note).toBeVisible();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.screenshot({path:`${pictures}/opens-again-${width}.png`});
      }
      await button("Save amount").click();
      await field.waitFor({state:"hidden"});
      await expect.poll(entries).toBe(before+saved);
      await expect(cell).toHaveAttribute("aria-pressed",String(!opens));
    };
    await save("2",false,1);
    assert.deepEqual(await ticks(water,past),[earned]);
    // Down, under the goal: the screen says so first, and Undo gives the tick back.
    await save("1",true,2);
    assert.equal((await ticks(water,past)).length,0);
    await cell.click();
    await button("Water Undo "+past).click();
    await field.waitFor({state:"hidden"});
    await expect(cell).toHaveAttribute("aria-pressed","true");
    const [again] = await ticks(water,past);
    assert(again);
    await save("3",false,4);
    assert.deepEqual(await ticks(water,past),[again]);
  }
}, {
  name: "a goal made larger on a done day can go on",
  async run(walk) {
    const { page, flow, button, width } = walk;
    const { ids:[water], send, ticks } = await begin(walk,[["Water",1]]);
    await send("add",{id:water,version:1});
    await flow("habits");
    const row = page.locator(".habit-row");
    const words = row.locator("small");
    await expect(words).toHaveText("1 of 1 glass · Done");
    await button("Water").click();
    await button("Edit habit").click();
    await page.locator(".habit-form input[name=amount]").fill("3");
    await button("Save").click();
    const larger = "Done · 1 glass · The goal is now 3";
    await expect(words).toHaveText(larger);
    await expect(button("Water Undo")).toBeVisible();
    await expect(button("Water + 1")).toBeVisible();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:`${pictures}/larger-goal-${width}.png`,fullPage:true});
    const [earned] = await ticks(water);
    await button("Water + 1").focus();
    await page.keyboard.press("Enter");
    const further = "Done · 2 glasses · The goal is now 3";
    await expect(words).toHaveText(further);
    await button("Water Undo").click();
    await expect(words).toHaveText(larger);
    await button("Water + 1").click();
    await expect(words).toHaveText(further);
    await button("Water + 1").click();
    await expect(words).toHaveText("3 of 3 glasses · Done");
    // The very same tick all the way: never taken off and put back.
    assert.deepEqual(await ticks(water),[earned]);
    await expect(button("Water + 1")).toHaveCount(0);
    await expect(button("Water Undo")).toBeVisible();
  }
}, {
  name: "a small day keeps a habit that was just made or touched in view",
  async run(walk) {
    const { page, flow, button, api } = walk;
    const { day } = await begin(walk,[["Water",4],["Walk",4]]);
    const feel = async (mood:number) => assert.equal((await api("today","set_mood",{date:day,mood})).status,200);
    const row = page.locator(".habit-row");
    const only = async (name:string) => {
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(name);
    };
    await feel(2);
    await flow("habits");
    await only("Water");
    await button("+ New").click();
    await page.getByRole("dialog").locator("input[name=name]").fill("Stretch מתיחה");
    await button("Add habit").click();
    await page.getByRole("dialog").waitFor({state:"hidden"});
    await only("Stretch מתיחה");
    await page.reload();
    await only("Stretch מתיחה");
    // Away and back.
    await flow("today");
    // A choice made afterwards wins, until something else is touched.
    await flow("habits");
    await only("Stretch מתיחה");
    await button("Choose one").click();
    await page.getByRole("dialog").getByRole("button",{name:"Water",exact:true}).click();
    await only("Water");
    await button("Choose one").click();
    await page.getByRole("dialog").getByRole("button",{name:"Walk",exact:true}).click();
    await only("Walk");
    await button("Walk + 1").click();
    await expect(row).toContainText("1 of 4 glasses");
    await only("Walk");
    // Touched on an ordinary day, then the day becomes small.
    const { day:same } = await begin(walk,[["Tea",4],["Soup",4]]);
    assert.equal(same,day);
    await feel(4);
    await flow("habits");
    await expect(row).toHaveCount(2);
    await button("Soup + 1").click();
    await expect(row.filter({hasText:"Soup"})).toContainText("1 of 4 glasses");
    await feel(1);
    await flow("habits");
    await only("Soup");
    await feel(4);
  }
}, {
  name: "an unchanged save asks the server before it closes",
  async run(walk) {
    const { page, beta } = walk;
    const { ids:[water], day, send } = await begin(walk,[["Water",1]]);
    const past = shift(day,-1);
    const set = (count:number, seen?:string) => send("history",{id:water,version:1,date:past,today:false,past:true,count,seen});
    const { seen } = await set(1);
    await walk.rows`update habits set amount=3 where id=${water}`;
    // A tab of its own: the conflict is an answer of 409, which is expected here.
    const tab = await page.context().newPage();
    try {
      await tab.goto(beta+"/habits");
      await tab.getByRole("button",{name:"Water",exact:true}).click();
      await tab.getByRole("button",{name:"Edit habit",exact:true}).click();
      await tab.getByRole("button",{name:"Water "+past,exact:true}).click();
      const dialog = tab.getByRole("dialog");
      const field = dialog.getByLabel("Amount in glasses");
      await expect(field).toHaveValue("1");
      const other = await set(2,seen);
      const save = tab.getByRole("button",{name:"Save amount",exact:true});
      await save.click();
      await expect(dialog).toContainText("The latest amount is shown.");
      await expect(field).toHaveValue("2");
      // Nothing changed since: the same amount can be saved, and stays what it was.
      await save.click();
      await field.waitFor({state:"hidden"});
      const [entry] = await walk.rows`select total,request_id from habit_entries where habit_id=${water}
        and local_date=${past} and action<>'noop' order by sequence_id desc limit 1`;
      assert.deepEqual({...entry},{total:2,request_id:other.seen});
    } finally {
      await tab.close();
    }
  }
}, {
  name: "a habit made after midnight stays in view on a small day",
  async run(walk) {
    const { page, flow, button, api } = walk;
    const { day, zone, tomorrow, move } = await begin(walk,[["Water",4],["Walk",4]]);
    const next = shift(day,1);
    await move(tomorrow);
    assert.equal((await api("today","set_mood",{date:next,mood:2})).status,200);
    await move(zone);
    await flow("habits");
    await button("+ New").click();
    await page.getByRole("dialog").locator("input[name=name]").fill("Stretch");
    await move(tomorrow);
    await button("Add habit").click();
    await page.getByRole("dialog").waitFor({state:"hidden"});
    const row = page.locator(".habit-row");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Stretch");
    await page.reload();
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Stretch");
  }
}, {
  name: "choosing a habit by name is a touch",
  async run(walk) {
    const { page, flow, button, api } = walk;
    const { day } = await begin(walk,[["Tea",4],["Soup",4],["Bread",4]]);
    const feel = async (mood:number) => assert.equal((await api("today","set_mood",{date:day,mood})).status,200);
    const row = page.locator(".habit-row");
    await feel(4);
    await flow("habits");
    await button("Soup").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('.habit-row[data-selected="true"]')).toContainText("Soup");
    await feel(1);
    await flow("habits");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Soup");
    // By its name in the week, which opens its page.
    await feel(4);
    await flow("habits");
    await page.getByRole("tab",{name:"Week"}).click();
    await button("Bread").click();
    await button("Remove").waitFor();
    await feel(1);
    await flow("habits");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Bread");
    await feel(4);
  }
}, {
  name: "a tap that failed or came earlier is not the habit just touched",
  async run(walk) {
    const { page, beta, api, rows } = walk;
    const { ids:[,soup], day } = await begin(walk,[["Tea",4],["Soup",4],["Bread",4]]);
    const feel = async (mood:number) => assert.equal((await api("today","set_mood",{date:day,mood})).status,200);
    await feel(4);
    // A tab of its own: the refused tap is an answer of 409, which is expected here.
    const tab = await page.context().newPage();
    try {
      const button = (name:string) => tab.getByRole("button",{name,exact:true}).first();
      const row = tab.locator(".habit-row");
      const only = async (name:string) => {
        await feel(1);
        await tab.goto(beta+"/habits");
        await expect(row).toHaveCount(1);
        await expect(row).toContainText(name);
        await feel(4);
        await tab.goto(beta+"/habits");
        await expect(row).toHaveCount(3);
      };
      await tab.goto(beta+"/habits");
      await button("Bread + 1").click();
      await expect(row.filter({hasText:"Bread"})).toContainText("1 of 4 glasses");
      // Soup was changed elsewhere, so this tap is refused.
      await rows`update habits set updated_at=updated_at+1 where id=${soup}`;
      await button("Soup + 1").click();
      await expect(tab.getByText(/changed in another tab/)).toBeVisible();
      await only("Bread");
      // The answer to an earlier tap arrives after another habit was chosen.
      await tab.route("**/api/flow/habits",async route=>{
        if (route.request().postDataJSON().op==="add") await new Promise(done=>setTimeout(done,600));
        await route.continue();
      });
      await button("Tea + 1").click();
      await button("Soup").click();
      await expect(row.filter({hasText:"Tea"})).toContainText("1 of 4 glasses");
      await only("Soup");
    } finally {
      await tab.close();
    }
  }
}];
