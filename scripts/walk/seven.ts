import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

async function picture({page, width}: AreaWalk, point: number) {
  await page.screenshot({path: `playwright-report/seven-${point}-${width}.png`});
}

export const seven: AreaStep[] = [
  {
    name: "Coach reviews a local deadline before saving",
    async run(w) {
      const {flow, page, button, rows, user} = w;
      await flow("chat");
      await page.locator("[data-component=Composer] textarea").fill("remind me tomorow at 10 to call the dentist");
      await button("Send").click();
      await button("Keep as a task").last().click();
      await button("Plan tasks").click();
      const review = page.locator(".coach-task-review");
      await expect(review).toBeVisible();
      await expect(page.getByText(/AM or PM/)).toBeVisible();
      await expect(button("Accept and save")).toBeDisabled();
      const composer = page.locator("[data-component=Composer] textarea");
      await expect(composer).toHaveValue("remind me tomorow at 10 to call the dentist");
      for (const words of ["Call Ann at 3:30", "tomorrow at 3 pick up Sam"]) {
        await composer.fill(words);
        await button("Plan tasks").click();
        await expect(page.getByText(/AM or PM/)).toBeVisible();
        await expect(button("Accept and save")).toBeDisabled();
        await expect(composer).toHaveValue(words);
      }
      await composer.fill("Call Ann on Friday about lunch");
      await button("Plan tasks").click();
      await expect(review.locator("p")).toHaveText("Call Ann about lunch");
      await expect(button("Accept and save")).toBeEnabled();
      await composer.fill("remind me tomorow at 10 a.m. to call the dentist");
      await button("Plan tasks").click();
      await picture(w, 1);
      const preview = await review.innerText();
      await button("Accept and save").click();
      await page.getByText("Action saved.").waitFor();
      const [saved] = await rows`select title,due_at from tasks where user_id=${user.id} and title like '%dentist%' order by created_at desc limit 1`;
      assert.equal(saved.title, "call the dentist");
      assert.match(preview, /tomorrow/i);
      assert.match(preview, /10:00/);
      const tomorrow = await page.evaluate(() => {
        const d = new Date();
        d.setDate(d.getDate()+1);
        d.setHours(10,0,0,0);
        return d.getTime();
      });
      assert.equal(Number(saved.due_at), tomorrow);
      await flow("today");
      await expect(page.locator(".today-task").filter({hasText: saved.title})).toHaveCount(0);
      await flow("plan");
      await expect(page.getByRole("heading", {name: "Top three"})).toBeVisible();
      await expect(page.locator(".plan-choice").filter({hasText: saved.title})).toHaveCount(0);
    },
  },
  {
    name: "continue the saved Coach chat after reloading",
    async run({flow, page, button}) {
      await flow("chat");
      await button("Continue last chat").click({timeout: 5000});
      await expect(page.locator('.tp-msg[data-role="user"]').last()).toContainText("call the dentist");
    },
  },
  {
    name: "sort keeps the original in Pages",
    async run({flow, page, button, rows, user}) {
      await flow("brain-dump");
      const original = Array.from({length: 10}, (_, i) => "Pack  folder " + i).join("\n");
      await page.getByLabel("What’s on your mind?").fill(original);
      await page.getByRole("checkbox", {name: "Also keep the original as a note"}).click();
      await button("Sort it for me").click();
      await expect(page.locator(".proposal-card").first()).toBeVisible({timeout:15000});
      assert.equal((await rows`select id from notes where user_id=${user.id} and body=${original}`).length, 1);
      await page.route("**/api/flow/capture", route => route.fulfill({status:503, json:{error:"unavailable"}}), {times:1});
      await button("Accept 10").click();
      await expect(page.locator("#flow-error")).toBeVisible();
      await expect(page.getByLabel("What’s on your mind?")).toHaveValue(original);
      assert.equal((await rows`select id from notes where user_id=${user.id} and body=${original}`).length, 1);
      await button("Accept 10").click();
      await expect.poll(async () => (await rows`select id from tasks where user_id=${user.id} and title like 'Pack%folder%'`).length, {timeout:30000}).toBe(10);
      assert.equal((await rows`select id from notes where user_id=${user.id} and body=${original}`).length, 1);
      await button("Open original in Pages").click();
      await expect(page).toHaveURL(/\/notes\//);
    },
  },
  {
    name: "task details start with the title and hide unused agents",
    async run(w) {
      await w.flow("tasks");
      await w.button("Studio 4").click();
      const dialog = w.page.getByRole("dialog");
      await expect(dialog.locator('input[name="title"]')).toBeVisible();
      await w.page.waitForLoadState("networkidle");
      await picture(w, 9);
      await expect(dialog.getByRole("heading", {name:"Agents"})).toHaveCount(0);
      await expect(dialog.locator('input[name="title"]')).toBeInViewport();
    },
  },
  {
    name: "open saved work from its task",
    async run({flow, button, page, rows, user}) {
      for (const [task, kind] of [["Studio 4", "call"], ["Studio 5", "email"]]) {
        await flow("tasks");
        await button(task).click();
        await button("Open " + kind + " in Pages").click({timeout:5000});
        await expect(page).toHaveURL(/\/notes\//);
        const id = new URL(page.url()).pathname.split("/").at(-1)!;
        const [note] = await rows`select body from notes where user_id=${user.id} and id=${id}`;
        assert(note.body.includes(kind === "call" ? "ביום שני" : "Paper & ink\nתודה"));
      }
    },
  },
  {
    name: "Undo stays visible on a scrolled task list",
    async run(w) {
      const {flow, rows, user, page, button} = w;
      await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        select ${user.id}, 'Packing '||n,'todo','medium',n,n from generate_series(1,30) n`;
      await flow("tasks");
      const last = page.locator(".tf button").filter({hasText:/^Packing \d+$/}).last();
      const title = await last.innerText();
      await last.click();
      await button("Drop task").click();
      const undo = page.locator(".undo").getByRole("button",{name:"Undo",exact:true});
      await expect(undo).toBeVisible();
      await expect(undo).toBeEnabled();
      await picture(w, 3);
      await expect(undo).toBeInViewport({ratio:1});
      await expect(page.locator(".undo output")).toContainText("Undo");
      await expect(undo).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(button(title)).toBeVisible();
    },
  },
  {
    name: "Today distinguishes choosing priorities from asking Coach",
    async run({flow, page}) {
      await flow("today");
      await expect(page.locator(".self-plan")).toContainText(/Coach/);
    },
  },
  {
    name: "long Today title expands without completing it",
    async run(w) {
      const {flow, rows, user, page} = w;
      const title = "Write the invitation and confirm which neighbours can bring chairs, tables and coloured paper for the party";
      await rows`update tasks set title=${title} where user_id=${user.id} and title='Studio 2'`;
      await flow("today");
      const name = page.locator(".today-name").filter({hasText:title}).first();
      await expect(name).toBeVisible();
      await picture(w, 8);
      assert(await name.evaluate(el => getComputedStyle(el).fontStyle === "normal" &&
        el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight)*2+1));
      const expand = name.locator("..").getByRole("button", { name: "Show full task name" });
      await expand.click();
      await expect(name.locator("..").getByRole("button", { name: "Collapse task name" })).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByRole("checkbox",{name:title})).not.toBeChecked();
      await name.click();
      await expect(page.getByRole("dialog", { name: "Task details" })).toBeVisible();
      await expect(page.locator('input[name="title"]')).toHaveValue(title);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("checkbox",{name:title})).not.toBeChecked();
    },
  },
  ...[
    ["Buy Monday morning dress"],
    ["Buy milk", "Call Ann at 3", "Call the bank yesterday list"],
  ].map((titles): AreaStep => ({
    name: "Coach keeps the words without a date for " + titles[0],
    async run({flow, page, button, rows, user}) {
      await flow("chat");
      await button("Draft an action").click();
      const composer = page.locator("[data-component=Composer] textarea");
      const draft = titles.join("\n");
      await composer.fill(draft);
      await button("Plan tasks").click();
      const save = button("Accept and save");
      await expect(save).toBeDisabled();
      await expect(composer).toHaveValue(draft);
      const keepWords = button("No date, keep my words");
      await expect(keepWords).toBeVisible();
      await keepWords.click({timeout: 5000});
      await expect(page.locator(".coach-task-review small")).toHaveText(
        titles.map(title => title === "Buy milk" ? /^Today/ : "No date")
      );
      await expect(page.locator(".coach-task-review p")).toHaveText(titles);
      await expect(composer).toHaveValue(draft);
      await expect(save).toBeEnabled();
      await save.click();
      await page.getByText("Action saved.").waitFor();
      for (const title of titles) {
        const tasks = await rows`select due_at, due_on from tasks
          where user_id=${user.id} and title=${title} and deleted_at is null`;
        assert.equal(tasks.length, 1, title);
        if (title === "Buy milk") {
          assert.ok(tasks[0].due_on, title);
        } else {
          assert.equal(tasks[0].due_at, null, title);
          assert.equal(tasks[0].due_on, null, title);
        }
      }
    },
  })),
];
