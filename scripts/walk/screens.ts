import { expect } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

async function task({flow, page, width}: AreaWalk, label: string) {
  await flow("tasks");
  const box = page.locator(".quick-add input[name=task]");
  const title = label + " " + width;
  await box.fill(title);
  await box.press("Enter");
  const tick = page.getByRole("checkbox", { name: title, exact: true }).first();
  await expect(tick).toBeEnabled();
  return tick;
}

async function event({flow, page, button}: AreaWalk, separateDay = false) {
  await flow("calendar");
  if (separateDay) {
    // Open the same quiet day for both events, away from today's other walk fixtures.
    await button("Day").click();
    for (let i=0;i<5;i++) await button("Next").click();
    await page.locator('.cal[aria-busy=false]').waitFor();
  }
  await button("New").click();
  await button("Add event").click();
  const field = (name: string) => page.getByRole("dialog").locator('input[name="'+name+'"]:visible');
  await page.getByRole("dialog").getByLabel("Title",{exact:true}).fill("Read");
  return field;
}

async function expireQuickAdd(page: AreaWalk["page"]) {
  await page.evaluate(() => {
    const key = "tempo:flow:tab:v1";
    const draft = JSON.parse(sessionStorage.getItem(key)!);
    draft.savedAt -= 2 * 60 * 60 * 1000;
    sessionStorage.setItem(key, JSON.stringify(draft));
  });
  await page.reload();
}

