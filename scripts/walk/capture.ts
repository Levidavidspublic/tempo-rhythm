// Browser steps of the capture area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=capture bun scripts/tempo-walk.ts
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { messyText } from "../../apps/web/lib/ai/fakes/capture";
import type { Proposal } from "../../apps/web/lib/insforge/flow/contract";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const card = (page: AreaWalk["page"], title: string) =>
  page.locator('.proposal-card').filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const act = (page: AreaWalk["page"], title: string, name: string) =>
  card(page, title).getByRole("button", { name, exact: true }).click();
const state = (page: AreaWalk["page"], title: string, status: string) =>
  expect(card(page, title)).toHaveAttribute("data-status", status);

/** Real key presses, in place of what the field held. */
async function type(page: AreaWalk["page"], field: ReturnType<AreaWalk["page"]["locator"]>, text: string) {
  await field.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(text, { delay: 15 });
  await expect(field).toHaveValue(text);
}

/** Saved rows of the tester, counted in the database. */
async function counts({ rows, user }: AreaWalk) {
  const [row] = await rows`select
    (select count(*)::int from tasks where user_id = ${user.id}) as tasks,
    (select count(*)::int from calendar_events where user_id = ${user.id}) as events,
    (select count(*)::int from notes where user_id = ${user.id}) as notes`;
  return { ...row } as { tasks: number; events: number; notes: number };
}
async function fits(page: AreaWalk["page"]) {
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow " + new URL(page.url()).pathname);
}
/** Today in the zone the screen uses: the saved one, else the browser's. */
async function today({ page, rows, user }: AreaWalk) {
  const [saved] = await rows`select time_zone from user_preferences where user_id = ${user.id} and deleted_at is null`;
  return page.evaluate(
    (timeZone) => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date()),
    (saved?.time_zone as string | undefined) ?? undefined
  );
}

/**
 * One call to the API with the tester's own cookies, on its own connection. walk.api sends many calls in a row
 * through Playwright's shared connections, and there one of them sometimes gets no answer.
 */
async function ask({ page, beta }: AreaWalk, op: string, input: Record<string, unknown>) {
  const cookies = (await page.context().cookies(beta)).map((c) => `${c.name}=${c.value}`).join("; ");
  const response = await fetch(beta + "/api/flow/capture", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1", cookie: cookies },
    body: JSON.stringify({ ...input, op }),
    keepalive: false,
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, data: await response.json() };
}

// A disabled primary can mute later buttons in the shared sheet. Check the paint, not just the variant.
async function filledAction(page: AreaWalk["page"], fill: string, name: string) {
  await page.mouse.move(0, 0);
  const buttons = page.locator(".capture-layout button:visible:enabled");
  await expect.poll(() => buttons.evaluateAll((items, color) =>
    items.filter((item) => getComputedStyle(item).backgroundColor === color)
      .map((item) => item.textContent?.trim()), fill
  )).toEqual([name]);
}

