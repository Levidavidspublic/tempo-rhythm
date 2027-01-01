import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, expect, type Page } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const pictures = process.env.TEMPO_HABIT_PICTURES || "playwright-report/habits";
mkdirSync(pictures,{recursive:true});

async function contrast(page:Page, selector:string, theme:string, view:string) {
  const minimum = await page.locator(selector).evaluate(root => {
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
  console.log(page.viewportSize()?.width,theme,view,"minimum text contrast",minimum.toFixed(2));
  assert(minimum>=4.5);
}

async function picture(page:Page, view:string) {
  if (!process.env.TEMPO_HABIT_PICTURES) return;
  await fits(page);
  const theme = await page.locator(".tf").getAttribute("data-zen-theme") ?? "system";
  await contrast(page,".habit-layout",theme,view);
  await page.screenshot({path:`${pictures}/${view}-${theme}-${page.viewportSize()?.width}.png`,fullPage:true});
}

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

/** Goals, routines and focus: starts with none of the tester's own, so that every count below is known. */
async function clean({ page, user, rows }: AreaWalk) {
  // A step that failed can leave its timer in this tab. It must not make the next one fail too.
  await page.evaluate(()=>sessionStorage.removeItem("tempo:flow:tab:v1"));
  await rows`update goals set deleted_at=1 where user_id=${user.id} and deleted_at is null`;
  await rows`update flow_items set deleted_at=1 where user_id=${user.id} and kind='routine' and deleted_at is null`;
  await rows`update focus_blocks set deleted_at=1 where user_id=${user.id} and deleted_at is null`;
  const [pref] = await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
  return calendar(pref?.time_zone ?? "UTC");
}
const fits = async (page:Page) => assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"scrolls sideways");
const named = (page:Page, name:string|RegExp) => page.getByRole("button",{name,exact:true});
const choose = async (page:Page, list:string, option:string) => {
  await page.getByRole("combobox",{name:list,exact:true}).click();
  await page.getByRole("option",{name:option,exact:true}).click();
  await chosen(page,list,option);
};
/** These words or this number as a whole: "0%" is not in "100%", and "Active" is not in "Inactive". */
const whole = (text:string, rest="") => new RegExp((/^\d/.test(text) ? "(?<![\\d.,:])" : "(?<!\\p{L})")
  + text.replace(/[.*+?^${}()|[\]\\]/g,"\\$&") + (/\p{L}$/u.test(text) ? "(?!\\p{L})" : "(?!\\d)") + rest,"u");
/** The choice that is marked in the open list, and that the closed control shows it and no other one. */
const chosen = async (page:Page, list:string, option:string) => {
  const control = page.getByRole("combobox",{name:list,exact:true});
  await control.click();
  await expect(page.getByRole("option",{name:option,exact:true,selected:true})).toBeVisible();
  const others = (await page.getByRole("option").allInnerTexts()).map(text=>text.trim()).filter(text=>text && !option.includes(text));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(control).toContainText(whole(option),{useInnerText:true});
  for (const other of others) await expect(control).not.toContainText(whole(other),{useInnerText:true});
};
/**
 * Presses the button and waits until the app says anew that it is saved. Only then may a step leave or reload.
 * Words that already stood there before the press do not count: a save that was refused leaves them standing.
 */
const save = async (page:Page, name="Save") => {
  await page.evaluate(()=>{
    const told = () => [...document.querySelectorAll<HTMLElement>("output,[role=status]")].some(el=>/^(Saved|Change saved)$/.test(el.innerText.trim()));
    const mark = document.documentElement.dataset;
    let before = told();
    delete mark.walkSaved;
    const watch = new MutationObserver(()=>{
      const now = told();
      if (now && !before) {
        mark.walkSaved = "new";
        watch.disconnect();
      }
      before = now;
    });
    watch.observe(document.body,{subtree:true,childList:true,characterData:true});
  });
  await named(page,name).click();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.dataset.walkSaved),{timeout:15000}).toBe("new");
  await expect(named(page,name)).toBeEnabled({timeout:15000});
  await expect(page.getByRole("status").filter({hasText:/^(Saved|Change saved)$/})).toBeVisible();
};
/** How often a person can read exactly these words: not hidden, not see-through, not only for a screen reader. */
const reads = (page:Page, text:string|RegExp, times=1) => expect.poll(()=>page.getByText(text,{exact:true}).evaluateAll(all=>all.filter(el=>{
  const {width,height} = el.getBoundingClientRect();
  return width>2 && height>2 && el.checkVisibility({opacityProperty:true,visibilityProperty:true});
}).length)).toBe(times);
/** How far a bar with this name stands, in percent, whatever draws it. */
const bar = (page:Page, name:string) => page.getByRole("progressbar",{name,exact:true}).evaluate(el=>{
  const { value, max } = el as HTMLProgressElement;
  const { width, height } = el.getBoundingClientRect();
  if (width < 44 || height < 4) throw Error("The progress track collapsed.");
  return Math.round(100*Number(el.getAttribute("aria-valuenow") ?? value)/Number(el.getAttribute("aria-valuemax") ?? max));
});
/** A date on the screen: as it is saved, or in words. A year may be missing, but not be another one. */
const dated = (day:string) => {
  const words = new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(day));
  return new RegExp(`(?<!\\d)(${day}(?!\\d)|${words}[a-z]*\\b(?!,?\\s+(?!${day.slice(0,4)})\\d{4}))`);
};
/** How long an entry in the record took, at the end of its words: 2:30 and not 12:30. */
const took = (time:string) => whole(time,"$");
/** Runs in a zone where it is another day than in UTC, so that a date from the wrong zone is seen. */
async function elsewhere({ user, rows }: AreaWalk, run:(cal:ReturnType<typeof calendar>)=>Promise<void>) {
  const zone = new Date().getUTCHours()<11 ? "Etc/GMT+12" : "Pacific/Kiritimati";
  const [pref] = await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
  if (!pref) await rows`insert into user_preferences(user_id) values(${user.id})`;
  const move = (to:string) => rows`update user_preferences set time_zone=${to} where user_id=${user.id} and deleted_at is null`;
  await move(zone);
  try {
    await run(calendar(zone));
  } finally {
    await move(pref?.time_zone ?? "UTC");
  }
}

