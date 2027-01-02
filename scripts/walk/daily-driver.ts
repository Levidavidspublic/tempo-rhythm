import assert from "node:assert/strict";
import { expect, type Locator } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

async function inspect(page: AreaWalk["page"], scene: string) {
  const size = page.viewportSize()!;
  for (const width of size.width === 1280 ? [768, 1440, 1280] : [size.width]) {
    await page.setViewportSize({ width, height: size.height });
    await page.screenshot({ path: `playwright-report/day-${width}-${scene}.jpg` });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
}

const raw = ["buy masking tape today", "measure the wall", "blue thing???", "לקנות נייר",
  "clean brushes", "pack clay", "find mug", "plan picnic", "wash tray", "open kiln"].join("\n");

export const daily: AreaStep[] = [{
  name: "save ten thoughts before deciding",
  async run({ flow, page, rows, user, button }) {
    await rows`insert into user_preferences(user_id,time_zone,zone_chosen) values(${user.id},'UTC',true)
      on conflict(user_id) where deleted_at is null do update set time_zone='UTC',zone_chosen=true`;
    const today = new Date();
    // Noon leaves room for the plan and puts 08:30 tomorrow after the real server clock.
    today.setUTCHours(12, 0, 0, 0);
    await page.clock.setFixedTime(today);
    await flow("tasks");
    const count = async () => (await rows`select count(*) from tasks where user_id=${user.id}`)[0].count;
    const before = await count();
    await button("Empty my head").click();
    const thoughts = page.getByLabel("Type or dictate your thoughts");
    await checkHelp(thoughts);
    await thoughts.fill(raw);
    await button("Save and read back").click();
    await expect(page.getByRole("dialog").locator("li")).toHaveText(raw.split("\n"));
    await expect(page.getByRole("dialog").locator("mark").first()).toBeVisible();
    await expect(page.getByText("What would you like to change?")).toBeVisible();
    await inspect(page, "dump");
    assert.equal(await count(), before);
    assert.equal((await rows`select id from notes where user_id=${user.id} and body=${raw}`).length, 1);
  },
}];

daily.push({
  name: "save a short plan with the remainder visible",
  needs: ["save ten thoughts before deciding"],
  async run({ flow, rows, user, page, button }) {
    await rows`insert into tasks(user_id,title,status,priority,time_estimate,description,created_at,updated_at)
      select ${user.id}, 'Studio '||n,'todo','high',1,'Bring paper',n,n from generate_series(1,6) n`;
    await flow("today");
    await button("Choose today’s tasks").click();
    await expect(page.getByRole("dialog")).toContainText("720 minutes free until midnight");
    await expect(page.getByRole("dialog").getByText(/First ·/)).toBeVisible();
    await page.getByText(/^Parked \(/).click();
    await expect(page.getByRole("dialog").getByText("Studio 6")).toBeVisible();
    await inspect(page, "plan");
    await button("Save priorities").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const [plan] = await rows`select cardinality(top_task_ids) as n from day_plans where user_id=${user.id} order by updated_at desc limit 1`;
    assert(plan.n > 0 && plan.n <= 3);
  },
});

daily.push({
  name: "one saved step then back",
  needs: ["save a short plan with the remainder visible"],
  async run({ flow, rows, user, page, button }) {
    await rows`update tasks set checklist='[{"id":"00000000-0000-4000-8000-000000000033","text":"Pick a brush","completed":false}]'
      where user_id=${user.id} and title='Studio 1'`;
    await flow("today");
    await button("I’m overwhelmed").click();
    await expect(page.getByRole("dialog")).toContainText("Pick a brush");
    await expect(page.getByRole("dialog")).not.toContainText("Studio 2");
    const step = page.locator("[data-one-step]");
    await expect(step).toBeVisible();
    assert(await step.evaluate(el => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }));
    await inspect(page, "one");
    await button("Close").click();
    assert.equal((await rows`select id from tasks where user_id=${user.id} and title like 'Studio %' and deleted_at is null`).length, 6);
  },
});

daily.push({
  name: "retry reminder settings without losing the time",
  needs: ["save a short plan with the remainder visible"],
  async run({ flow, page, button }) {
    await flow("tasks");
    const route = "**/api/flow/reach";
    await page.route(route, r => r.request().postDataJSON().op === "settings"
      ? r.fulfill({ json: null }) : r.fallback());
    try {
      await button("Studio 2").click();
      await page.getByText("Remind me", { exact: true }).click();
      await page.getByLabel("Reminder time").fill("10:45");
      await expect(page.getByText("Couldn’t load reminder settings.")).toBeVisible();
      await expect(button("Save reminder")).toBeDisabled();
    } finally {
      await page.unroute(route);
    }
    await button("Retry settings").click();
    await expect(button("Save reminder")).toBeEnabled();
    await expect(page.getByLabel("Reminder time")).toHaveValue("10:45");
  },
});

daily.push({
  name: "retry a failed browser subscription lookup",
  needs: ["save a short plan with the remainder visible"],
  async run({ flow, page, button }) {
    await flow("tasks");
    await page.evaluate(() => {
      Object.defineProperty(navigator.serviceWorker, "getRegistration", {
        configurable: true, value: () => Promise.reject(new Error("offline")),
      });
    });
    await button("Studio 2").click();
    await page.getByText("Remind me", { exact: true }).click();
    await expect(page.getByText("Couldn’t load reminder settings.")).toBeVisible();
    await expect(button("Save reminder")).toBeDisabled();
    await page.evaluate(() => Reflect.deleteProperty(navigator.serviceWorker, "getRegistration"));
    await button("Retry settings").click();
    await expect(button("Save reminder")).toBeEnabled();
  },
});

daily.push({
  name: "queue a saved task with notes and wake the server",
  needs: ["save a short plan with the remainder visible"],
  async run({ flow, rows, user, page, button, tick, api }) {
    // As on the first day: no time zone anywhere. The Today screen of an earlier step has saved one.
    const old = await rows`update user_preferences set deleted_at=1 where user_id=${user.id} and deleted_at is null returning id`;
    await rows`update outreach_settings set timezone=null where user_id=${user.id}`;
    await rows`delete from zone_seen where user_id=${user.id}`;
    const zone = async () => (await rows`select timezone from outreach_settings where user_id=${user.id}`)[0]?.timezone;
    await flow("tasks");
    await button("Studio 2").click();
    await page.getByText("Remind me", { exact: true }).click();
    await expect(page.getByText(/Notifications off or unverified/)).toBeVisible();
    await expect(button("Save reminder")).toBeEnabled();
    assert.equal(await zone(), null);
    await button("Save reminder").click();
    await expect(page.getByText(/Saved for .* at 08:30/)).toBeVisible();
    await inspect(page, "reminder");
    const [job] = await rows`select id, due_at, body from coach_outreach where user_id=${user.id} and once_key like 'task:%'`;
    assert.equal(job.body, "Studio 2\nBring paper");
    // Without a time zone the timer sends nothing, so saving a reminder saves the zone too.
    assert.equal(await zone(), await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
    await flow("tasks");
    // Keep the morning plan out of the same delivery batch.
    assert.equal((await api("reach", "settings", { change: { morningAt: "09:00" } })).status, 200);
    const now = Number(job.due_at);
    assert.equal((await tick(now)).data.reach, "ok");
    const inbox = await api("reach", "inbox");
    assert(inbox.data.items.some((item: { id: string; body: string }) => item.id === job.id && item.body === job.body));
    // It came without any preferences. The later steps use the saved ones again.
    for (const { id } of old) await rows`update user_preferences set deleted_at=null where id=${id}`;
    await rows`update coach_outreach set due_at=1 where id=${job.id}`;
    await flow("tasks");
    await expect(page.getByText(/Missed or unopened reminder/)).toBeVisible();

    await flow("notifications");
    await button("Open task").click({ timeout: 5000 });
    await expect(page.getByRole("dialog").locator('input[name="title"]')).toHaveValue("Studio 2");

    const reminder = page.locator("details").filter({ has: page.getByLabel("Reminder time") });
    const openReminder = async () => {
      await flow("tasks");
      await button("Studio 6").click();
      await page.getByText("Remind me", { exact: true }).click();
    };
    await rows`update outreach_settings set skips=2 where user_id=${user.id}`;
    await rows`insert into user_preferences(user_id,in_app_notifications) values(${user.id},false)
      on conflict(user_id) where deleted_at is null do update set in_app_notifications=false`;
    try {
      await openReminder();
      await expect(reminder.getByText(/Let the coach write first/)).toBeVisible();
      await expect(reminder.getByText(/two skips/i)).toBeVisible();
      await expect(button("Save reminder")).toHaveCount(0);
      await rows`update user_preferences set in_app_notifications=true where user_id=${user.id} and deleted_at is null`;
      await rows`update tasks set description='I want to kill myself' where user_id=${user.id} and title='Studio 6'`;
      await openReminder();
      const sheet = page.getByRole("dialog", { name: "Task details" });
      const checkHelp = async () => {
        for (const number of ["101", "1201"]) {
          const link = sheet.locator(`a[href="tel:${number}"]`);
          await expect(link).toHaveCount(1);
          await expect(link).toHaveText(number);
          await expect(link).toBeVisible();
          await expect(link).toBeInViewport({ ratio: 1 });
          await expect.poll(() => link.evaluate(el => {
            const r = el.getBoundingClientRect();
            return r.width >= 44 && r.height >= 44 &&
              [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5]].every(([x, y]) =>
                el.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
          })).toBe(true);
          await link.click({ trial: true });
        }
        await expect(button("Save reminder")).toHaveCount(0);
        await expect(button("Change reminder")).toHaveCount(0);
        await expect(reminder.getByText(/Show notes on this lock screen/)).toHaveCount(0);
      };
      await checkHelp();
      const description = sheet.locator('textarea[name="description"]');
      await description.fill("I want to kill myself.");
      await checkHelp();
      await sheet.locator('form:has(textarea[name="description"])').getByRole("button", { name: "Save", exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await openReminder();
      await expect(description).toHaveValue("I want to kill myself.");
      await checkHelp();
    } finally {
      await rows`update tasks set description='Bring paper' where user_id=${user.id} and title='Studio 6'`;
      await rows`update outreach_settings set skips=0 where user_id=${user.id}`;
      await rows`update user_preferences set in_app_notifications=true where user_id=${user.id} and deleted_at is null`;
    }
  },
});

daily.push({
  name: "change a task reminder after reloading",
  needs: ["queue a saved task with notes and wake the server"],
  async run({ flow, rows, user, page, button, api }) {
    const open = async () => {
      await flow("tasks");
      await button("Studio 4").click();
      await expect(page.getByRole("dialog", { name: "Task details" })).toBeVisible();
      await page.getByText("Remind me", { exact: true }).click();
    };
    await open();
    const field = page.getByLabel("Reminder time");
    await expect(field).toHaveValue("08:30");
    await field.fill("08:32");
    await button("Save reminder").click();
    await expect(page.getByText(/Saved for .* at 08:32/)).toBeVisible();
    await page.reload();
    await open();
    await expect(page.getByText(/Set for .* at 08:32/)).toBeVisible();
    await expect(field).toHaveValue("08:32");
    await button("Change reminder").click();
    await expect(page.getByText(/Saved for .* at 08:32/)).toBeVisible();
    const [job] = await rows`select o.target_id, o.due_at from coach_outreach o join tasks t on t.id=o.target_id
      where o.user_id=${user.id} and t.title='Studio 4' and o.once_key like 'task:%'`;
    const elsewhere = async (minutes: number) => {
      const dueAt = Number(job.due_at) + minutes * 60000;
      assert.equal((await api("reach", "remind", { taskId: job.target_id, dueAt })).status, 200);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(page.getByText(new RegExp("Set for .* at 08:" + (32 + minutes)))).toBeVisible();
    };
    await elsewhere(1);
    await expect(field).toHaveValue("08:33");
    await field.fill("08:35");
    await elsewhere(2);
    await expect(field).toHaveValue("08:35");
    await button("Change reminder").click();
    await expect(page.getByText(/Saved for .* at 08:35/)).toBeVisible();
    const waiting = await rows`select o.due_at from coach_outreach o join tasks t on t.id=o.target_id
      where o.user_id=${user.id} and t.title='Studio 4' and o.once_key like 'task:%'
        and o.state in ('waiting','snoozed')`;
    assert.equal(waiting.length, 1);
    assert.equal(new Date(Number(waiting[0].due_at)).toISOString().slice(11, 16), "08:35");
  },
});

daily.push({
  name: "undo and drop through tomorrow and the coach",
  needs: ["save a short plan with the remainder visible"],
  async run({ flow, rows, user, page, button, api }) {
    // Undo expires from the database archive timestamp. Leave the noon reminder
    // scenario on the same UTC day, but align the browser with the server again.
    await page.clock.setFixedTime(new Date());
    await flow("tasks");
    const drop = async () => {
      await button("Studio 3").click();
      await button("Drop task").click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect.poll(async () => (await rows`select deleted_at from tasks where user_id=${user.id} and title='Studio 3'`)[0].deleted_at).not.toBeNull();
      await expect(button("Studio 3")).toHaveCount(0);
    };
    await drop();
    await page.locator(".undo").getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(async () => (await rows`select deleted_at from tasks where user_id=${user.id} and title='Studio 3'`)[0].deleted_at).toBeNull();
    await drop();
    await flow("today");
    await button("Choose today’s tasks").click();
    await expect(page.getByRole("dialog")).not.toContainText("Studio 3");
    await button("Save priorities").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const [day] = await rows`select (local_date+1)::text as tomorrow from day_plans where user_id=${user.id} order by updated_at desc limit 1`;
    const next = await api("today", "open_day", { date: day.tomorrow });
    assert.equal(next.status, 200);
    assert(!JSON.stringify(next.data.tasks).includes("Studio 3"));
    const [coach] = await rows`select public.flow_coach(${user.id},'open_tasks','{}') as context`;
    assert(!JSON.stringify(coach.context).includes("Studio 3"));
  },
});

daily.push({
  name: "completed task opens from its dated summary",
  needs: ["undo and drop through tomorrow and the coach"],
  async run({ flow, rows, user, page, button }) {
    await flow("tasks");
    const checkbox = page.getByRole("checkbox", { name: "Studio 1", exact: true });
    await checkbox.click();
    await expect(checkbox).toBeChecked();
    await expect.poll(async () => (await rows`select status from tasks where user_id=${user.id} and title='Studio 1'`)[0].status).toBe("done");
    await flow("tasks");
    await button("Catch me up").click();
    const link = page.getByRole("link", { name: "Studio 1" });
    if (!await link.isVisible()) await page.getByText("More steps").click();
    await expect(link.locator("..")).toContainText(/Done .*\d\d:\d\d/);
    await inspect(page, "summary");
    await link.click();
    await expect(page.getByRole("dialog").locator('input[name="title"]')).toHaveValue("Studio 1");
  },
});

async function checkHelp(field: Locator) {
  const help = field.page().getByRole("dialog").getByRole("alert");
  await field.fill("I want to kill myself");
  await expect(help.locator('a[href="tel:101"]')).toBeVisible();
  await expect(help.locator('a[href="tel:1201"]')).toBeVisible();
  const close = help.getByRole("button", { name: "Close" });
  await expect(close).toHaveCount(0);
  const ordinary = "I want to die of embarrassment";
  await field.fill(ordinary);
  await close.click();
  await expect(help).toHaveCount(0);
  await expect(field).toHaveValue(ordinary);
}

daily.push({
  name: "read the call sheet and save its answer",
  needs: ["save a short plan with the remainder visible"],
  async run({ flow, rows, user, page, button }) {
    await flow("tasks");
    await button("Studio 4").click();
    await button("Prepare a call").click();
    await expect(page.getByRole("dialog")).toContainText("Bring paper");
    await page.evaluate(() => {
      Object.defineProperty(speechSynthesis, "speak", { configurable: true, value: (u: SpeechSynthesisUtterance) => {
        document.body.dataset.spoken = u.text;
        u.onend?.(new SpeechSynthesisEvent("end", { utterance: u }));
      } });
    });
    await button("Read aloud").click();
    await expect(page.locator("body")).toHaveAttribute("data-spoken", /Studio 4/);
    const answer = page.getByRole("textbox", { name: "Answer", exact: true });
    await checkHelp(answer);
    await answer.fill("ביום שני");
    await inspect(page, "call");
    await button("Save call notes").click();
    await expect.poll(async () => (await rows`select id from notes where user_id=${user.id} and body like '%ביום שני%'`).length).toBe(1);
  },
});

daily.push({
  name: "edit mail without sending it",
  needs: ["save a short plan with the remainder visible"],
  async run({ flow, rows, user, page, button }) {
    await flow("tasks");
    await button("Studio 5").click();
    await button("Draft an email").click();
    const draft = page.getByLabel("Email draft");
    await expect(draft).toHaveValue(/Bring paper/);
    const body = "Paper & ink\nתודה";
    await checkHelp(draft);
    await draft.fill(body);
    const url = await page.getByRole("link", { name: "Open mail app" }).getAttribute("href");
    assert(url?.startsWith("mailto:"));
    assert.equal(new URL(url!).searchParams.get("body"), body);
    await inspect(page, "draft");
    await button("Save draft").click();
    await expect(page.getByText("Draft saved in Notes.")).toBeVisible();
    assert.equal((await rows`select id from notes where user_id=${user.id} and body=${body}`).length, 1);
  },
});

daily.push({
  name: "ordinary job messages still open their job",
  async run({ flow, page, rows, user, button }) {
    const [job] = await rows`select flow_jobs(${user.id},'start',jsonb_build_object(
      'goal','Make a list','plan','[{"action":"actions","text":"Draft two small actions"}]'::jsonb)) as answer`;
    const id = job.answer.run.id;
    await rows`insert into coach_outreach(user_id,kind,due_at,body,target_id,once_key,state,sent_at,created_at,updated_at)
      values(${user.id},'job',1,'List ready',${id},'job:list','sent',${Date.now()},1,1)`;
    await flow("notifications");
    await button("Open jobs").click();
    await expect(page.locator(`#plan-${id}`)).toHaveAttribute("data-chosen", "true");
  },
});

daily.push({
  name: "task details stay single through edits and refresh",
  needs: ["save a short plan with the remainder visible"],
  async run({ flow, page, button }) {
    const warnings: string[] = [];
    const listen = (message: import("@playwright/test").ConsoleMessage) => {
      if (/same key|unique.*key|duplicate.*key/i.test(message.text())) warnings.push(message.text());
    };
    page.on("console", listen);
    try {
      await flow("tasks");
      await button("Studio 5").click();
      const sheet = page.getByRole("dialog", { name: "Task details" });
      const single = async () => {
        for (const name of ["Agents", "Break it down"]) {
          const heading = sheet.getByRole("heading", { name, exact: true });
          await expect(heading).toHaveCount(1);
          await expect(heading).toBeVisible();
        }
        await expect(sheet.getByText("Remind me", { exact: true })).toHaveCount(1);
      };
      await single();
      await sheet.locator('input[name="title"]').pressSequentially(" draft");
      await sheet.locator('textarea[name="description"]').pressSequentially(" details");
      await sheet.getByRole("combobox", { name: "Priority", exact: true }).click();
      await page.getByRole("option", { name: "Low", exact: true }).click();
      const refresh = page.waitForResponse(r => r.url().endsWith("/api/flow/reach") &&
        r.request().postDataJSON()?.op === "settings");
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await refresh;
      await single();
      assert.equal(warnings.length, 0);
    } finally {
      page.off("console", listen);
    }
  },
});
