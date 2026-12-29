import assert from "node:assert/strict";
import { expect } from "@playwright/test";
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
    await flow("tasks");
    const count = async () => (await rows`select count(*) from tasks where user_id=${user.id}`)[0].count;
    const before = await count();
    await button("Empty my head").click();
    await page.getByLabel("Type or dictate your thoughts").fill(raw);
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
  async run({ flow, rows, user, page, button }) {
    await rows`insert into tasks(user_id,title,status,priority,time_estimate,description,created_at,updated_at)
      select ${user.id}, 'Studio '||n,'todo','high',1,'Bring paper',n,n from generate_series(1,6) n`;
    await flow("today");
    await button("Choose today’s tasks").click();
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
  name: "queue a saved task with notes and wake the server",
  async run({ flow, rows, user, page, button, tick, api }) {
    await flow("tasks");
    await button("Studio 2").click();
    await page.getByText("Remind me", { exact: true }).click();
    await expect(page.getByText(/Notifications off or unverified/)).toBeVisible();
    await button("Save reminder").click();
    await expect(page.getByText(/Saved for .* at 08:30/)).toBeVisible();
    await inspect(page, "reminder");
    const [job] = await rows`select id, due_at, body from coach_outreach where user_id=${user.id} and once_key like 'task:%'`;
    assert.equal(job.body, "Studio 2\nBring paper");
    await flow("tasks");
    const now = Number(job.due_at);
    assert.equal((await tick(now)).data.reach, "ok");
    const inbox = await api("reach", "inbox");
    assert(inbox.data.items.some((item: { id: string; body: string }) => item.id === job.id && item.body === job.body));
    await rows`update coach_outreach set due_at=1 where id=${job.id}`;
    await flow("tasks");
    await expect(page.getByText(/Missed or unopened reminder/)).toBeVisible();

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
      await expect(reminder.locator('a[href="tel:101"]')).toBeVisible();
      await expect(reminder.locator('a[href="tel:1201"]')).toBeVisible();
      await expect(button("Save reminder")).toHaveCount(0);
      await expect(reminder.getByText(/Show notes on this lock screen/)).toHaveCount(0);
    } finally {
      await rows`update tasks set description='Bring paper' where user_id=${user.id} and title='Studio 6'`;
      await rows`update outreach_settings set skips=0 where user_id=${user.id}`;
      await rows`update user_preferences set in_app_notifications=true where user_id=${user.id} and deleted_at is null`;
    }
  },
});

daily.push({
  name: "undo and drop through tomorrow and the coach",
  async run({ flow, rows, user, page, button, api }) {
    await flow("tasks");
    const drop = async () => {
      await button("Studio 3").click();
      await button("Drop task").click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect.poll(async () => (await rows`select deleted_at from tasks where user_id=${user.id} and title='Studio 3'`)[0].deleted_at).not.toBeNull();
      await expect(button("Studio 3")).toHaveCount(0);
    };
    await drop();
    await page.locator(".undo").getByRole("button", { name: "Undo" }).click();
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

daily.push({
  name: "read the call sheet and save its answer",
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
    await page.getByLabel("Answer", { exact: true }).fill("ביום שני");
    await inspect(page, "call");
    await button("Save call notes").click();
    await expect.poll(async () => (await rows`select id from notes where user_id=${user.id} and body like '%ביום שני%'`).length).toBe(1);
  },
});

daily.push({
  name: "edit mail without sending it",
  async run({ flow, rows, user, page, button }) {
    await flow("tasks");
    await button("Studio 5").click();
    await button("Draft an email").click();
    const draft = page.getByLabel("Email draft");
    await expect(draft).toHaveValue(/Bring paper/);
    const body = "Paper & ink\nתודה";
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