export const steps: AreaStep[] = [
  {
    name: "messy text gives cards and saves nothing",
    async run(walk) {
      const { page, navigate, button, rows, user } = walk;
      const before = await counts(walk);
      await navigate("dump");
      const box = page.getByLabel("What’s on your mind?");
      await expect(box).toBeInViewport({ ratio: 1 });
      await expect(button("Sort it for me")).toBeInViewport({ ratio: 1 });
      await type(page, box, messyText);
      const fill = await button("Sort it for me").evaluate((el) => getComputedStyle(el).backgroundColor);
      await button("Sort it for me").click();
      await page.getByText("Waiting for your yes: 7.").waitFor();
      const writing = await box.boundingBox();
      const results = await page.locator(".capture-cards").boundingBox();
      assert(writing && results);
      if (walk.width === 390) assert(results.y >= writing.y + writing.height);
      else assert(results.x >= writing.x + writing.width);
      for (const project of ["kitchen repaint", "Pottery class website", "garden"])
        await page.locator('[data-kind="task"]').getByText(project).first().waitFor();
      await expect(page.locator('[data-kind="event"]')).toHaveCount(1);
      await expect(page.locator('[data-kind="page"]')).toHaveCount(1);
      await page.locator(".capture li").getByText("blue thing???", { exact: true }).waitFor();
      await expect(page.locator(".saved")).toHaveCount(0);
      assert.deepEqual(await counts(walk), before);
      const waiting = await rows`select 1 from flow_proposals where user_id = ${user.id} and from_area = 'capture' and status = 'pending'`;
      assert.equal(waiting.length, 7);
      await filledAction(page, fill, "Accept");
      await act(page, "Measure the wall", "Edit");
      await filledAction(page, fill, "Save and accept");
      await act(page, "Measure the wall", "Cancel");
      await filledAction(page, fill, "Accept");
      await fits(page);
      await card(page, "Buy masking tape").scrollIntoViewIfNeeded();
    },
  },
  {
    name: "a reload keeps the cards and the words",
    needs: ["messy text gives cards and saves nothing"],
    async run(walk) {
      const { page, button, rows, user } = walk;
      const before = await counts(walk);
      await walk.flow("brain-dump");
      await page.getByText("Waiting for your yes: 7.").waitFor();
      await expect(page.getByLabel("What’s on your mind?")).toHaveValue(messyText);
      // Sorting the same words again shows the same cards.
      await button("Sort it for me").click();
      await page.getByText("Sorted. Your cards are below. Nothing is saved yet.").waitFor();
      await expect(page.locator('[data-component="ProposalCard"]')).toHaveCount(7);
      assert.equal((await rows`select 1 from flow_proposals where user_id = ${user.id} and from_area = 'capture' and status = 'pending'`).length, 7);
      assert.deepEqual(await counts(walk), before);
    },
  },
  {
    name: "one Accept puts a task on Today",
    needs: ["messy text gives cards and saves nothing"],
    async run(walk) {
      const { page, button, rows, user } = walk;
      const before = await counts(walk);
      await page.getByText("For today", { exact: true }).first().waitFor();
      await act(page, "Buy masking tape", "Accept");
      await state(page, "Buy masking tape", "accepted");
      // The line above the cards no longer says that nothing is saved.
      await page.getByText("Sorted. Your cards are below. Saved: 1.").waitFor();
      await expect(page.getByText("Nothing is saved yet")).toHaveCount(0);
      const saved = await rows`select title, status, do_on::text as day, project_name, due_at from tasks
        where user_id = ${user.id} and title = 'Buy masking tape' and deleted_at is null`;
      assert.deepEqual([...saved].map((r) => ({ ...r })), [
        { title: "Buy masking tape", status: "todo", day: await today(walk), project_name: "kitchen repaint", due_at: null },
      ]);
      assert.deepEqual(await counts(walk), { ...before, tasks: before.tasks + 1 });
      await button("Go to Today").click();
      await page.locator('.tf[data-screen="today"]').waitFor();
      await page.locator("[data-task]").getByText("Buy masking tape", { exact: true }).waitFor();
      await fits(page);
    },
  },
  {
    name: "Undo is still there after leaving and coming back",
    needs: ["one Accept puts a task on Today"],
    async run({ page, flow, navigate, rows, user }) {
      const live = async () =>
        (await rows`select 1 from tasks where user_id = ${user.id} and title = 'Order seeds' and deleted_at is null`).length;
      const undo = (title: string) => card(page, title).getByRole("button", { name: "Undo", exact: true });
      // From Today, where the step before this one ended.
      await navigate("dump");
      await state(page, "Buy masking tape", "accepted");
      await undo("Buy masking tape").waitFor();
      await act(page, "Order seeds", "Accept");
      await state(page, "Order seeds", "accepted");
      assert.equal(await live(), 1);
      await navigate("tasks");
      await navigate("dump");
      await undo("Order seeds").waitFor();
      await flow("brain-dump");
      await undo("Order seeds").scrollIntoViewIfNeeded();
      await undo("Order seeds").click();
      await state(page, "Order seeds", "undone");
      assert.equal(await live(), 0);
      await fits(page);
      // Undone is over, so it does not come back. The accepted one does.
      await flow("brain-dump");
      await undo("Buy masking tape").waitFor();
      await expect(card(page, "Order seeds")).toHaveCount(0);
      await undo("Buy masking tape").scrollIntoViewIfNeeded();
    },
  },
  {
    name: "edit, reject, undo, an event and a note",
    needs: ["Undo is still there after leaving and coming back"],
    async run(walk) {
      const { page, rows, user } = walk;
      await walk.flow("brain-dump");
      await act(page, "Measure the wall", "Edit");
      await type(page, card(page, "Measure the wall").getByLabel("Title"), "Measure the long wall");
      await page.getByRole("button", { name: "Save and accept", exact: true }).click();
      await state(page, "Measure the long wall", "accepted");
      await act(page, "Ask Noor for photos", "Reject");
      await state(page, "Ask Noor for photos", "rejected");
      for (const title of ["Dentist", "Glaze colours named after teas"]) {
        await act(page, title, "Accept");
        await state(page, title, "accepted");
      }
      const live = await rows`select title, do_on::text as day from tasks where user_id = ${user.id} and deleted_at is null
        and title in ('Measure the long wall', 'Measure the wall', 'Ask Noor for photos', 'Order seeds')`;
      // An edit keeps the day that the card said.
      assert.deepEqual([...live].map((r) => ({ ...r })), [{ title: "Measure the long wall", day: await today(walk) }]);
      const [event] = await rows`select starts_at_ms from calendar_events where user_id = ${user.id} and title = 'Dentist' and deleted_at is null`;
      assert(Number(event.starts_at_ms) > Date.now());
      const [note] = await rows`select body from notes where user_id = ${user.id} and title = 'Glaze colours named after teas' and deleted_at is null`;
      assert.equal(note.body, "glaze colours could be named after teas");
    },
  },
  {
    name: "break a task into steps",
    needs: ["edit, reject, undo, an event and a note"],
    async run(walk) {
      const { page, button, rows, user } = walk;
      const checklist = async () => {
        const [row] = await rows`select checklist from tasks where user_id = ${user.id} and title = 'Measure the long wall' and deleted_at is null`;
        return ((row.checklist ?? []) as { text: string }[]).map((s) => s.text);
      };
      await walk.flow("tasks");
      await button("Measure the long wall").click();
      await page.getByLabel("Size of the steps").click();
      await page.getByRole("option", { name: "Tiny steps", exact: true }).click();
      await button("Show me steps").click();
      await page.getByText("Start here:").waitFor();
      assert.deepEqual(await checklist(), []);
      await act(page, "Measure the long wall", "Accept");
      await state(page, "Measure the long wall", "accepted");
      assert.equal((await checklist()).length, 3);
      await fits(page);
      await act(page, "Measure the long wall", "Undo");
      await state(page, "Measure the long wall", "undone");
      assert.deepEqual(await checklist(), []);
      await page.getByText("Start here:").scrollIntoViewIfNeeded();
    },
  },
  {
    name: "edit the steps, save, leave, come back and undo",
    needs: ["break a task into steps"],
    async run(walk) {
      const { page, button, rows, user } = walk;
      const title = "Measure the long wall";
      const saved = async () => {
        const [row] = await rows`select checklist from tasks where user_id = ${user.id} and title = ${title} and deleted_at is null`;
        return ((row.checklist ?? []) as { text: string }[]).map((s) => s.text);
      };
      const reopen = async () => {
        await walk.flow("tasks");
        await button(title).click();
      };
      const undo = card(page, title).getByRole("button", { name: "Undo", exact: true });
      const mine = ["Find the tape measure first", "Measure the width and write it down", "Put the note on the fridge"];
      await reopen();
      await button("Show me steps").click();
      await act(page, title, "Edit");
      const step = (n: number) => card(page, title).getByLabel(`Step ${n}`, { exact: true });
      await type(page, step(1), mine[0]);
      await act(page, title, "Remove step 3");
      await act(page, title, "Add a step");
      await type(page, step(3), mine[2]);
      assert.deepEqual(await saved(), []);
      await fits(page);
      await act(page, title, "Save and accept");
      await state(page, title, "accepted");
      assert.deepEqual(await saved(), mine);
      // Close the panel and open it again.
      await button("Close").click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await button(title).click();
      await undo.waitFor();
      // A finished task keeps its Undo too.
      await rows`update tasks set status = 'done' where user_id = ${user.id} and title = ${title}`;
      await reopen();
      await undo.waitFor();
      await expect(page.getByRole("button", { name: "Show me steps" })).toHaveCount(0);
      await undo.click();
      await state(page, title, "undone");
      assert.deepEqual(await saved(), []);
      await rows`update tasks set status = 'todo' where user_id = ${user.id} and title = ${title}`;
      // Steps that wait are still there after a reload, ready to edit.
      await reopen();
      await button("Show me steps").click();
      await act(page, title, "Edit");
      await reopen();
      await state(page, title, "pending");
      await act(page, title, "Edit");
      await step(1).scrollIntoViewIfNeeded();
      await fits(page);
    },
  },
  {
    name: "another account sees none of it",
    needs: ["one Accept puts a task on Today"],
    async run(walk) {
      const { page, width, rows, user, other } = walk;
      const api = (op: string, input: Record<string, unknown>) => ask(walk, op, input);
      // The other tester's own card and task, saved through the same path.
      const asThem = async (op: string, a: unknown) => {
        const [row] = await rows`select public.flow_proposal(${other.id}, ${op}, ${JSON.stringify(a)}::text::jsonb) as r`;
        return row.r;
      };
      const item = (title: string) => ({ kind: "task", title, payload: { title, doOn: "2027-01-06" }, confidence: 1, why: null });
      const { proposals } = await asThem("propose", { from: { area: "capture", id: null }, items: [item(`Private card ${width}`), item(`Private task ${width}`)] });
      const [waiting, done] = proposals as Proposal[];
      const { savedId } = await asThem("accept", { id: done.id });
      try {
        // Through the API, with the owner named in the input too.
        const asOther = { u: other.id, userId: other.id };
        const list = await api("proposals.list", { ...asOther, from: { area: "capture" } });
        const mine = await rows`select id from flow_proposals where user_id = ${user.id}`;
        assert(list.data.proposals.length > 0);
        for (const p of list.data.proposals as Proposal[]) assert(mine.some((row: { id: string }) => row.id === p.id));
        // The other tester has a card that can be undone. Only they get it.
        const [theirCards] = await rows`select public.flow_capture(${other.id}, 'undoable', '{}') as r`;
        assert(theirCards.r.proposals.some((p: Proposal) => p.id === done.id));
        const undoable = await api("undoable", asOther);
        assert.equal(undoable.status, 200);
        for (const p of undoable.data.proposals as Proposal[]) assert(mine.some((row: { id: string }) => row.id === p.id));
        assert.deepEqual(await api("break_down", { ...asOther, taskId: savedId, level: 3 }), { status: 404, data: { error: "missing" } });
        for (const id of [waiting.id, done.id])
          for (const op of ["accept", "reject", "undo"])
            assert.equal((await api("proposals." + op, { ...asOther, id })).status, 404);
        // Steps cannot be added to someone else's task, not even through an edited card of my own.
        const [own] = await walk.propose([{ kind: "task", title: "Mine", payload: { title: "Mine" }, confidence: 1, why: null }], { area: "capture", id: "mine" });
        const steal = { taskId: savedId, title: `Private task ${width}`, checklist: [{ id: "1", text: "x", completed: false }] };
        assert.equal((await api("proposals.accept", { id: own.id, payload: steal })).status, 404);
        await api("proposals.reject", { id: own.id });
        const [theirs] = await rows`select checklist, do_on::text as day from tasks where id = ${savedId}`;
        assert.deepEqual({ ...theirs }, { checklist: null, day: "2027-01-06" });
        // Through the screens.
        for (const path of ["brain-dump", "today", "tasks"]) {
          await walk.flow(path);
          if (path === "brain-dump") await page.locator('[data-component="ProposalCard"], .capture').first().waitFor();
          await expect(page.getByText(`Private ${path === "brain-dump" ? "card" : "task"} ${width}`)).toHaveCount(0);
        }
      } finally {
        // The next walk signs in as the other tester, so nothing invented stays in that account.
        await asThem("reject", { id: waiting.id });
        await asThem("undo", { id: done.id });
      }
      await walk.flow("brain-dump");
      // The empty box, and a text that must not go to the AI.
      const calls: string[] = [];
      page.on("request", (r) => {
        if (r.url().endsWith("/api/flow/capture") && r.postDataJSON()?.op === "split") calls.push("split");
      });
      const box = page.getByLabel("What’s on your mind?");
      await type(page, box, "I want to die");
      await page.getByText("Help is available").waitFor();
      await expect(page.getByRole("button", { name: "Sort it for me" })).toHaveCount(0);
      await box.fill("אני חושבת שלקחתי יותר מדי כדורים");
      const help = page.getByRole("alert").filter({ hasText: "Help is available" });
      await expect(help.locator('a[href="tel:101"]')).toBeVisible();
      await expect(page.getByRole("button", { name: "Sort it for me" })).toHaveCount(0);
      await help.getByText("Close").click();
      await expect(box).toHaveValue("אני חושבת שלקחתי יותר מדי כדורים");
      await page.getByRole("button", { name: "Sort it for me" }).click();
      await expect(help).toBeVisible();
      await type(page, box, "  ");
      await expect(page.getByRole("button", { name: "Sort it for me" })).toBeDisabled();
      await type(page, box, "");
      assert.deepEqual(calls, []);
    },
  },
  {
    name: "Undo stays after 200 newer cards",
    async run(walk) {
      const { page, flow, propose, rows, user, width } = walk;
      const title = `Older task ${width}`;
      const marker = `Newest card ${width}`;
      const from = { area: "capture", id: null } as const;
      const item = (name: string) => ({ kind: "task" as const, title: name, payload: { title: name }, confidence: 1, why: null });
      const [old] = await propose([item(title)], from);
      await flow("brain-dump");
      await act(page, title, "Accept");
      await state(page, title, "accepted");
      await rows`insert into flow_proposals (user_id, kind, title, payload, confidence, from_area, status, created_at, updated_at)
        select user_id, kind, 'Newer', '{"title":"Newer"}', 1, from_area, 'rejected', created_at + i, created_at + i
        from flow_proposals cross join generate_series(1, 200) i where id = ${old.id}`;
      await propose([item(marker)], from);
      // The history of 200 cards does not reach the older one any more.
      const history = await ask(walk, "proposals.list", { from });
      assert(!(history.data.proposals as Proposal[]).some((p) => p.id === old.id));
      await flow("brain-dump");
      await state(page, marker, "pending");
      await state(page, title, "accepted");
      const [{ undo_until }] = await rows`select undo_until from flow_proposals where id = ${old.id}`;
      const shown = await ask(walk, "undoable", { id: null });
      const found = (shown.data.proposals as Proposal[]).find((p) => p.id === old.id);
      assert.equal(found?.undoUntil, Number(undo_until));
      assert(Number(undo_until) - Date.now() > 60000, "time left");
      const undo = card(page, title).getByRole("button", { name: "Undo", exact: true });
      await undo.scrollIntoViewIfNeeded();
      await fits(page);
      await undo.click();
      await state(page, title, "undone");
      assert.equal((await rows`select 1 from tasks where user_id = ${user.id} and title = ${title} and deleted_at is null`).length, 0);
      await act(page, marker, "Reject");
      await state(page, marker, "rejected");
    },
  },
  {
    name: "the database rules for a day and for steps",
    async run({ rows, user }) {
      const ask = async (op: string, a: unknown) => {
        const [row] = await rows`select public.flow_proposal(${user.id}, ${op}, ${JSON.stringify(a)}::text::jsonb) as r`;
        return row.r;
      };
      const from = { area: "capture", id: "rules" };
      const make = (payload: Record<string, unknown>) =>
        ask("propose", { from, items: [{ kind: "task", title: "Rules", payload: { title: "Rules", ...payload }, confidence: 1, why: null }] });
      const step = (id: string) => ({ id, text: "Step " + id, completed: false });
      for (const bad of [
        { doOn: "2027-02-30" },
        { doOn: "soon" },
        { doOn: 5 },
        { taskId: "x", checklist: [step("1")] },
        { taskId: crypto.randomUUID() },
        { taskId: crypto.randomUUID(), checklist: [] },
        { taskId: crypto.randomUUID(), checklist: [step("1"), step("1")] },
        { taskId: crypto.randomUUID(), checklist: [step("1")], doOn: "2027-01-06" },
      ])
        assert.deepEqual(await make(bad), { error: "validation" }, JSON.stringify(bad));
      const first = await make({ doOn: "2027-01-06", checklist: [step("0")] });
      const { savedId } = await ask("accept", { id: first.proposals[0].id });
      const read = async () => {
        const [row] = await rows`select do_on::text as day, checklist, title from tasks where id = ${savedId}`;
        return [row.day, ...(row.checklist ?? []).map((s: { id: string }) => s.id)];
      };
      assert.deepEqual(await read(), ["2027-01-06", "0"]);
      const more = await make({ taskId: savedId, checklist: [step("1"), step("2")] });
      const id = more.proposals[0].id;
      assert.equal((await ask("accept", { id })).savedId, savedId);
      assert.equal((await ask("accept", { id })).savedId, savedId);
      assert.deepEqual(await read(), ["2027-01-06", "0", "1", "2"]);
      const again = await make({ taskId: savedId, checklist: [step("2")] });
      assert.deepEqual(await ask("accept", { id: again.proposals[0].id }), { error: "conflict" });
      assert.equal((await ask("undo", { id })).proposal.status, "undone");
      assert.deepEqual(await read(), ["2027-01-06", "0"]);
      await rows`update tasks set title = 'Renamed' where id = ${savedId}`;
      assert.deepEqual(await ask("accept", { id: again.proposals[0].id }), { error: "stale" });
      // Edited steps: refused when the task has another name now or nothing is left, saved and undone when it matches.
      const plan = await make({ taskId: savedId, title: "Renamed", checklist: [step("3"), step("4")] });
      const edit = (title: string, checklist: unknown[]) =>
        ask("accept", { id: plan.proposals[0].id, payload: { taskId: savedId, title, checklist } });
      const own = [{ ...step("3"), text: "My words" }, step("5")];
      await rows`update tasks set title = 'Renamed again' where id = ${savedId}`;
      assert.deepEqual(await edit("Renamed", own), { error: "stale" });
      await rows`update tasks set title = 'Renamed' where id = ${savedId}`;
      assert.deepEqual(await edit("Renamed", []), { error: "validation" });
      assert.deepEqual(await read(), ["2027-01-06", "0"]);
      assert.deepEqual((await edit("Renamed", own)).proposal.payload.checklist, own);
      assert.deepEqual(await read(), ["2027-01-06", "0", "3", "5"]);
      const [{ checklist: kept }] = await rows`select checklist from tasks where id = ${savedId}`;
      assert.equal(kept[1].text, "My words");
      assert.equal((await ask("undo", { id: plan.proposals[0].id })).proposal.status, "undone");
      assert.deepEqual(await read(), ["2027-01-06", "0"]);
      // What can still be undone: accepted and inside its time, for one card id, for all of them, or for none.
      const undoable = async (a: unknown) => {
        const [row] = await rows`select public.flow_capture(${user.id}, 'undoable', ${JSON.stringify(a)}::text::jsonb) as r`;
        return row.r.error ?? (row.r.proposals as Proposal[]).map((p) => p.id);
      };
      const firstId = first.proposals[0].id;
      assert.deepEqual(await undoable({ id: "rules" }), [firstId]);
      assert((await undoable({})).includes(firstId));
      assert(!(await undoable({ id: null })).includes(firstId));
      for (const bad of [{ id: 5 }, [], "x"]) assert.equal(await undoable(bad), "validation");
      const [{ undo_until }] = await rows`select undo_until from flow_proposals where id = ${firstId}`;
      await rows`update flow_proposals set undo_until = ${Date.now() - 1000} where id = ${firstId}`;
      assert.deepEqual(await undoable({ id: "rules" }), []);
      await rows`update flow_proposals set undo_until = ${undo_until} where id = ${firstId}`;
      const gone = await make({ taskId: crypto.randomUUID(), checklist: [step("1")] });
      assert.deepEqual(await ask("accept", { id: gone.proposals[0].id }), { error: "missing" });
      await ask("undo", { id: first.proposals[0].id });
    },
  },
  {
    name: "a second dump names what is already there and starts unticked",
    async run(walk) {
      const { page, button, rows, user, width } = walk;
      const title = `Buy masking tape`;
      const stamp = Date.now();
      await rows`update flow_proposals set status = 'rejected', updated_at = ${stamp}
        where user_id = ${user.id} and from_area = 'capture' and status = 'pending'`;
      await rows`insert into tasks (user_id, title, status, priority, created_at, updated_at)
        values (${user.id}, ${title}, 'todo', 'medium', ${stamp}, ${stamp})`;
      const before = await counts(walk);
      await walk.flow("brain-dump");
      await type(page, page.getByLabel("What’s on your mind?"), messyText);
      await button("Sort it for me").click();
      const rowBuy = page.locator(".capture-cards li").filter({ hasText: "You already have this: Buy masking tape" });
      await rowBuy.getByText("You already have this: Buy masking tape").waitFor();
      await expect(rowBuy.getByRole("checkbox", { name: "Save this" })).not.toBeChecked();
      await page.getByText("Waiting for your yes: 7.").waitFor();
      assert.deepEqual(await counts(walk), before);
      const tapeRows = async () =>
        [...(await rows`select id, title, status, created_at from tasks
          where user_id = ${user.id} and title = ${title} and deleted_at is null
          order by created_at, id`)].map((r) => ({ ...r }));
      const beforeAccept = await tapeRows();
      const [buyProposal] = await rows`select id, title, status from flow_proposals
        where user_id = ${user.id} and from_area = 'capture' and title = ${title} and status = 'pending'
        order by created_at desc`;
      assert(buyProposal?.id);
      const buyRow = page.locator(`.capture-cards li[data-id="${buyProposal.id}"]`);
      const tick = buyRow.getByRole("checkbox", { name: "Save this" });
      const buyCard = buyRow.locator('[data-component="ProposalCard"]');
      await expect(tick).not.toBeChecked();
      await button("Accept 6").click();
      await state(page, "Measure the wall", "accepted");
      await expect(buyCard).toHaveAttribute("data-status", "pending");
      const still = await tapeRows();
      assert.equal(still.length, beforeAccept.length);
      assert.deepEqual(still.map((r) => r.id), beforeAccept.map((r) => r.id));
      const [held] = await rows`select id, status from flow_proposals where id = ${buyProposal.id}`;
      assert.equal(held.status, "pending");
      await tick.check();
      await button("Accept 1").click();
      await expect(buyCard).toHaveAttribute("data-status", "accepted");
      const saved = await tapeRows();
      assert.equal(saved.length, beforeAccept.length + 1);
      const added = saved.filter((r) => !beforeAccept.some((b) => b.id === r.id));
      assert.equal(added.length, 1);
      await buyCard.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(buyCard).toHaveAttribute("data-status", "undone");
      const afterUndo = await tapeRows();
      assert.equal(afterUndo.length, beforeAccept.length);
      assert.equal(afterUndo.some((r) => r.id === added[0].id), false);
      await fits(page);
      await rows`update tasks set deleted_at = ${Date.now()} where user_id = ${user.id} and title = ${title} and created_at = ${stamp}`;
      void width;
    },
  },
  {
    name: "old unanswered cards sit under From before while a new text is sorted",
    async run(walk) {
      const { page, button, propose, rows, user, width } = walk;
      const oldTitle = `Old card ${width}`;
      await rows`update flow_proposals set status = 'rejected', updated_at = ${Date.now()}
        where user_id = ${user.id} and from_area = 'capture' and status = 'pending'`;
      await propose(
        [{ kind: "task", title: oldTitle, payload: { title: oldTitle }, confidence: 1, why: null }],
        { area: "capture", id: null }
      );
      await walk.flow("brain-dump");
      await card(page, oldTitle).waitFor();
      await expect(page.getByText(/^From before/)).toHaveCount(0);
      await type(page, page.getByLabel("What’s on your mind?"), messyText);
      await button("Sort it for me").click();
      const heading = page.getByText(/^From before \(\d+\)$/);
      await heading.waitFor();
      const fold = page.locator("details.capture-from-before");
      await expect(fold).not.toHaveAttribute("open", "");
      await expect(fold.getByRole("heading", { name: oldTitle, exact: true })).toBeHidden();
      await heading.click();
      await expect(fold).toHaveAttribute("open", "");
      await card(page, oldTitle).getByRole("button", { name: "Accept", exact: true }).waitFor();
      const tape = page.locator('.capture-cards .proposal-card[data-status="pending"]').filter({
        has: page.getByRole("heading", { name: "Buy masking tape", exact: true }),
      });
      await tape.scrollIntoViewIfNeeded();
      await expect(tape).toBeVisible();
      const waiting = await rows`select title from flow_proposals where user_id = ${user.id} and from_area = 'capture' and status = 'pending' and title = ${oldTitle}`;
      assert.equal(waiting.length, 1);
      await fits(page);
      await act(page, oldTitle, "Reject");
    },
  },
  {
    name: "another account's task is not a match",
    async run(walk) {
      const { page, button, rows, user, other, width } = walk;
      const theirs = `Private the bank ${width}`;
      const stamp = Date.now();
      await rows`update flow_proposals set status = 'rejected', updated_at = ${stamp}
        where user_id = ${user.id} and from_area = 'capture' and status = 'pending'`;
      await rows`insert into tasks (user_id, title, status, priority, created_at, updated_at)
        values (${other.id}, ${theirs}, 'todo', 'medium', ${stamp}, ${stamp})`;
      try {
        await walk.flow("brain-dump");
        await type(page, page.getByLabel("What’s on your mind?"), `Private bank ${width}`);
        await button("Sort it for me").click();
        await page.getByText("Waiting for your yes:").waitFor();
        await expect(page.getByRole("checkbox", { name: "Save this" })).toBeChecked();
        await expect(page.getByText(theirs)).toHaveCount(0);
        await expect(page.getByText("You already have this: " + theirs)).toHaveCount(0);
        const mine = await rows`select 1 from tasks where user_id = ${user.id} and title = ${theirs} and deleted_at is null`;
        assert.equal(mine.length, 0);
      } finally {
        await rows`update tasks set deleted_at = ${Date.now()} where user_id = ${other.id} and title = ${theirs}`;
      }
    },
  },
];