export const steps: AreaStep[] = [
  {name:"Delete after typing or correcting an RTL time keeps the digits",async run(w) {
    await event(w);
    const title = w.page.getByRole("dialog").getByLabel("Title",{exact:true});
    for (const word of ["פגישה","موعد"]) {
      await title.fill(word+" ");
      await w.page.keyboard.type("11:45-13:30");
      for (let i=0;i<3;i++) {
        await title.press("Delete");
        await expect(title).toHaveValue(word+" \u206611:45-13:30\u2069");
      }
      await title.press("End");
      await title.press("Backspace");
      await title.press("Delete");
      await title.press("Delete");
      await expect(title).toHaveValue(word+" \u206611:45-13:3\u2069");
    }
  }},
  {name:"Backspace edits the visible end of RTL times",async run(w) {
    await event(w);
    const title=w.page.getByRole("dialog").getByLabel("Title",{exact:true});
    for (const word of ["פגישה","موعد"]) {
      await title.fill(word+" 11:45-13:30");
      await title.press("Control+End");
      await title.press("Backspace");
      await title.press("Backspace");
      await w.page.keyboard.type("45");
      await expect(title).toHaveValue(word+" \u206611:45-13:45\u2069");
      await title.press("Control+End");
      for (let i=0;i<5;i++) await title.press("Backspace");
      await expect(title).toHaveValue(word+" 11:45-");
    }
  }},
  {name:"expired retry keeps its warning",async run({failRoute,flow,page,button}) {
    await flow("tasks");
    const box=page.getByLabel("Quick add",{exact:true});
    const route="**/api/database/records/tasks*";
    await page.route(route,r=>r.request().method()==="POST"
      ? failRoute(r, {status:400,json:{message:"Unavailable"}}) : r.fallback());
    try {
      await box.fill("Old tea");
      await box.press("Enter");
      await expect(button("Check")).toBeEnabled();
      await expireQuickAdd(page);
      const warning=page.getByText(/We could not confirm that Old tea was saved/);
      await expect(warning).toBeVisible();
      await box.press("Enter");
      await expect(button("Check")).toBeEnabled();
      await expect(warning).toBeVisible();
      await button("Discard").click();
    } finally { await page.unroute(route); }
  }},
  {name:"expired send retains the queue and unfinished line",async run({failRoute,flow,page,button,rows,user}) {
    await flow("tasks");
    const box=page.getByLabel("Quick add",{exact:true});
    const route="**/api/database/records/tasks*";
    await page.route(route,r=>r.request().method()==="POST"
      ? failRoute(r, {status:400,json:{message:"Unavailable"}}) : r.fallback());
    try {
      for (const name of ["Old water","Old lunch","Old hat"]) {
        await box.fill(name);
        await box.press("Enter");
      }
      await box.fill("Old unfinished");
      await expect(button("Check")).toBeEnabled();
      await expireQuickAdd(page);
      await expect(box).toHaveValue("Old water");
      await expect(page.getByText("Waiting to save: Old lunch, Old hat")).toBeVisible();
      await expect(page.getByText(/Old unfinished/)).toBeVisible();
      await box.press("Enter");
      await expect(button("Check")).toBeEnabled();
      await expect(box).toHaveValue("Old unfinished");
    } finally { await page.unroute(route); }
    await button("Check").click();
    await expect.poll(async () => (await rows`select title from tasks where user_id=${user.id}
      and title like 'Old %' order by created_at`).map(r=>r.title)).toEqual(["Old water","Old lunch","Old hat"]);
    await expect(box).toHaveValue("Old unfinished");
    await box.fill("");
  }},

  {name:"twenty tasks without refocusing", async run({flow,page,rows,user,width}) {
    await flow("tasks");
    const box = page.getByLabel("Quick add",{exact:true});
    await box.focus();
    for (let i=1;i<=20;i++) {
      await page.keyboard.type("Quick mint "+width+" "+i);
      await page.keyboard.press("Enter");
      expect(await box.inputValue()).toBe("");
      await expect(box).toBeEnabled();
      await expect(box).toBeFocused();
    }
    await expect.poll(async () => (await rows`select title from tasks where user_id=${user.id} and title like 'Quick mint %'`).map(r=>r.title).sort(), {timeout:30000})
      .toEqual(Array.from({length:20},(_,i)=>"Quick mint "+width+" "+(i+1)).sort());
  }},
  {name:"reload keeps a pending task, queued task and unfinished line", async run({failRoute,flow,page,rows,user,button}) {
    await flow("tasks");
    const box = page.getByLabel("Quick add",{exact:true});
    const route = "**/api/database/records/tasks*";
    await page.route(route, r => r.request().method() === "POST"
      ? failRoute(r, {status:400,json:{message:"Unavailable"}}) : r.fallback());
    try {
      await box.fill("Pack water");
      await box.press("Enter");
      await page.keyboard.type("Pack lunch");
      await page.keyboard.press("Enter");
      await page.keyboard.type("Unfinished line");
      await expect(button("Check")).toBeEnabled();
      // The restored Check button can paint before the automatic receipt lookup.
      const refused = page.waitForResponse(response => response.status() === 400 &&
        response.request().method() === "POST" && response.url().includes("/api/database/records/tasks"));
      await page.reload();
      await refused;
      await expect(button("Check")).toBeEnabled();
      await expect(box).toHaveValue("Unfinished line");
    } finally { await page.unroute(route); }
    await button("Check").click();
    await expect.poll(async () => (await rows`select title from tasks where user_id=${user.id}
      and title in ('Pack water','Pack lunch','Unfinished line') order by title`).map(r=>r.title))
      .toEqual(["Pack lunch","Pack water"]);
    await expect(box).toHaveValue("Unfinished line");
    await box.fill("");
  }},
  {name:"Undo stays visible and Add task stays put", async run(w) {
    await task(w, "Plant mint");
    // Start beside the first box so the click itself requires no scrolling.
    const tick = w.page.locator("[data-task] input[type=checkbox]:not(:checked)").first();
    await tick.scrollIntoViewIfNeeded();
    const id = await tick.evaluate(el => el.closest("[data-task]")?.getAttribute("data-task"));
    const add = w.button("Add task");
    const y = await add.evaluate(el=>el.getBoundingClientRect().top);
    await tick.click();
    const undo = w.page.locator(".undo").getByRole("button",{name:"Undo",exact:true});
    await expect(undo).toBeEnabled();
    expect(await add.evaluate(el=>el.getBoundingClientRect().top)).toBeCloseTo(y,0);
    await w.page.locator("[data-task]").last().scrollIntoViewIfNeeded();
    await expect(undo).toBeInViewport();
    await undo.press("Enter");
    await expect(w.page.locator(`[data-task="${id}"] input`)).not.toBeChecked();
  }},
  {name:"task receipt stays on Tasks",async run(w) {
    await (await task(w, "Water mint")).click();
    await expect(w.page.locator(".undo").getByRole("button",{name:"Undo",exact:true})).toBeEnabled();
    await w.navigate("notes");
    await expect(w.page.locator(".undo")).toHaveCount(0);
  }},
  {name:"words open task on Today",async run(w) {
    await task(w, "Read garden notes");
    await w.flow("today");
    const name=w.page.locator(".today-name:visible").first();
    await name.click({timeout:4000});
    await expect(w.page.getByRole("dialog",{name:"Task details"})).toBeVisible();
  }},
  {name:"page draft receipt within one second",async run({flow,page,button}) {
    await flow("notes/new");
    await page.locator("input[name=title]").fill("Seed journal");
    await button("Start blank").click();
    await page.locator(".milkdown .ProseMirror").click();
    await page.keyboard.type("Mint");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Basil");
    await expect(page.getByText("Kept in this tab, not sent yet")).toBeVisible({timeout:1000});
    await button("Save page").click();
    await expect(page.getByText("Kept in this tab, not sent yet")).toHaveCount(0);
  }},
  {name:"contained overlap and next gap",async run(w) {
    let f=await event(w, true);
    await f("title").fill("Lunch");
    await f("startTime").fill("12:00");
    await f("endTime").fill("13:00");
    await w.button("Save").click();
    await expect(w.page.getByRole("dialog")).toHaveCount(0);
    f=await event(w, true);
    await f("startTime").fill("12:10");
    await f("endTime").fill("12:35");
    await expect(w.page.getByText(/25 minutes overlap with Lunch.*13:00/)).toBeVisible();
    await w.button("Save").click();
    await expect(w.page.getByRole("dialog")).toHaveCount(0);
  }},
  {name:"midnight is explicit",async run(w) {
    const f=await event(w);
    await f("startTime").fill("00:00");
    await expect(w.page.getByText("00:00 is midnight. Did you mean 12:00?")).toBeVisible();
  }},
  {name:"RTL time range",async run(w) {
    const f=await event(w);
    await f("title").fill("שלום 11:45-13:30");
    await expect(w.page.getByRole("dialog").getByLabel("Title",{exact:true})).toHaveValue("שלום \u206611:45-13:30\u2069");
  }},
  {name:"replace a dash inside a Hebrew title",async run(w) {
    const f=await event(w);
    await f("title").fill("פגישה 11:45-13:30 חשובה");
    const title=w.page.getByRole("dialog").getByLabel("Title",{exact:true});
    await title.evaluate((el: HTMLInputElement) => {
      const dash=el.value.indexOf("-");
      el.setSelectionRange(dash,dash+1);
    });
    await title.press("Backspace");
    await w.page.keyboard.insertText("–");
    await expect(title).toHaveValue("פגישה \u206611:45–13:30\u2069 חשובה");
  }},
  {name:"second habit shows immediately",async run({flow,page,button}) {
    await flow("habits");
    let staleReads = 0;
    for (const name of ["Mint","Basil"]) {
      await page.getByRole("button",{name:/^(New habit|\+ New)$/}).click();
      await page.getByRole("dialog").locator("input[name=name]").fill(name);
      if (name === "Basil") {
        const before = await page.evaluate(async () => (await fetch("/api/flow/habits", {
          method: "POST", headers: {"content-type":"application/json","x-tempo-session":"1"},
          body: JSON.stringify({op:"list"}),
        })).json());
        await page.route("**/api/flow/habits", async route => {
          if (route.request().postDataJSON().op !== "list" || staleReads) return route.fallback();
          staleReads++;
          await route.fulfill({json:before});
        });
      }
      await button("Add habit").click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.locator(".habit-peek h2")).toHaveText(name);
      await expect(page.locator(".habit-row").filter({hasText:name})).toBeVisible();
    }
    await page.unroute("**/api/flow/habits");
    expect(staleReads).toBe(1);
  }},
  {name:"three ticks become three reviewed tasks",async run({flow,page,button,rows,user}) {
    await flow("coach");
    const items=["Pack map","Pack tea","Pack hat","Leave bag"];
    await page.route("**/api/chat",route=>route.request().postDataJSON().op==="ask"
      ? route.fulfill({json:{text:"Packing",meta:{intensity:"fast"},artifact:{kind:"openui",program:'root = Checklist("Pack", '+JSON.stringify(items)+')',fallback:"Pack"}}})
      : route.fallback());
    try {
      await page.locator("[data-component=Composer] textarea").fill("Plan my walk");
      await button("Send").click();
      const card=page.locator("[data-component=ChatChecklist]");
      await expect(card).toBeVisible();
      for (let i=0;i<3;i++) await card.getByRole("checkbox").nth(i).click();
      await expect(button("Review 3 tasks")).toBeVisible();
      await button("Review 3 tasks").click();
      await button("Plan tasks").click();
      await expect(page.locator(".coach-task-review li p")).toHaveText(items.slice(0,3));
      await button("Accept and save").click();
      await expect(page.getByText("3 tasks saved.")).toBeVisible();
      const saved = await rows`select title from tasks where user_id=${user.id} and title in (${items[0]},${items[1]},${items[2]},${items[3]}) order by created_at`;
      expect(saved.map(row => row.title)).toEqual(items.slice(0,3));
    } finally { await page.unroute("**/api/chat"); }
  }},
  {name:"retry an answer after a failed notice read without accepting again",async run({flow,page,button}) {
    await flow("coach");
    const box = page.locator("[data-component=Composer] textarea");
    const message = "Which trail is shorter?";
    let attempts = 0;
    await page.route("**/api/chat",route => {
      if (route.request().postDataJSON().op !== "ask") return route.fallback();
      attempts++;
      return route.fulfill({json:attempts === 1 ? {error:"Unavailable",code:"provider"} : {text:"The shore path.",meta:{intensity:"fast"}}});
    });
    await box.fill(message);
    await button("Send").click();
    await expect(button("Try again")).toBeVisible();
    await expect(box).toHaveValue(message);
    await page.route("**/api/flow/coach",route=>route.fulfill({json:{}}),{times:1});
    await page.reload();
    await expect(page.getByText(/couldn’t confirm your choice/)).toBeVisible();
    await expect(button("Try again")).toBeVisible();
    await button("Try again").click();
    await expect(box).toHaveValue(message);
    await button("Send").click();
    await expect(page.getByText("The shore path.",{exact:true})).toBeVisible();
    expect(attempts).toBe(2);
    await page.unroute("**/api/chat");
  }}
];