/**
 * A window of its own, with a clock that only moves when the step moves it. The other steps keep the real one.
 * The clock is stopped once, ten minutes ahead, and never runs by itself again: a slow machine cannot come too late.
 */
async function clocked(walk:AreaWalk, path:string, run:(page:Page, pass:(seconds:number)=>Promise<void>)=>Promise<void>) {
  const context = await walk.page.context().browser()!.newContext({
    storageState:await walk.page.context().storageState(), ignoreHTTPSErrors:true,
    viewport:walk.page.viewportSize()!, serviceWorkers:"block",
  });
  context.setDefaultTimeout(15000);
  try {
    const page = await context.newPage();
    const now = Date.now();
    await page.clock.install({time:now});
    await page.goto(walk.beta+path);
    await named(page,"Start focus").waitFor();
    await expect(named(page,"Start focus")).toBeEnabled();
    await page.clock.pauseAt(now+600000);
    await run(page,seconds=>page.clock.runFor(seconds*1000));
  } finally {
    await context.close();
  }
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
      if (process.env.TEMPO_HABIT_PICTURES) {
        for (const [path, name] of [["goals","Add goal"],["routines","Add routine"],["tracking","Start focus"]]) {
          await flow(path);
          await named(page,name).waitFor();
          await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme",theme);
          await picture(page,path);
        }
      }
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
        await contrast(page,".habits",theme,view);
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
}, {
  name: "goals: add one, open it, and all of it is still there after a reload",
  async run(walk) {
    const { page, flow, rows, user } = walk;
    const cal = await clean(walk);
    const saved = async () => (await rows`select id,title,description,target_date::float8 as target,progress_percent as progress,status
      from goals where user_id=${user.id} and deleted_at is null`).map((row:object)=>({...row}));
    await flow("goals");
    await expect(page.getByText("What you add will show up here.")).toBeVisible();
    // Without a name nothing is added.
    await named(page,"Add goal").click();
    assert.equal(await page.getByLabel("Goal",{exact:true}).evaluate((el:HTMLInputElement)=>el.validity.valueMissing),true);
    await page.getByLabel("Goal",{exact:true}).fill("Give the talk הרצאה");
    await save(page,"Add goal");
    const row = page.getByRole("button",{name:/Give the talk הרצאה/});
    await expect(row).toContainText(whole("0%"),{useInnerText:true});
    await expect(page.getByLabel("Goal",{exact:true})).toHaveValue("");
    const [{ id, ...made }] = await saved();
    assert.deepEqual(made,{title:"Give the talk הרצאה",description:null,target:null,progress:0,status:"active"});
    await fits(page);
    await row.click();
    await expect(page).toHaveURL(new RegExp("/goals/"+id+"$"));
    await chosen(page,"Status","Active");
    const day = shift(cal.date(),40);
    await page.getByLabel("Goal",{exact:true}).fill("Give the short talk");
    await page.getByRole("textbox",{name:"Description",exact:true}).fill("Twenty minutes.\nSmall plans.");
    await named(page,"Target: Choose a day").click();
    const picker = page.locator("[data-slot=calendar]");
    await picker.waitFor();
    const target = await page.evaluate(d=>new Date(d+"T12:00:00").toLocaleDateString(),day);
    const choice = picker.locator(`button[data-day="${target}"]`);
    for (let month=0; month<3 && !(await choice.count()); month++) {
      const anchor = picker.locator("button[data-day]").nth(10);
      const before = await anchor.getAttribute("data-day");
      await picker.getByRole("button",{name:/next month/i}).click();
      await expect(anchor).not.toHaveAttribute("data-day",before!);
    }
    await choice.click();
    await expect(named(page,/^Target:/)).toContainText(dated(day));
    await page.getByLabel("Progress (%)",{exact:true}).fill("40");
    await save(page);
    const all = [{id,title:"Give the short talk",description:"Twenty minutes.\nSmall plans.",target:cal.at(day),progress:40,status:"active"}];
    assert.deepEqual(await saved(),all);
    await page.reload();
    await expect(page.getByLabel("Goal",{exact:true})).toHaveValue("Give the short talk");
    await expect(page.getByRole("textbox",{name:"Description",exact:true})).toHaveValue("Twenty minutes.\nSmall plans.");
    await expect(page.locator('input[name=date]')).toHaveValue(day);
    await expect(named(page,/^Target:/)).toContainText(dated(day));
    await expect(page.getByLabel("Progress (%)",{exact:true})).toHaveValue("40");
    await chosen(page,"Status","Active");
    await fits(page);
    await picture(page,"edit-goal");
    // Over a hundred is refused before it is sent.
    const progress = page.getByLabel("Progress (%)",{exact:true});
    await progress.fill("101");
    await named(page,"Save").click();
    assert.equal(await progress.evaluate((el:HTMLInputElement)=>el.validity.rangeOverflow),true);
    assert.deepEqual(await saved(),all);
    await progress.fill("40");
    for (const path of ["goals","goals/progress"]) {
      await flow(path);
      const seen = page.getByRole("button",{name:/Give the short talk/});
      await expect(seen).toContainText(whole("40%"),{useInnerText:true});
      await expect(seen).toContainText(dated(day),{useInnerText:true});
      await expect(seen).not.toContainText(day);
      await expect(seen.locator("xpath=ancestor::*[@data-slot='item']")).toBeVisible();
      assert.equal(await bar(page,"Give the short talk"),40);
      await picture(page,path==="goals"?"active-goals":"goal-progress");
      await fits(page);
    }
  }
}, {
  name: "goals: complete one, count it, take its day away, remove it and undo that",
  async run(walk) {
    const { page, flow, rows, user } = walk;
    const cal = await clean(walk);
    const [bread] = await rows`insert into goals(user_id,title,target_date,progress_percent,status,created_at,updated_at)
      values(${user.id},'Bake bread',${cal.at(shift(cal.date(),9))},60,'active',1,1) returning id`;
    // Completed is what the person says it is, not a hundred percent: this one stays active.
    await rows`insert into goals(user_id,title,progress_percent,status,created_at,updated_at) values(${user.id},'Swim',100,'active',2,2)`;
    const saved = async () => {
      const [row] = await rows`select status,progress_percent as progress,target_date as target,deleted_at is not null as gone from goals where id=${bread.id}`;
      return {...row};
    };
    await flow("goals");
    await named(page,"Goal progress").click();
    await expect(page.getByRole("heading",{name:"0 / 2 completed",exact:true})).toBeVisible();
    await page.getByRole("button",{name:/Bake bread/}).click();
    await choose(page,"Status","Completed");
    await page.getByLabel("Progress (%)",{exact:true}).fill("80");
    await named(page,"Clear target").click();
    await save(page);
    assert.deepEqual(await saved(),{status:"completed",progress:80,target:null,gone:false});
    await page.reload();
    await chosen(page,"Status","Completed");
    await expect(page.locator('input[name=date]')).toHaveValue("");
    await expect(named(page,"Target: Choose a day")).toBeVisible();
    await flow("goals/progress");
    await expect(page.getByRole("heading",{name:"1 / 2 completed",exact:true})).toBeVisible();
    assert.equal(await bar(page,"Bake bread"),80);
    assert.equal(await bar(page,"Swim"),100);
    await page.getByRole("button",{name:/Bake bread/}).click();
    await choose(page,"Status","Archived");
    await save(page);
    assert.deepEqual(await saved(),{status:"archived",progress:80,target:null,gone:false});
    await named(page,"Remove").click();
    await expect(page).toHaveURL(/\/goals$/);
    await expect(page.getByRole("button",{name:/Swim/})).toBeVisible();
    const row = page.getByRole("button",{name:/Bake bread/});
    await expect(row).toHaveCount(0);
    assert.equal((await saved()).gone,true);
    await named(page,"Undo").click();
    await expect(row).toBeVisible();
    assert.deepEqual(await saved(),{status:"archived",progress:80,target:null,gone:false});
    await row.click();
    await named(page,"Remove").click();
    await expect(page).toHaveURL(/\/goals$/);
    await expect(row).toHaveCount(0);
    assert.equal((await saved()).gone,true);
    await flow("goals/"+bread.id);
    await expect(page.getByText("This item is unavailable.")).toBeVisible();
    await named(page,"Go back").click();
    await expect(page.getByRole("button",{name:/Swim/})).toBeVisible();
  }
}, {
  name: "routines: make one, go through its steps to the end, and start over",
  async run(walk) {
    const { page, flow, rows, user } = walk;
    await clean(walk);
    await flow("routines");
    await expect(page.getByText("What you add will show up here.")).toBeVisible();
    await page.getByLabel("Name",{exact:true}).fill("Leave the house");
    await page.getByRole("textbox",{name:"One step per line",exact:true}).fill("  Keys, wallet, phone\n\nמים\n   \nLock the door  ");
    await save(page,"Add routine");
    const row = page.getByRole("button",{name:/Leave the house/});
    // It says how many steps and which one is first, in any form. Empty lines are no steps.
    await expect(row).toContainText(whole("3"),{useInnerText:true});
    await expect(row).toContainText("Keys, wallet, phone",{useInnerText:true});
    await expect(row.locator("xpath=ancestor::*[@data-slot='item']")).toBeVisible();
    await expect(page.getByLabel("Name",{exact:true})).toHaveValue("");
    await expect(page.getByRole("textbox",{name:"One step per line",exact:true})).toHaveValue("");
    const [made] = await rows`select id,body,enabled from flow_items where user_id=${user.id} and kind='routine' and title='Leave the house' and deleted_at is null`;
    assert.equal(made.body,"Keys, wallet, phone\nמים\nLock the door");
    assert.equal(made.enabled,true);
    await picture(page,"routine-list");
    await fits(page);
    await row.click();
    await expect(page).toHaveURL(new RegExp("/routines/"+made.id+"$"));
    await expect(page.getByRole("heading",{name:"Leave the house",exact:true})).toBeVisible();
    const words = ["Keys, wallet, phone","מים","Lock the door","All done"];
    const at = async (step:number) => {
      for (const [i,text] of words.entries())
        await reads(page,text,i===step ? 1 : 0);
      assert.equal(await bar(page,"Leave the house"),Math.round(100*step/3));
      await expect(named(page,"Next")).toBeEnabled({enabled:step<3});
    };
    await at(0);
    await picture(page,"routine-step");
    for (const step of [1,2]) {
      await named(page,"Next").click();
      await at(step);
    }
    await fits(page);
    await named(page,"Restart").click();
    await at(0);
    for (const step of [1,2,3]) {
      await named(page,"Next").click();
      await at(step);
    }
    await named(page,"Restart").click();
    await at(0);
  }
}, {
  name: "routines: change the steps, reload, remove it and undo that",
  async run(walk) {
    const { page, flow, rows, user } = walk;
    await clean(walk);
    const id = crypto.randomUUID();
    await rows`insert into flow_items(id,user_id,kind,title,body,enabled,created_at,updated_at)
      values(${id},${user.id},'routine','Slow evening',${"Lights low\nTea"},true,1,1)`;
    const saved = async () => {
      const [row] = await rows`select title,body,deleted_at is not null as gone from flow_items where id=${id}`;
      return {...row};
    };
    await flow("routines/"+id);
    await named(page,"Next").click();
    await reads(page,"Tea");
    await page.getByLabel("Name",{exact:true}).fill("Quiet evening");
    await page.getByRole("textbox",{name:"One step per line",exact:true}).fill("Phone away\nTea\nBook");
    await save(page);
    assert.deepEqual(await saved(),{title:"Quiet evening",body:"Phone away\nTea\nBook",gone:false});
    // Changed steps begin at the first one.
    await reads(page,"Phone away");
    await reads(page,"Tea",0);
    assert.equal(await bar(page,"Quiet evening"),0);
    await page.reload();
    await expect(page.getByRole("heading",{name:"Quiet evening",exact:true})).toBeVisible();
    await expect(page.getByRole("textbox",{name:"One step per line",exact:true})).toHaveValue("Phone away\nTea\nBook");
    // Without steps it is no routine, so that is not saved.
    const field = page.getByRole("textbox",{name:"One step per line",exact:true});
    await field.fill("");
    await named(page,"Save").click();
    assert.equal(await field.evaluate((el:HTMLTextAreaElement)=>el.validity.valueMissing),true);
    assert.equal((await saved()).body,"Phone away\nTea\nBook");
    await field.fill("Phone away\nTea\nBook");
    await named(page,"Remove").click();
    await expect(page).toHaveURL(/\/routines$/);
    await expect(page.getByText("What you add will show up here.")).toBeVisible();
    assert.equal((await saved()).gone,true);
    const row = page.getByRole("button",{name:/Quiet evening/});
    await named(page,"Undo").click();
    await expect(row).toBeVisible();
    assert.deepEqual(await saved(),{title:"Quiet evening",body:"Phone away\nTea\nBook",gone:false});
    await row.click();
    await named(page,"Remove").click();
    await expect(page).toHaveURL(/\/routines$/);
    await expect(row).toHaveCount(0);
    assert.equal((await saved()).gone,true);
    await flow("routines/"+id);
    await expect(page.getByText("This item is unavailable.")).toBeVisible();
  }
}, {
  name: "goals and routines: words that were not saved are back after a reload",
  async run(walk) {
    const { page, flow, rows, user } = walk;
    await clean(walk);
    const [goal] = await rows`insert into goals(user_id,title,description,created_at,updated_at) values(${user.id},'Swim','Far',1,1) returning id`;
    const id = crypto.randomUUID();
    await rows`insert into flow_items(id,user_id,kind,title,body,enabled,created_at,updated_at)
      values(${id},${user.id},'routine','Slow evening','Tea',true,1,1)`;
    for (const [path,label,was,typed] of [["goals/"+goal.id,"Description","Far","Far and slow"],["routines/"+id,"One step per line","Tea","Tea\nBook"]]) {
      await flow(path);
      const field = page.getByRole("textbox",{name:label,exact:true});
      await expect(field).toHaveValue(was);
      await field.fill(typed);
      await page.reload();
      await expect(field).toHaveValue(typed);
      await expect(page.getByText(/Restored unsaved text/)).toBeVisible();
      await fits(page);
      await named(page,"Discard draft").click();
      await expect(field).toHaveValue(was);
      await expect(page.getByText(/Restored unsaved text/)).toHaveCount(0);
    }
    const [kept] = await rows`select (select description from goals where id=${goal.id}) as description,(select body from flow_items where id=${id}) as body`;
    assert.deepEqual({...kept},{description:"Far",body:"Tea"});
  }
}, {
  name: "goals, routines and focus of another account stay unseen",
  async run(walk) {
    const { page, flow, rows, user, other } = walk;
    await clean(walk);
    const id = crypto.randomUUID();
    const planted = { goal: "Private goal", routine: "Private routine", step: "Private step", focus: "Private focus" };
    const unseen = async () => {
      for (const words of Object.values(planted)) await expect(page.getByText(words)).toHaveCount(0);
    };
    const [goal] = await rows`insert into goals(user_id,title,status,created_at,updated_at) values(${other.id},${planted.goal},'completed',1,1) returning id`;
    await rows`insert into flow_items(id,user_id,kind,title,body,enabled,created_at,updated_at)
      values(${id},${other.id},'routine',${planted.routine},${planted.step},true,1,1)`;
    const [block] = await rows`insert into focus_blocks(user_id,started_at_ms,duration_ms,label,created_at,updated_at)
      values(${other.id},1,600000,${planted.focus},1,1) returning id`;
    try {
      for (const path of ["goals","routines","tracking"]) {
        await flow(path);
        await expect(page.getByText("What you add will show up here.")).toBeVisible();
        if (path === "tracking") await expect(page.getByRole("button", { name: "Private pages and log" })).toBeVisible();
        await unseen();
      }
      await expect(page.getByRole("heading",{name:"0 minutes total",exact:true})).toBeVisible();
      await flow("goals/progress");
      await expect(page.getByRole("heading",{name:"0 / 0 completed",exact:true})).toBeVisible();
      await unseen();
      for (const path of ["goals/"+goal.id,"routines/"+id]) {
        await flow(path);
        await expect(page.getByText("This item is unavailable.")).toBeVisible();
        await unseen();
      }
      // Past the screens too: the tester's own sign-in reads and changes none of them.
      await rows.begin(async tx=>{
        await tx`set local role authenticated`;
        await tx`select set_config('request.jwt.claim.sub',${user.id},true), set_config('request.jwt.claim.role','authenticated',true)`;
        assert.equal((await tx`select id from goals where id=${goal.id}`).length,0);
        assert.equal((await tx`select id from flow_items where id=${id}`).length,0);
        assert.equal((await tx`select id from focus_blocks where id=${block.id}`).length,0);
        assert.equal((await tx`update goals set title='Taken' where id=${goal.id} returning id`).length,0);
        assert.equal((await tx`update flow_items set title='Taken' where id=${id} returning id`).length,0);
      });
    } finally {
      await rows`delete from goals where id=${goal.id}`;
      await rows`delete from flow_items where id=${id}`;
      await rows`delete from focus_blocks where id=${block.id}`;
    }
  }
}, {
  name: "focus: start, pause, reload while it runs, stop, and it is in the record",
  async run(walk) {
    await elsewhere(walk,async cal=>{
      const { rows, user } = walk;
      await clean(walk);
      const [task] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        values(${user.id},${"Write page one "+walk.width},'todo','low',1,1) returning id,title`;
      await clocked(walk,"/tracking",async(page,pass)=>{
        const time = page.getByText(/^\d+:\d\d$/).filter({visible:true});
        await page.getByLabel("Focus on",{exact:true}).fill("First page");
        await choose(page,"Link task",task.title);
        const start = await page.evaluate(()=>Date.now());
        await named(page,"Start focus").click();
        await expect(page.getByRole("heading",{name:"First page",exact:true})).toBeVisible();
        await expect(time).toHaveText("0:00");
        await pass(65);
        await expect(time).toHaveText("1:05");
        await fits(page);
        await page.reload();
        await expect(time).toHaveText("1:05");
        await pass(10);
        await expect(time).toHaveText("1:15");
        await named(page,"Pause").click();
        await pass(300);
        await expect(time).toHaveText("1:15");
        await page.reload();
        await expect(time).toHaveText("1:15");
        await named(page,"Resume").click();
        await pass(45);
        await expect(time).toHaveText("2:00");
        // Another screen does not end it.
        await page.goto(walk.beta+"/goals");
        await named(page,"Add goal").waitFor();
        await pass(30);
        await page.goto(walk.beta+"/tracking");
        await expect(time).toHaveText("2:30");
        await named(page,"Stop").click();
        await expect(named(page,"Pause")).toHaveCount(0);
        await pass(60);
        await page.reload();
        await expect(time).toHaveText("2:30");
        assert.equal((await rows`select id from focus_blocks where user_id=${user.id} and deleted_at is null`).length,0);
        await named(page,"Save elapsed time").click();
        await named(page,"Start focus").waitFor();
        const [block] = await rows`select label,task_id,duration_ms::float8 as ms,started_at_ms::float8 as start
          from focus_blocks where user_id=${user.id} and deleted_at is null`;
        assert.deepEqual({...block},{label:"First page",task_id:task.id,ms:150000,start});
        for (const reload of [false,true]) {
          if (reload) await page.reload();
          await expect(page.getByLabel("Focus on",{exact:true})).toHaveValue("");
          await expect(page.getByRole("heading",{name:"3 minutes total",exact:true})).toBeVisible();
          await reads(page,"First page");
          await reads(page,took("2:30"));
          await reads(page,dated(cal.date(start)));
        }
        await fits(page);
      });
      await rows`update tasks set deleted_at=1 where id=${task.id}`;
    });
  }
}, {
  name: "focus: the linked task is gone, the time is still saved",
  async run(walk) {
    await elsewhere(walk,async cal=>{
      const { rows, user } = walk;
      await clean(walk);
      const [task] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        values(${user.id},${"Call the bank "+walk.width},'todo','low',1,1) returning id,title`;
      await clocked(walk,"/tracking",async(page,pass)=>{
        await choose(page,"Link task",task.title);
        const start = await page.evaluate(()=>Date.now());
        await named(page,"Start focus").click();
        await named(page,"Stop").waitFor();
        await pass(75);
        await rows`update tasks set deleted_at=1 where id=${task.id}`;
        await page.reload();
        await named(page,"Stop").click();
        await expect(named(page,"Save elapsed time")).toHaveCount(0);
        await named(page,"Save without the task").click();
        await named(page,"Start focus").waitFor();
        const [block] = await rows`select label,task_id,duration_ms::float8 as ms,started_at_ms::float8 as start
          from focus_blocks where user_id=${user.id} and deleted_at is null`;
        assert.deepEqual({...block},{label:null,task_id:null,ms:75000,start});
        await reads(page,took("1:15"));
        await reads(page,dated(cal.date(start)));
        await fits(page);
      });
    });
  }
}, {
  name: "focus: only a yes discards it, and more than eight hours is not saved",
  async run(walk) {
    const { rows, user } = walk;
    await clean(walk);
    await clocked(walk,"/tracking",async(page,pass)=>{
      await named(page,"Start focus").click();
      // Without a name it is called Focus.
      await expect(page.getByRole("heading",{name:"Focus",exact:true})).toBeVisible();
      await pass(5);
      const answer = async (yes:boolean) => {
        await named(page,"Discard").click();
        const dialog = page.getByRole("dialog",{name:"Discard this session?",exact:true});
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button",{name:yes?"Discard session":"Keep session",exact:true}).click();
        await expect(dialog).toHaveCount(0);
      };
      await answer(false);
      await reads(page,"0:05");
      await page.clock.fastForward(8*60*60*1000);
      await pass(1);
      await expect(page.getByText("Sessions can be up to eight hours.")).toBeVisible();
      await named(page,"Stop").click();
      await expect(named(page,"Save elapsed time")).toBeDisabled();
      await answer(true);
      await expect(named(page,"Start focus")).toBeVisible();
      // The sign-in is over after eight hours. Back to now, so that the reload is about the timer only.
      await page.clock.setSystemTime(Date.now());
      await page.reload();
      await expect(named(page,"Start focus")).toBeVisible();
      await expect(page.getByRole("heading",{name:"0 minutes total",exact:true})).toBeVisible();
    });
    assert.equal((await rows`select id from focus_blocks where user_id=${user.id} and deleted_at is null`).length,0);
  }
}, {
  name: "focus: minutes written by hand, with their task, are in the record, the newest first",
  async run(walk) {
    await elsewhere(walk,async cal=>{
      const { page, flow, rows, user } = walk;
      await clean(walk);
      const old = Date.now()-40*864e5;
      await rows`insert into focus_blocks(user_id,started_at_ms,duration_ms,label,created_at,updated_at)
        values(${user.id},${old},${10*60000},'Old letter',1,1)`;
      const [task] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        values(${user.id},${"Send the invoice "+walk.width},'todo','low',1,1) returning id,title`;
      await flow("tracking");
      const minutes = page.getByLabel("Minutes",{exact:true});
      for (const [amount,wrong] of [["","valueMissing"],["0","rangeUnderflow"],["481","rangeOverflow"]] as const) {
        await minutes.fill(amount);
        await named(page,"Log minutes").click();
        assert.equal(await minutes.evaluate((el:HTMLInputElement,key)=>el.validity[key],wrong),true);
      }
      await page.getByLabel("Focus on",{exact:true}).fill("Invoice חשבונית");
      await choose(page,"Link task",task.title);
      await minutes.fill("25");
      await save(page,"Log minutes");
      await expect(page.getByRole("heading",{name:"35 minutes total",exact:true})).toBeVisible();
      await expect(minutes).toHaveValue("");
      await expect(page.getByLabel("Focus on",{exact:true})).toHaveValue("");
      await chosen(page,"Link task","—");
      const blocks = await rows`select label,task_id as task,duration_ms::float8 as ms,started_at_ms::float8 as start from focus_blocks
        where user_id=${user.id} and deleted_at is null order by started_at_ms desc`;
      assert.deepEqual(blocks.map((b:{label:string;task:string|null;ms:number})=>[b.label,b.task,b.ms]),
        [["Invoice חשבונית",task.id,25*60000],["Old letter",null,10*60000]]);
      assert(Math.abs(Date.now()-25*60000-blocks[0].start)<60000,"it did not start 25 minutes ago");
      await page.reload();
      await reads(page,took("25:00"));
      await reads(page,took("10:00"));
      await picture(page,"focus-record");
      for (const start of [old,blocks[0].start]) await reads(page,dated(cal.date(start)));
      // The order of the record itself. Where each entry stands on the screen is up to the look.
      assert.deepEqual(await page.getByText(/^(Invoice חשבונית|Old letter)$/).filter({visible:true}).allInnerTexts(),["Invoice חשבונית","Old letter"]);
      await rows`update tasks set deleted_at=1 where id=${task.id}`;
      await fits(page);
    });
  }
}, {
  name: "movement: choose, start, pause, go on, finish and stop",
  async run(walk) {
    const { rows, user } = walk;
    await clean(walk);
    await clocked(walk,"/tracking",async(page,pass)=>{
      await named(page,"Movement").click();
      await expect(page).toHaveURL(/\/movement$/);
      const says = (words:string) => expect(page.getByRole("heading",{name:words,exact:true})).toBeVisible();
      const left = (seconds:number) => reads(page,String(seconds));
      await named(page,"Start").click();
      await says("Sit comfortably.");
      await left(10);
      await pass(3);
      await left(7);
      await named(page,"Pause").click();
      await pass(30);
      await left(7);
      await named(page,"Resume").click();
      await pass(7);
      await says("Lift your shoulders gently.");
      await left(10);
      await fits(page);
      await named(page,"Next step").click();
      await says("Let them settle.");
      await pass(10);
      await says("Finished");
      await choose(page,"Exercise","Hands");
      await named(page,"Start").click();
      for (const words of ["Rest your hands.","Gently spread your fingers.","Relax your fingers."]) {
        await says(words);
        await pass(10);
      }
      await says("Finished");
      await named(page,"Start").click();
      await says("Rest your hands.");
      await named(page,"Stop and exit").click();
      await expect(page).toHaveURL(/\/tracking$/);
      await expect(named(page,"Start focus")).toBeVisible();
      // It is no focus time: the record stays as it was.
      await expect(page.getByRole("heading",{name:"0 minutes total",exact:true})).toBeVisible();
    });
    assert.equal((await rows`select id from focus_blocks where user_id=${user.id} and deleted_at is null`).length,0);
  }
}, {
  name: "breathwork: in and out until it is stopped",
  async run(walk) {
    const { rows, user } = walk;
    await clean(walk);
    await clocked(walk,"/tracking",async(page,pass)=>{
      await named(page,"Breathwork").click();
      await expect(page).toHaveURL(/\/breathwork$/);
      const says = (words:string) => expect(page.getByRole("heading",{name:words,exact:true})).toBeVisible();
      const left = (seconds:number) => reads(page,String(seconds));
      await expect(page.getByRole("combobox",{name:"Exercise"})).toHaveCount(0);
      await named(page,"Start").click();
      for (const words of ["Inhale","Exhale","Inhale","Exhale"]) {
        await says(words);
        await left(4);
        await pass(4);
      }
      await pass(1);
      await left(3);
      await named(page,"Pause").click();
      await pass(20);
      await says("Inhale");
      await left(3);
      await fits(page);
      await named(page,"Resume").click();
      await pass(2);
      await says("Inhale");
      await left(1);
      await pass(1);
      await says("Exhale");
      await left(4);
      // It has no end of its own: ten minutes and one breath later it is the other word.
      await pass(604);
      await says("Inhale");
      await left(4);
      await named(page,"Stop and exit").click();
      await expect(page).toHaveURL(/\/tracking$/);
      await expect(page.getByRole("heading",{name:"0 minutes total",exact:true})).toBeVisible();
    });
    assert.equal((await rows`select id from focus_blocks where user_id=${user.id} and deleted_at is null`).length,0);
  }
}];