async function sortLines({ page, button }: AreaWalk, ...lines: string[]) {
  await type(page, page.getByLabel("What’s on your mind?"), lines.join("\n"));
  await button("Sort it for me").click();
  await page.getByText("Sorted. Your cards are below.").waitFor();
}

const result = (page: AreaWalk["page"]) => page.locator(".capture-cards > ul > li");
const boxes = (page: AreaWalk["page"]) => result(page).getByRole("checkbox", { name: "Save this" });

async function taskTitles({ rows, user }: AreaWalk) {
  return [...await rows`select title from tasks where user_id = ${user.id} and deleted_at is null`]
    .map((r) => String(r.title)).sort();
}

async function pending({ rows, user }: AreaWalk, id: string | null) {
  assert(id);
  const [row] = await rows`select status from flow_proposals where user_id = ${user.id} and id = ${id}`;
  assert.equal(row.status, "pending");
}

steps.push(
  {
    name: "different numbers and local event days stay ticked",
    async run(walk) {
      const { page, rows, user, button } = walk;
      const stamp = Date.now();
      for (const title of ["buy 2 tickets", "dentist 3 January", "pay Sam $20", "get the money from Dana"])
        await rows`insert into tasks (user_id,title,status,priority,created_at,updated_at)
          values (${user.id},${title},'todo','medium',${stamp},${stamp})`;
      const before = await taskTitles(walk);
      await walk.flow("brain-dump");
      const lines = ["buy 3 tickets", "dentist 4 January", "pay Sam $30", "get the money to Dana"];
      await sortLines(walk, ...lines);
      await expect(boxes(page)).toHaveCount(4);
      for (const box of await boxes(page).all()) await expect(box).toBeChecked();
      await button("Accept 4").click();
      await expect(result(page).locator('[data-status="accepted"]')).toHaveCount(4);
      assert.deepEqual(await taskTitles(walk), [...before, ...lines].sort());
      await sortLines(walk, "Checkup 5 January at 10:00", "Checkup 12 January all day");
      await expect(boxes(page)).toHaveCount(2);
      for (const box of await boxes(page).all()) await expect(box).toBeChecked();
      await button("Accept 2").click();
      await expect(result(page).locator('[data-status="accepted"]')).toHaveCount(2);
      const events = await rows`select starts_at_ms,start_date::text as day from calendar_events
        where user_id = ${user.id} and title = 'Checkup' and deleted_at is null`;
      assert.equal(events.length, 2);
      assert(events.some((e) => e.day === "2027-01-12"));
      assert(events.some((e) => e.starts_at_ms != null));
    },
  },
  {
    name: "a match stays unticked after reload and sorting the same words",
    async run(walk) {
      const { page, rows, user, button } = walk;
      const stamp = Date.now();
      await rows`insert into tasks (user_id,title,status,priority,created_at,updated_at)
        values (${user.id},'call the bank about the card','todo','medium',${stamp},${stamp})`;
      const before = await taskTitles(walk);
      await walk.flow("brain-dump");
      await sortLines(walk, "Call bank about card", "Wash towels");
      const note = "You already have this: call the bank about the card";
      const id = await result(page).filter({ hasText: note }).getAttribute("data-id");
      const match = page.locator(`li[data-id="${id}"]`);
      await expect(match.getByRole("checkbox")).not.toBeChecked();
      await walk.flow("brain-dump");
      await match.getByText(note).waitFor();
      await expect(match.getByRole("checkbox")).not.toBeChecked();
      await button("Sort it for me").click();
      await button("Accept 1").waitFor();
      await match.getByText(note).waitFor();
      await expect(match.getByRole("checkbox")).not.toBeChecked();
      await button("Accept 1").click();
      await state(page, "Wash towels", "accepted");
      await expect(button("Accept 0")).toBeDisabled();
      await pending(walk, id);
      assert.deepEqual(await taskTitles(walk), [...before, "Wash towels"].sort());
    },
  },
  {
    name: "accept keeps the edit form and every typed letter",
    async run(walk) {
      const { page, button } = walk;
      const before = await taskTitles(walk);
      await walk.flow("brain-dump");
      await sortLines(walk, "Buy soap", "Buy bread");
      const soap = card(page, "Buy soap");
      const id = await result(page).first().getAttribute("data-id");
      await act(page, "Buy soap", "Edit");
      const title = "Buy soap for the guest room";
      const description = "Unscented, please";
      await type(page, soap.getByLabel("Title"), title);
      await type(page, soap.getByLabel("Description"), description);
      await button("Accept 1").click();
      await state(page, "Buy bread", "accepted");
      await page.getByText("One card is still being edited.").waitFor();
      await expect(soap.getByLabel("Title")).toHaveValue(title);
      await expect(soap.getByLabel("Description")).toHaveValue(description);
      await expect(button("Accept 0")).toBeDisabled();
      await pending(walk, id);
      assert.deepEqual(await taskTitles(walk), [...before, "Buy bread"].sort());
      await fits(page);
    },
  },
  {
    name: "reload keeps the unsaved card edit until Cancel",
    needs: ["accept keeps the edit form and every typed letter"],
    async run(walk) {
      const { page } = walk;
      await walk.flow("brain-dump");
      const soap = card(page, "Buy soap");
      await expect(soap.getByLabel("Title")).toHaveValue("Buy soap for the guest room");
      await expect(soap.getByLabel("Description")).toHaveValue("Unscented, please");
      await soap.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(soap.locator("form")).toHaveCount(0);
      await state(page, "Buy soap", "pending");
    },
  },
  {
    name: "retrying a failed load keeps late cards under From before",
    async run(walk) {
      const { page, button, propose } = walk;
      const [old, other] = await propose(["Old late", "Other late"].map((title) =>
        ({ kind: "task" as const, title, payload: { title }, confidence: 1, why: null })), { area: "capture", id: null });
      const before = await taskTitles(walk);
      const path = "**/api/flow/capture";
      await page.route(path, (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }), { times: 1 });
      await walk.flow("brain-dump");
      await button("Try again").waitFor();
      await sortLines(walk, "Brand new");
      await button("Try again").click();
      const fold = page.locator(".capture-from-before");
      await fold.locator("summary").click();
      await expect(fold.getByText("Old late", { exact: true })).toBeVisible();
      await expect(result(page)).toHaveCount(1);
      await expect(boxes(page)).toBeChecked();
      await button("Accept 1").click();
      await state(page, "Brand new", "accepted");
      await pending(walk, old.id);
      assert.deepEqual(await taskTitles(walk), [...before, "Brand new"].sort());
      await act(page, "Old late", "Accept");
      await state(page, "Old late", "accepted");
      await pending(walk, other.id);
      await expect(page.getByText("Nothing is waiting", { exact: false })).toHaveCount(0);
      assert.deepEqual(await taskTitles(walk), [...before, "Brand new", "Old late"].sort());
    },
  },
  {
    name: "two ways of saying the same thing save once",
    async run(walk) {
      const { page, button } = walk;
      const before = await taskTitles(walk);
      await walk.flow("brain-dump");
      await sortLines(walk, "call the garage about the car", "Call garage about car", "buy 5 pens", "buy 6 pens");
      await expect(boxes(page)).toHaveCount(4);
      for (const index of [0, 2, 3]) await expect(boxes(page).nth(index)).toBeChecked();
      const second = result(page).nth(1);
      await second.getByText("You wrote this twice", { exact: true }).waitFor();
      await expect(boxes(page).nth(1)).not.toBeChecked();
      const id = await second.getAttribute("data-id");
      await button("Accept 3").click();
      await expect(result(page).locator('[data-status="accepted"]')).toHaveCount(3);
      await pending(walk, id);
      assert.deepEqual(await taskTitles(walk), [...before, "call the garage about the car", "buy 5 pens", "buy 6 pens"].sort());
      await fits(page);
    },
  },
  {
    name: "sort keeps the words typed in an open card",
    async run(walk) {
      const { page, button, rows, user } = walk;
      const stamp = Date.now();
      await rows`update flow_proposals set status = 'rejected', updated_at = ${stamp}
        where user_id = ${user.id} and from_area = 'capture' and status = 'pending'`;
      await walk.flow("brain-dump");
      await sortLines(walk, "Buy soap", "Buy bread");
      const soap = card(page, "Buy soap");
      const title = "Buy soap for the guest room";
      const description = "Unscented, please";
      const hold = "First save or cancel the card you are changing.";
      const typed = async () => {
        await act(page, "Buy soap", "Edit");
        await type(page, soap.getByLabel("Title"), title);
        await type(page, soap.getByLabel("Description"), description);
      };
      const kept = async () => {
        await expect(soap.getByLabel("Title")).toHaveValue(title);
        await expect(soap.getByLabel("Description")).toHaveValue(description);
        await page.getByText(hold).waitFor();
        await expect(button("Sort it for me")).toBeEnabled();
        assert.equal(await soap.locator("form").evaluate((form) => form.contains(document.activeElement)), true);
      };
      const boxHolds = async (text: string) => {
        await expect(page.getByLabel("What’s on your mind?")).toHaveValue(text);
      };
      await typed();
      await type(page, page.getByLabel("What’s on your mind?"), "Water plants");
      await button("Sort it for me").click();
      await kept();
      await boxHolds("Water plants");
      await page.route("**/api/flow/capture", (route) => {
        const body = route.request().postDataJSON() as { op?: string };
        if (body.op === "split") return route.fulfill({ status: 503, json: { error: "unavailable" } });
        return route.fallback();
      });
      await button("Sort it for me").click();
      await kept();
      await boxHolds("Water plants");
      await page.unroute("**/api/flow/capture");
      await soap.getByRole("button", { name: "Cancel", exact: true }).click();
      await sortLines(walk, "Water plants");
      const fold = page.locator("details.capture-from-before");
      await fold.locator("summary").click();
      await typed();
      await type(page, page.getByLabel("What’s on your mind?"), "Buy soap");
      await button("Sort it for me").click();
      await kept();
      await boxHolds("Buy soap");
      await fits(page);
    },
  },
  {
    name: "typing during a slow sort of the same words keeps the open card",
    async run(walk) {
      const { page, button, rows, user } = walk;
      const stamp = Date.now();
      await rows`update flow_proposals set status = 'rejected', updated_at = ${stamp}
        where user_id = ${user.id} and from_area = 'capture' and status = 'pending'`;
      await walk.flow("brain-dump");
      await sortLines(walk, "Buy soap", "Buy bread");
      await walk.flow("brain-dump");
      await expect(page.getByLabel("What’s on your mind?")).toHaveValue("Buy soap\nBuy bread");
      await page.getByText("Waiting for your yes:").waitFor();
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/api/flow/capture", async (route) => {
        const body = route.request().postDataJSON() as { op?: string };
        if (body.op === "split") await held;
        return route.fallback();
      });
      await button("Sort it for me").click();
      await page.getByText("Sorting…").waitFor();
      const fold = page.locator("details.capture-from-before");
      await fold.locator("summary").click();
      const soap = card(page, "Buy soap");
      const title = "Buy soap for the guest room";
      const description = "Unscented, please";
      await act(page, "Buy soap", "Edit");
      await type(page, soap.getByLabel("Title"), title);
      await type(page, soap.getByLabel("Description"), description);
      await soap.getByLabel("Description").click();
      release();
      await page.getByText("Sorted. Your cards are below.").waitFor();
      await expect(soap.getByLabel("Title")).toHaveValue(title);
      await expect(soap.getByLabel("Description")).toHaveValue(description);
      assert.equal(await soap.locator("form").evaluate((form) => form.contains(document.activeElement)), true);
      await expect(fold.getByRole("heading", { name: "Buy soap", exact: true })).toBeVisible();
      await soap.getByRole("button", { name: "Save and accept", exact: true }).click();
      await page.locator(".proposal-card").filter({ has: page.getByRole("heading", { name: title, exact: true }) })
        .getByText("Saved", { exact: true }).waitFor();
      const saved = await rows`select title, description from tasks
        where user_id = ${user.id} and title = ${title} and deleted_at is null`;
      assert.deepEqual([...saved].map((r) => ({ ...r })), [{ title, description }]);
      await page.unroute("**/api/flow/capture");
      await fits(page);
    },
  },
  {
    name: "a number in another place is the same thought twice",
    async run(walk) {
      const { page, button, rows, user } = walk;
      const stamp = Date.now();
      await rows`update flow_proposals set status = 'rejected', updated_at = ${stamp}
        where user_id = ${user.id} and from_area = 'capture' and status = 'pending'`;
      const before = await taskTitles(walk);
      await walk.flow("brain-dump");
      await sortLines(walk, "buy 2 lamps", "2 lamps to buy", "the 3 pens", "3 pens");
      await expect(boxes(page)).toHaveCount(4);
      await expect(page.getByText("You wrote this twice", { exact: true })).toHaveCount(2);
      await expect(boxes(page).nth(0)).toBeChecked();
      await expect(boxes(page).nth(1)).not.toBeChecked();
      await expect(boxes(page).nth(2)).toBeChecked();
      await expect(boxes(page).nth(3)).not.toBeChecked();
      await button("Accept 2").click();
      await expect(result(page).locator('[data-status="accepted"]')).toHaveCount(2);
      assert.deepEqual(await taskTitles(walk), [...before, "buy 2 lamps", "the 3 pens"].sort());
      await fits(page);
    },
  }
);

steps.push(
  {
    name: "prices keep their numbers on screen and in saved tasks",
    async run(walk) {
      const { page, button } = walk;
      const lines = ["buy 2 €30 tickets", "buy 2€ 30 tickets", "rent March 1 $900", "rent March 1: $900"];
      const before = await taskTitles(walk);
      await walk.flow("brain-dump");
      await sortLines(walk, ...lines);
      await expect(result(page).locator("h3")).toHaveText(lines);
      for (const index of [0, 1, 2]) await expect(boxes(page).nth(index)).toBeChecked();
      await expect(boxes(page).nth(3)).not.toBeChecked();
      await expect(result(page).nth(3)).toContainText("You wrote this twice");
      await button("Accept 3").click();
      await expect(result(page).locator('[data-status="accepted"]')).toHaveCount(3);
      assert.deepEqual(await taskTitles(walk), [...before, ...lines.slice(0, 3)].sort());
      await expect(page.getByLabel("What’s on your mind?")).toHaveValue(lines.join("\n"));
      await fits(page);
    },
  },
  {
    name: "earlier days start closed and stay pending through bulk Accept and reload",
    async run(walk) {
      const { page, rows, user, propose } = walk;
      const [old, other, current] = await propose(["ישן ראשון", "Later thought", "New thought"].map((title) =>
        ({ kind: "task" as const, title, payload: { title }, confidence: 1, why: null })), { area: "capture", id: null });
      await rows`update flow_proposals set created_at = ${Date.now() - 172800000}
        where user_id = ${user.id} and id in (${old.id}, ${other.id})`;
      await walk.flow("brain-dump");
      const fold = page.locator("details.capture-from-before");
      const summary = fold.locator("summary");
      await expect(summary).toHaveText("From before (2)");
      await expect(fold).not.toHaveAttribute("open", "");
      await expect(card(page, current.title)).toBeVisible();
      await expect(fold.locator("[data-status=pending]")).toHaveCount(2);
      const accept = page.getByRole("button", { name: /^Accept \d+$/ });
      await expect(accept).toHaveAccessibleDescription(/From before/);
      await accept.click();
      await state(page, current.title, "accepted");
      await pending(walk, old.id);
      await pending(walk, other.id);
      await summary.press("Enter");
      await act(page, old.title, "Edit");
      const title = card(page, old.title).getByLabel("Title");
      await type(page, title, "עברית and English");
      await fits(page);
      await walk.flow("brain-dump");
      await expect(summary).toHaveText("From before (2)");
      await expect(fold).not.toHaveAttribute("open", "");
      await summary.press("Space");
      await expect(title).toHaveValue("עברית and English");
      await act(page, other.title, "Reject");
      await expect(summary).toHaveText("From before (1)");
      await expect(title).toHaveValue("עברית and English");
      await act(page, old.title, "Save and accept");
      await state(page, "עברית and English", "accepted");
      await expect(fold).toHaveCount(0);
      assert((await taskTitles(walk)).includes("עברית and English"));
      await fits(page);
    },
  }
);

steps.push({
  name: "a reused card follows sort order through Edit, Cancel and Save",
  async run(walk) {
    const { page, rows, user } = walk;
    await walk.flow("brain-dump");
    await sortLines(walk, "Buy soap", "Earlier errand");
    const list = result(page);
    const soap = await list.first().getAttribute("data-id");
    const earlier = await list.last().getAttribute("data-id");
    assert(soap && earlier && soap !== earlier);
    await rows`update flow_proposals set created_at = ${Date.now() - 172800000}
      where user_id = ${user.id} and id = ${earlier}`;
    await walk.flow("brain-dump");
    await expect(page.locator(`details li[data-id="${earlier}"]`)).toHaveCount(1);
    const titles = ["Call Dana", "Pay rent", "Buy soap", "Earlier errand"];
    await sortLines(walk, ...titles);
    await expect(list.locator("h3")).toHaveText(titles);
    await expect(list.nth(2)).toHaveAttribute("data-id", soap);
    await expect(list.nth(3)).toHaveAttribute("data-id", earlier);
    await expect(list.nth(3)).toContainText("You already have this: Earlier errand");
    await expect(boxes(page).nth(3)).not.toBeChecked();
    // Measure within the section so scrolling to a control cannot look like the card moved.
    const top = () => card(page, "Call Dana").evaluate((node) =>
      node.getBoundingClientRect().top - node.closest(".capture-cards")!.getBoundingClientRect().top);
    const start = await top();
    await act(page, "Call Dana", "Edit");
    const title = card(page, "Call Dana").getByLabel("Title");
    await title.waitFor();
    assert.equal(await top(), start);
    await type(page, title, "Call Dana tomorrow");
    await expect(list.locator("h3")).toHaveText(titles);
    assert.equal(await top(), start);
    await act(page, "Call Dana", "Cancel");
    await expect(list.locator("h3")).toHaveText(titles);
    assert.equal(await top(), start);
    await act(page, "Call Dana", "Edit");
    await type(page, title, "Call Dana tomorrow");
    await act(page, "Call Dana", "Save and accept");
    await expect(list.locator("h3")).toHaveText(["Call Dana tomorrow", ...titles.slice(1)]);
    await pending(walk, earlier);
    await fits(page);
  },
});

steps.push({
  name: "clearing the finished draft leaves unanswered cards in place",
  needs: ["a reused card follows sort order through Edit, Cancel and Save"],
  async run(walk) {
    const { page, button } = walk;
    const box = page.getByLabel("What’s on your mind?");
    const waiting = result(page).filter({ has: page.locator('[data-status="pending"]') });
    const ids = await waiting.evaluateAll((items) => items.map((item) => item.dataset.id));
    assert(ids.length > 0);
    // Finish this draft before the next area signs out in the same browser.
    await button("Clear the box").click();
    await expect(box).toHaveValue("");
    await expect(button("Sort it for me")).toBeDisabled();
    assert.deepEqual(await waiting.evaluateAll((items) => items.map((item) => item.dataset.id)), ids);
    await fits(page);
  },
});
