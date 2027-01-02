import { domainSteps } from "./domains";
import { chooseDay, look, more as choose, pickIn, plannedDay, steps as freshSteps } from "./look-day";
import { closePersonMenu, openPersonMenu } from "./part-looks";
import assert from "node:assert/strict";
import { expect, type CDPSession, type Page, type Response } from "@playwright/test";
import { calendar, clock, minutes, shift } from "../../apps/web/lib/insforge/flow/dates";
import { words } from "../../apps/web/lib/time/words";
import type { AreaStep, AreaWalk } from "../tempo-walk";

// These synthetic rows deliberately share a time or sit in quiet hours.
// Confirm exactly the conflicts returned for this row, using the same operation as the editor.
export async function fixtureBlock(rows: AreaWalk["rows"], owner: string, start: number, end: number,
  id: string = crypto.randomUUID(), kind = "block") {
  const input = { key: kind + ":" + id, start, end };
  const check = async (choice: object) =>
    (await rows`select flow_today(${owner},'check_time',${JSON.stringify(choice)}::text::jsonb) as result`)[0].result;
  const result = await check(input);
  if (result.overlap) {
    assert(result.overlap.hits.every((hit: { minutes: number }) => hit.minutes > 0));
    assert.deepEqual(await check({ ...input, keep: result.overlap.hits }), {});
  } else assert.deepEqual(result, {});
  return id;
}

// The walk changes zones between examples. Restoring a fixture can now
// put it in quiet hours, even if it was daytime in the original zone.
async function restoreDay(rows: AreaWalk["rows"], owner: string) {
  for (const item of await rows`select id,starts_at_ms,ends_at_ms,'block' as kind from time_blocks
      where user_id=${owner} and deleted_at=7 union all
      select id,starts_at_ms,ends_at_ms,'event' as kind from calendar_events where user_id=${owner} and deleted_at=7`) {
    await fixtureBlock(rows, owner, Number(item.starts_at_ms), Number(item.ends_at_ms), item.id, item.kind);
    if (item.kind === "block") await rows`update time_blocks set deleted_at=null where user_id=${owner} and id=${item.id}`;
    else await rows`update calendar_events set deleted_at=null where user_id=${owner} and id=${item.id}`;
  }
}

// A live draft may meet a previously accepted suggestion as the test clock advances.
async function acceptedStatus(page: Page, first: Response) {
  if ((await first.json()).overlap) {
    const decision = page.getByRole("dialog", { name: "Check the time" });
    await expect(decision).toContainText(/by \d+ minutes?\./);
    const accepted = page.waitForResponse(r => r.url().endsWith("/api/flow/today") &&
      r.request().postDataJSON().op === "proposals.accept");
    await decision.getByRole("button", { name: "Keep both" }).click();
    const saved = await accepted;
    assert.equal(saved.status(), 200);
    assert(!(await saved.json()).overlap);
  }
  return first.status();
}

// Both cities share the UTC date, with the plan one hour ahead. Keep this
// choice through reloads and the draft clock jumps, even across UTC midnight.
export function suggestionClock(now: number) {
  const [plan, preference] = new Date(now).getUTCHours() < 10
    ? ["Asia/Tokyo", "Asia/Singapore"]
    : ["America/La_Paz", "America/Lima"];
  const cal = calendar(plan);
  // Plan hours are 06 through 19. Even the latest edit ends at 22:50.
  const hour = Number(cal.time(now).slice(0, 2)) + 3;
  const start = clock(hour * 60 + 15);
  const edit = clock(hour * 60 + 30);
  const twelveHourKeys = String(hour % 12 || 12).padStart(2, "0") + "30" + (hour >= 12 ? "p" : "a");
  return { plan, preference, date: cal.date(now), start, edit, twelveHourKeys };
}

const suggestionClocks = new WeakMap<Page, ReturnType<typeof suggestionClock>>();
const overrides = new WeakMap<Page, CDPSession>();
const cards = "[data-component=ProposalCard][data-status=pending]";
async function displayedTime(page: Page, ms: number, timeZone?: string) {
  return page.evaluate(({ at, zone }) => new Intl.DateTimeFormat(undefined, {
    timeZone: zone,
    hour: "numeric", minute: "2-digit",
  }).format(at).replace(/^0/, "").replace(/\s/g, " "), { at: ms, zone: timeZone });
}

/** The new look's own time picker on a block: what it says now, and another time typed into it. */
const startPicker = (page: Page) => page.getByRole("button", { name: /^New start: / });
const pickerWords = (time: string) => "New start: " + new Date("2027-01-03T" + time).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });
async function typeStart(page: Page, time: string) {
  await startPicker(page).press("Enter");
  await page.getByLabel("New start, type a time").fill(time);
  await page.keyboard.press("Enter");
  await expect(startPicker(page)).toHaveAttribute("aria-label", pickerWords(time));
}

const ready = ".tf .content > fieldset[aria-busy=false]";
/** Drags a block down the rule by half an hour, or by `halves` of it. With `out` the hand lets go beside the rule. */
async function drag(page: Page, title: string, halves = 1, out = false) {
  const handle = page.getByRole("button", { name: "Move " + title, exact: true });
  await page.locator(ready).waitFor();
  await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = await handle.boundingBox();
  assert(box);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  // Half an hour on the rule, as long as it is drawn here.
  const half = await handle.evaluate((el) => {
    const rule = el.closest<HTMLElement>("[data-rule]")!;
    return (rule.offsetHeight / Number(rule.dataset.long)) * Number(rule.dataset.hour) / 2;
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + half * halves, { steps: 6 });
  if (out) await page.mouse.move(4, y + half * halves, { steps: 6 });
  await page.mouse.up();
}

/** A finger that takes the handle of a block, goes down the rule, and lets go somewhere else. */
async function fingerDrag(page: Page, title: string, to: { x?: number; y: number }) {
  const handle = page.getByRole("button", { name: "Move " + title, exact: true });
  await page.locator(ready).waitFor();
  await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = await handle.boundingBox();
  assert(box);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...touchPoints: { x: number; y: number }[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", { x, y });
  await touch("touchMove", { x, y: y + 12 });
  await touch("touchMove", { x: to.x ?? x, y: to.y });
  await touch("touchEnd");
  await cdp.detach();
}

const feeling = (page: Page) => page.getByRole("button", { name: /^(Feeling .*|How are you feeling\?)$/ });
/** Opens "How are you feeling?" and presses one of its five words. */
async function feel(page: Page, word: string) {
  if (look) {
    await openPersonMenu(page);
    await page.locator(".look-feelings").getByRole("button", { name: word, exact: true }).click();
    await closePersonMenu(page);
    return;
  }
  await feeling(page).click();
  await page.getByRole("button", { name: word, exact: true }).click();
}
/** The chosen feeling is the pressed one, and no other. In the new look the five words stand in the menu behind the person. */
async function expectFeeling(page: Page, word: string) {
  const one = (name: string) => page.getByRole("button", { name, exact: true });
  if (look) await openPersonMenu(page);
  else {
    await expect(one("Feeling " + word.toLowerCase())).toBeVisible();
    await feeling(page).click();
  }
  await expect(one(word)).toHaveAttribute("aria-pressed", "true");
  for (const other of ["Very low", "Good"]) if (other !== word) await expect(one(other)).toHaveAttribute("aria-pressed", "false");
  if (look) await closePersonMenu(page);
  else await page.keyboard.press("Escape");
}
/** The one next thing: a card with its step. */
const nextThing = look ? ".look-hero" : ".day-start";
const nextTask = look ? ".look-hero[data-task]" : "[data-task]:has(.day-start)";
/** Only the first small thing is open. The other two are one press away. */
async function pickAnother(page: Page) {
  await page.locator(".small-steps").waitFor();
  const more = page.getByRole("button", { name: "Pick another small thing", exact: true });
  if (await more.count()) await more.click();
}
/** Tasks after the first three. */
async function showMore(page: Page) {
  const more = page.getByRole("button", { name: /^\d+ more$/ });
  if (await more.getAttribute("aria-expanded") === "false") await more.click();
}

const before: AreaStep[] = [
  {
    // First: a later step puts its own clock in the page, and that hides what was loaded.
    name: "how much Today loads",
    async run({ page, flow, width }) {
      await flow("today");
      const size = await page.evaluate(() => {
        const files = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
        const sum = (kind: RegExp) => Math.round(files.filter((f) => kind.test(new URL(f.name).pathname)).reduce((n, f) => n + f.encodedBodySize, 0) / 102.4) / 10;
        return { js: sum(/\.js$/), css: sum(/\.css$/), all: sum(/./) };
      });
      assert(size.js > 0 && size.css > 0);
      console.log(width, "Today loads, KB as sent:", JSON.stringify(size));
    },
  },
  {
    name: "three times",
    async run({ rows, user, other, width, page, flow, button, api, propose }) {
      // Keep at least a few hours of daylight, in a browser zone different from UTC.
      const offset = 12 - new Date().getUTCHours() || 1;
      const timezoneId = "Etc/GMT" + (offset > 0 ? "-" : "+") + Math.abs(offset);
      const session = await page.context().newCDPSession(page);
      overrides.set(page, session);
      await session.send("Emulation.setTimezoneOverride", { timezoneId });
      // An isolated Today walk starts with no preference row. Give the
      // server the same local clock as the browser before seeding meetings.
      await rows`insert into user_preferences(user_id,time_zone) values(${user.id},${timezoneId})
        on conflict do nothing`;
      await rows`update user_preferences set time_zone=${timezoneId} where user_id=${user.id}`;
      const [pref] =
        await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
      const zone =
        pref?.time_zone ??
        (await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
      const cal = calendar(zone);
      assert.notEqual(cal.time(Date.now()), calendar("UTC").time(Date.now()));
      const date = cal.date(await page.evaluate(() => Date.now()));
      // The full walk already committed a plan before the browser clock changed.
      // Seed the same local day as the isolated walk, including its plan clock.
      await rows`update day_plans set timezone=${zone}
        where user_id=${user.id} and local_date=${date} and deleted_at is null`;
      const midnight = cal.startOfDay(date);
      const meeting = cal.at(date, "09:00");
      const end = cal.at(date, "10:00");
      for (const [i, title] of ["Sketch", "Read", "Write", "Garden", "Earlier"].entries()) {
        await rows`insert into tasks(user_id,title,status,priority,due_at,created_at,updated_at)
          values(${user.id},${title + width},'todo','high',${midnight + (i === 4 ? -3 : 0) * 86400000},${i},${i})`;
      }
      await rows`update tasks set do_on=${shift(date, -3)} where user_id=${user.id} and title=${"Earlier" + width}`;
      const [hidden] =
        await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
        values(${await fixtureBlock(rows, other.id, meeting, meeting + 1500000)},${other.id},${"Private" + width},${date},540,25,${meeting},${meeting + 1500000},'focus','planned','user',1,1) returning id`;
      // The previous width left its private block in this account at 09:00.
      const seedEvent = async (title: string, from: number, to: number) => {
        const id = await fixtureBlock(rows, user.id, from, to, crypto.randomUUID(), "event");
        await rows`insert into calendar_events(id,user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
          values(${id},${user.id},${title},${from},${to},1,1)`;
      };
      await seedEvent("Meeting" + width, meeting, end);
      const [savedMeeting] = await rows`select starts_at_ms,ends_at_ms from calendar_events
        where user_id=${user.id} and title=${"Meeting" + width} and deleted_at is null`;
      assert.equal(Number(savedMeeting.starts_at_ms), meeting);
      assert.equal(Number(savedMeeting.ends_at_ms), end);
      if (Date.now() < meeting) await seedEvent("Rest", midnight, meeting);
      const title = "Past idea" + width;
      await propose([{
        kind: "block", title, confidence: 0.75, why: "Earlier",
        payload: { title, localDate: date, startMinute: 0, durationMinutes: 5,
          startsAtMs: midnight, endsAtMs: midnight + 300000 },
      }], { area: "coach", id: "today:" + date });
      await flow("today");
      const day = await api("today", "open_day", { date, u: other.id });
      assert.equal(day.status, 200);
      assert(!JSON.stringify(day.data).includes(hidden.id));
      await expect(page.getByText("Private" + width)).toHaveCount(0);
      assert.equal(
        (
          await api("today", "move", {
            kind: "block",
            id: hidden.id,
            version: 1,
            startsAtMs: midnight,
            endsAtMs: midnight + 1500000,
          })
        ).status,
        404,
      );
      assert.equal(
        (await api("today", "range", { from: "2026-01-01", to: "2026-02-12" })).status,
        400,
      );
      const previous = "Sketch" + (width === 390 ? 1280 : 390);
      assert(!JSON.stringify(day.data).includes(previous));
      await expect(page.getByText(previous, { exact: true })).toHaveCount(0);
      await expect(page.locator(cards)).toHaveCount(0);
      for (const offset of [-1, 1]) {
        const [outside] = await rows`select flow_today(${user.id},'suggest_day',
          jsonb_build_object('date',${shift(date, offset)}::text,'browserZone',${zone}::text)) as data`;
        assert.deepEqual(outside.data.proposals, []);
      }
      // A suggestion ends when its start has come, and the first may start at the next five minute mark. Ask well before one.
      const left = 300_000 - (Date.now() % 300_000);
      if (left < 60_000) await page.waitForTimeout(left + 1_000);
      await button("Suggest my day").evaluate((el) => el.scrollIntoView({ block: "center" }));
      const requested = Date.now();
      await button("Suggest my day").click();
      await page.locator(ready).waitFor();
      await page.locator(".day-ideas > small").waitFor();
      await expect(page.locator(cards)).toHaveCount(3);
      await page.locator(".tf output.saved").waitFor({ state: "hidden" });
      await page.reload();
      await page.locator(ready).waitFor();
      await page.locator(".day-ideas > small").waitFor();
      await expect(page.locator(cards)).toHaveCount(3);
      const suggestions = await rows`select title,payload from flow_proposals
        where user_id=${user.id} and from_id=${"today:" + date} and status='pending'`;
      assert.equal(suggestions.length, 3);
      for (const idea of suggestions) {
        const { startsAtMs, endsAtMs } = idea.payload;
        assert(startsAtMs > requested && startsAtMs % 300000 === 0 && endsAtMs > startsAtMs);
        assert.equal(cal.date(startsAtMs), date);
        assert.equal(cal.date(endsAtMs - 1), date);
        const card = page.locator(cards).filter({ hasText: idea.title });
        await expect(card).toContainText("today " + await displayedTime(page, startsAtMs), { useInnerText: true });
        assert(!/\d{4}-\d{2}-\d{2}/.test(await card.innerText()));
      }
      const [before] =
        await rows`select count(*)::int as n from time_blocks where user_id=${user.id} and title=${"Sketch" + width}`;
      assert.equal(before.n, 0);
      const [scheduled] = await rows`select min((payload->>'startsAtMs')::bigint) as first_start
        from flow_proposals where user_id=${user.id} and from_id=${"today:" + date} and status='pending'`;
      assert(Number(scheduled.first_start) >= end);
      assert(Number(scheduled.first_start) > requested);
      assert.equal(Number(scheduled.first_start) % 300000, 0);
      await expect(page.getByText(title, { exact: true })).toHaveCount(0);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await page
        .locator(cards)
        .first()
        .evaluate((el) => el.scrollIntoView({ block: "start" }));
    },
  },
  {
    name: "drag and reload",
    needs: ["three times"],
    async run({ rows, user, page, width }) {
      const title = "Sketch" + width;
      const find = async () =>
        (
          await rows`select id, start_minute, starts_at_ms from time_blocks where user_id=${user.id} and title=${title} and deleted_at is null`
        )[0];
      await page
        .locator(cards)
        .filter({ hasText: title })
        .getByRole("button", { name: "Accept", exact: true })
        .click();
      await page.getByRole("button", { name: "Move " + title }).waitFor();
      const first = await find();
      const [idea] = await rows`select payload from flow_proposals where user_id=${user.id}
        and title=${title} and status='accepted'`;
      assert.equal(Number(first.starts_at_ms), idea.payload.startsAtMs);
      await expect(page.locator("[data-move-id='" + first.id + "']")).toContainText(
        await displayedTime(page, Number(first.starts_at_ms)));
      await drag(page, title);
      await page.getByText("Time moved.", { exact: true }).waitFor();
      await page.reload();
      await page.locator(ready).waitFor();
      const saved = await find();
      assert.equal(saved.start_minute, first.start_minute + 30);
      assert.equal(Number(saved.starts_at_ms) - Number(first.starts_at_ms), 1800000);
      const time = await displayedTime(page, Number(saved.starts_at_ms));
      await page.locator(cards).first().waitFor();
      await page
        .getByRole("button", { name: "Move " + title })
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect(page.locator("[data-move-id='" + saved.id + "']")).toContainText(time);
    },
  },
  {
    name: "keyboard move",
    needs: ["drag and reload"],
    async run({ page, button, width, rows, user }) {
      const title = "Sketch" + width;
      const [block] = await rows`select id,start_minute,starts_at_ms from time_blocks
        where user_id=${user.id} and title=${title} and deleted_at is null`;
      const target = Number(block.starts_at_ms) - 15 * 60000;
      const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      const minute = minutes(calendar(zone).time(target));
      await button("Move " + title).press("Enter");
      if (look) {
        // Our own picker: the same by keyboard, with the time typed in words of a clock.
        const picker = page.getByRole("button", { name: /^New start: / });
        await expect(picker).toHaveAttribute("aria-label", "New start: " + new Date(Number(block.starts_at_ms)).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", timeZone: zone }));
        await picker.press("Enter");
        await page.getByLabel("New start, type a time").fill(clock(minute));
        await page.keyboard.press("Enter");
      } else {
      const field = page.getByLabel("New start");
      await expect(field).toHaveValue(calendar(zone).time(Number(block.starts_at_ms)));
      await field.focus();
      const twelve = await page.evaluate(() => new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12);
      const hour = Math.floor(minute / 60);
      await page.keyboard.type((twelve ? String(hour % 12 || 12).padStart(2, "0") : clock(minute).slice(0, 2))
        + clock(minute).slice(3) + (twelve ? hour >= 12 ? "p" : "a" : ""), { delay: 90 });
      await expect(field).toHaveValue(clock(minute));
      }
      await button("Move time").press("Enter");
      await page.getByText("Time moved.", { exact: true }).waitFor();
      const [saved] = await rows`select start_minute,starts_at_ms from time_blocks where id=${block.id}`;
      assert.equal(Number(saved.starts_at_ms), target);
      assert.equal(saved.start_minute, block.start_minute - 15);
      assert.equal(saved.start_minute, minute);
      console.log(width, "keyboard", zone, block.start_minute, "to", saved.start_minute, new Date(target).toISOString());
      await expect(page.locator("[data-move-id='" + block.id + "']")).toContainText(await displayedTime(page, Number(saved.starts_at_ms)));
    },
  },
  {
    name: "two tabs",
    needs: ["keyboard move"],
    async run({ page, width, rows, user }) {
      const second = await page.context().newPage();
      const session = await page.context().newCDPSession(second);
      await session.send("Emulation.setTimezoneOverride", {
        timezoneId: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
      });
      const title = "Sketch" + width;
      try {
        await second.goto(page.url());
        await second.getByRole("button", { name: "Move " + title }).waitFor();
        await second.locator(cards).first().waitFor();
        await drag(second, title);
        await second.getByText("Time moved.", { exact: true }).waitFor();
        const version = async () =>
          (
            await rows`select updated_at from time_blocks where user_id=${user.id} and title=${title}`
          )[0].updated_at;
        const saved = await version();
        await drag(page, title);
        await page.getByText(/changed in another tab/).waitFor();
        assert.equal(await version(), saved);
        await page.getByText(/changed in another tab/).scrollIntoViewIfNeeded();
      } finally {
        await second.close();
      }
    },
  },
  {
    name: "stale proposal",
    needs: ["two tabs"],
    async run({ page, rows, user, width, flow }) {
      await flow("today");
      const title = "Read" + width;
      const card = page.locator(cards).filter({ hasText: title });
      await card.waitFor();
      const [result] = await rows`select flow_proposal(user_id,'reject',jsonb_build_object('id',id)) as data
        from flow_proposals where user_id=${user.id} and title=${title} and status='pending'`;
      assert.equal(result.data.proposal.status, "rejected");
      await card.getByRole("button", { name: "Accept", exact: true }).click();
      // The card itself says what the other tab decided, offers nothing more to press, and nothing is saved.
      const refused = page.locator("[data-component=ProposalCard]").filter({ hasText: title });
      await expect(refused).toContainText("This was rejected in another tab. Nothing was saved.");
      for (const name of ["Accept", "Edit", "Reject", "Undo"]) await expect(refused.getByRole("button", { name, exact: true })).toHaveCount(0);
      const [kept] = await rows`select status,saved_id from flow_proposals where user_id=${user.id} and title=${title}`;
      assert.equal(kept.status, "rejected");
      assert.equal(kept.saved_id, null);
      assert.equal((await rows`select id from time_blocks where user_id=${user.id} and title=${title} and deleted_at is null`).length, 0);
      await expect(page.getByText(/The time changed in another tab/)).toHaveCount(0);
    },
  },
  {
    name: "three small things",
    needs: ["three times"],
    async run({ flow, page, button, width, rows, user }) {
      await flow("today");
      const [sketch] = await rows`update time_blocks b set first_step='Pick up a pencil.'
        from tasks t where b.user_id=${user.id} and b.task_id=t.id and t.user_id=b.user_id
        and t.title=${"Sketch"+width} and b.deleted_at is null returning b.id,b.local_date::text as day`;
      // In the browser's own zone, as the page asks. In UTC the block can already lie on the next day late in the evening.
      const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      const [read] = await rows`select flow_today(${user.id},'open_day',
        jsonb_build_object('date',${sketch.day}::text,'browserZone',${zone}::text)) as data`;
      assert.equal(read.data.blocks.find((b: { id: string }) => b.id === sketch.id)?.firstStep, "Pick up a pencil.");
      await feel(page, "Very low");
      await page.locator(".small-steps").waitFor();
      await expect(page.locator(".small-steps li")).toHaveCount(3);
      await page.reload();
      await page.locator(ready).waitFor();
      await page.locator(".small-steps").waitFor();
      await expect(page.locator(".small-steps li")).toHaveCount(3);
      const first = page.locator(".small-steps li").filter({ hasText: "Sketch" + width });
      // The open one shows its step in a card, the others in the same line.
      await expect(first).toContainText(look ? /Pick up a pencil\./ : /(: |One small step: )Pick up a pencil\./);
      await expect(page.locator(".small-steps li:visible")).toHaveCount(1);
      await pickAnother(page);
      await expect(page.locator(".small-steps li:visible")).toHaveCount(3);
      await expect(page.locator(".small-steps")).toContainText("Read" + width + ": two minutes to start");
      await expect(page.getByText("Garden" + width)).toHaveCount(0);
      const [plan] =
        await rows`select mood,mode from day_plans where user_id=${user.id} and mood=1`;
      assert.equal(plan.mode, "small");
      const checks = page.locator(".small-steps").getByRole("checkbox");
      await expect(checks).toHaveCount(3);
      const sketchCheck = checks.and(page.getByRole("checkbox", { name: "Sketch" + width }));
      await sketchCheck.check();
      await expect(sketchCheck).toBeChecked();
      await expectFeeling(page, "Very low");
    },
  },
  {
    name: "open small task",
    needs: ["three small things"],
    async run({ page, button, width, flow, rows, user, other }) {
      await button("Open Sketch" + width).click();
      const sheet = page.getByRole("dialog", { name: "Task details" });
      await expect(sheet.getByLabel("Title", { exact: true })).toHaveValue("Sketch" + width);
      await flow("today");
      // After a reload the feeling is still the pressed one, not only the word on the button.
      await expectFeeling(page, "Very low");
      await page.locator(".small-steps").waitFor();
      await expect(page.locator(".small-steps li")).toHaveCount(3);
      const line = page.locator(".small-steps li").filter({ hasText: "Sketch" + width });
      const check = line.getByRole("checkbox");
      await pickAnother(page);
      await expect(check).toBeChecked();
      await page.reload();
      await page.locator(ready).waitFor();
      await pickAnother(page);
      await expect(check).toBeChecked();
      await expect(line).toContainText("Done for today");
      const [saved] = await rows`select p.local_date::text as day,t.status,t.id
        from day_plans p join tasks t using(user_id)
        where p.user_id=${user.id} and t.title=${"Sketch" + width} and t.id::text=any(p.done_keys)
          and p.deleted_at is null and t.deleted_at is null`;
      assert.equal(saved?.status, "todo");
      const [privateDay] = await rows`select flow_today(${other.id},'open_day',
        jsonb_build_object('date',${saved.day}::text)) as day`;
      assert.deepEqual(privateDay.day.plan.doneKeys, []);
      assert(!JSON.stringify(privateDay.day).includes(saved.id));
    },
  },
  {
    name: "untick small step",
    needs: ["open small task"],
    async run({ page, width }) {
      const line = page.locator(".small-steps li").filter({ hasText: "Sketch" + width });
      const check = line.getByRole("checkbox");
      await pickAnother(page);
      await check.uncheck();
      await page.locator(ready).waitFor();
      await page.reload();
      await page.locator(ready).waitFor();
      await pickAnother(page);
      await expect(check).toBeVisible();
      await expect(check).not.toBeChecked();
      await expect(line).not.toContainText("Done for today");
    },
  },
  {
    name: "rest and Later",
    needs: ["three small things"],
    async run({ page, button, width, api, other, rows, user }) {
      await feel(page, "Good");
      await page.locator(look ? ".look-hero" : ".today-three").waitFor();
      await showMore(page);
      await page
        .locator("[data-task]")
        .getByText("Garden" + width, { exact: true })
        .first()
        .waitFor();
      const earlier = page.getByText("Earlier" + width, { exact: true });
      await expect(earlier).toHaveCount(1);
      await expect(earlier).toBeHidden();
      await button("Left over from before").click();
      await expect(earlier).toBeVisible();
      await expect(page.locator(".tf")).not.toContainText(/overdue/i);
      const [plan] =
        await rows`select mode,local_date::text as day from day_plans where user_id=${user.id} and mood=4`;
      assert.equal(plan.mode, "normal");
      const [privacy] =
        await rows`select flow_today(${other.id},'open_day',jsonb_build_object('date',${plan.day}::text)) as day`;
      assert(!JSON.stringify(privacy.day).includes("Sketch" + width));
      const range = await api("today", "range", { from: plan.day, to: plan.day });
      assert.equal(range.status, 200);
      assert(!JSON.stringify(range.data).includes("Private" + width));
    },
  },
  {
    name: "fresh and undo",
    needs: ["rest and Later"],
    async run({ button, page, width, rows, user, flow }) {
      const due = async () =>
        (
          await rows`select due_at from tasks where user_id=${user.id} and title=${"Earlier" + width}`
        )[0].due_at;
      const before = await due();
      const planned = async () => (await rows`select do_on::text as day from tasks where user_id=${user.id} and title=${"Earlier" + width}`)[0].day;
      const original = await planned();
      assert(original);
      const [changed] = await rows`insert into tasks(user_id,title,status,priority,due_at,do_on,created_at,updated_at)
        values(${user.id},'Changed','todo','high',${before},${original},1,1) returning id`;
      // Both tasks must be visible before testing an edit between clearing and undo.
      await flow("today");
      await button("Left over from before").click();
      await expect(page.locator('[data-task="' + changed.id + '"]')).toBeVisible();
      await button("Start fresh").click();
      await button("Undo start fresh").waitFor();
      assert.equal(await planned(), null);
      assert.equal(await due(), before);
      await rows`update tasks set title='Edited',updated_at=updated_at+1 where id=${changed.id}`;
      await button("Undo start fresh").click();
      await expect(page.getByText("Couldn’t restore 1 task because it changed.")).toBeVisible();
      const [edited] = await rows`select title,due_at,do_on from tasks where id=${changed.id}`;
      assert.equal(edited.title, "Edited");
      assert.equal(edited.do_on, null);
      assert.equal(edited.due_at, before);
      await page
        .locator(".day-later")
        .getByText("Earlier" + width, { exact: true })
        .waitFor({ state: "attached" });
      assert.equal(await planned(), original);
      assert.equal(await due(), before);
    },
  },
  {
    name: "owner and version checks",
    needs: ["three times"],
    async run({ user, other, width, rows, api }) {
      const [event] = await rows`select id,starts_at_ms,ends_at_ms from calendar_events
        where user_id=${user.id} and title=${"Meeting" + width}`;
      const move = {
        kind: "event",
        id: event.id,
        version: 1,
        startsAtMs: Number(event.starts_at_ms) + 60000,
        endsAtMs: Number(event.ends_at_ms) + 60000,
      };
      const [denied] =
        await rows`select flow_today(${other.id},'move',${JSON.stringify(move)}::text::jsonb) as result`;
      assert.equal(denied.result.error, "missing");
      assert.equal((await api("today", "move", move)).status, 200);
      assert.deepEqual(await api("today", "move", move), { status: 409, data: { error: "stale" } });
      const [task] =
        await rows`select id from tasks where user_id=${user.id} and title=${"Garden" + width}`;
      const schedule = {
        date: "2027-01-17",
        taskId: task.id,
        startMinute: 660,
        durationMinutes: 15,
      };
      const [cross] =
        await rows`select flow_today(${other.id},'block_from_task',${JSON.stringify(schedule)}::text::jsonb) as result`;
      assert.equal(cross.result.error, "missing");
      const made = await api("today", "block_from_task", schedule);
      assert.equal(made.status, 200);
      const [saved] =
        await rows`select task_id from time_blocks where id=${made.data.block.id} and user_id=${user.id}`;
      assert.equal(saved.task_id, task.id);
    },
  },
  ...(["plan", "calendar"] as const).map((screen): AreaStep => ({
    name: screen + " in words",
    needs: ["rest and Later"],
    async run({ page, width, flow, rows, user }) {
      await flow(screen);
      await page.reload();
      await page.locator(ready).waitFor();
      const [block] = await rows`select id,starts_at_ms,ends_at_ms from time_blocks where user_id=${user.id} and title=${"Sketch"+width}`;
      const row = page.locator("[data-move-id='" + block.id + "']");
      if (screen === "calendar") {
        const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
        const cal = calendar(zone);
        const start = Number(block.starts_at_ms);
        if (look) {
          // A short event has room for its start. Its card, one press away, says the end too.
          const short = page.locator(".cal-event").filter({ hasText: "Sketch" + width }).first();
          await expect(short).toContainText(await displayedTime(page, start, zone));
          await short.click();
          const card = page.getByRole("dialog", { name: "Event", exact: true });
          await expect(card).toContainText(await displayedTime(page, start, zone) + " to " + await displayedTime(page, Number(block.ends_at_ms), zone));
          await card.getByRole("button", { name: "Close", exact: true }).click();
          await expect(card).toHaveCount(0);
        } else await expect(row).toContainText(await displayedTime(page, start, zone) + " to " + await displayedTime(page, Number(block.ends_at_ms), zone));
        const day = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone, day: "numeric", month: width === 390 ? "short" : "long",
        }).format(start);
        // The new look has room for the whole month and the day of the week at both widths.
        await expect(page.locator(look ? ".cal-title > span" : ".cal-heading")).toHaveText(look
          ? new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long", day: "numeric", month: "long" }).format(start) : day);
      } else {
        await expect(row).toContainText("today " + await displayedTime(page, Number(block.starts_at_ms)));
      }
      await (look && screen === "calendar" ? page.locator(".cal-event").filter({ hasText: "Sketch" + width }).first() : row).scrollIntoViewIfNeeded();
      assert(!/\d{4}-\d{2}-\d{2}/.test(await page.locator(".content").innerText()));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    },
  })),
  {
    name: "other zone card",
    needs: ["rest and Later"],
    async run({ page, width, user, other, rows, propose, flow }) {
      const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      const cal = calendar(zone);
      const date = cal.date();
      const title = "Draw" + width;
      const startsAtMs = cal.at(date, "18:15");
      const endsAtMs = startsAtMs + 900000;
      const [idea] = await propose([{
        kind: "block", title, confidence: 0.8, why: "A quiet moment.",
        payload: { title, localDate: date, startMinute: 1035, durationMinutes: 15, startsAtMs, endsAtMs },
      }], { area: "coach", id: "today:" + date });
      await flow("today");
      const card = page.locator(cards).filter({ hasText: title });
      const time = await displayedTime(page, startsAtMs);
      await expect(card).toContainText("today " + time, { useInnerText: true });
      await card.getByRole("button", { name: "Edit" }).click();
      await expect(card.getByLabel("Start", { exact: true })).toHaveValue("18:15");
      await card.getByRole("button", { name: "Cancel" }).click();
      const [denied] = await rows`select flow_today(${other.id},'accept_repaired_block',
        jsonb_build_object('id',${idea.id}::text)) as data`;
      assert.equal(denied.data.error, "missing");
      const accepted = page.waitForResponse(r => r.url().endsWith("/api/flow/today") &&
        r.request().postDataJSON().op === "accept_repaired_block");
      await card.locator("..").getByRole("button", { name: "Accept", exact: true }).click();
      const decision = await accepted;
      assert.equal(decision.status(), 200);
      assert.deepEqual(decision.request().postDataJSON(), { op: "accept_repaired_block", id: idea.id });
      await page.getByRole("button", { name: "Move " + title }).waitFor();
      await page.reload();
      await page.locator(ready).waitFor();
      const [saved] = await rows`select b.id,b.starts_at_ms,b.ends_at_ms,b.start_minute
        from time_blocks b join flow_proposals p on p.saved_id=b.id
        where b.user_id=${user.id} and p.id=${idea.id} and p.status='accepted'`;
      assert.equal(Number(saved.starts_at_ms), startsAtMs);
      assert.equal(Number(saved.ends_at_ms), endsAtMs);
      assert.equal(saved.start_minute, 1095);
      const row = page.locator("[data-move-id='" + saved.id + "']");
      await expect(row).toContainText("today " + time);
      await row.scrollIntoViewIfNeeded();
      const [privateDay] = await rows`select flow_today(${other.id},'open_day',
        jsonb_build_object('date',${date}::text)) as data`;
      assert(!JSON.stringify(privateDay.data).includes(saved.id));
    },
  },
  {
    name: "help before a request on Today",
    needs: ["rest and Later"],
    async run({ page, button, flow, rows, user }) {
      await flow("today");
      const id = await page.locator(nextTask).getAttribute("data-task");
      assert(id);
      const title = "בלעתי קופסה שלמה";
      const [task] = await rows`select title,updated_at from tasks where user_id=${user.id} and id=${id}`;
      assert(task);
      const calls: string[] = [];
      page.on("request", r => {
        if (r.url().endsWith("/api/flow/coach") && r.postDataJSON()?.op === "stuck") calls.push("stuck");
      });
      try {
        const [changed] = await rows`update tasks set title=${title},updated_at=updated_at+1
          where user_id=${user.id} and id=${id} returning title`;
        assert.equal(changed.title, title);
        await flow("today");
        await expect(page.locator(nextTask)).toContainText(title);
        await button("I'm stuck").click();
        const help = page.getByRole("alert").filter({ hasText: "Help is available" });
        await expect(help.locator('a[href="tel:101"]')).toBeFocused();
        await help.getByText("Close").click();
        assert.deepEqual(calls, []);
      } finally {
        await rows`update tasks set title=${task.title},updated_at=${task.updated_at} where user_id=${user.id} and id=${id}`;
      }
    },
  },
  {
    name: "one small start",
    needs: ["rest and Later"],
    async run({ page, button, flow }) {
      await flow("today");
      const id = await page.locator(nextTask).getAttribute("data-task");
      const response = page.waitForResponse(r => r.url().endsWith("/api/flow/coach"));
      await button("I'm stuck").click();
      const result = await response;
      assert.deepEqual(result.request().postDataJSON(), { op: "stuck", taskId: id });
      const step = page.locator(nextThing);
      await expect(step).toContainText(/1 minute|2 minutes|one minute|two minutes/);
      await expect(step.locator("li")).toHaveCount(0);
      await expect(step).not.toContainText("?");
      if (result.ok()) {
        const data = await result.json();
        await expect(step).toContainText(data.firstStep);
        assert(data.minutes > 0 && data.minutes <= 2);
      } else {
        assert.equal(result.status(), 400);
        console.log("UNKNOWN coach stuck response, testing local fallback");
      }
      await step.scrollIntoViewIfNeeded();
    },
  },
  {
    name: "start and reload",
    needs: ["one small start"],
    async run({ page, button }) {
      const label = await page.locator(look ? ".look-hero [aria-live]" : ".day-start bdi").innerText();
      await page.locator(nextThing).getByRole("button", { name: "Start", exact: true }).click();
      await button("Pause").waitFor();
      await page.reload();
      await page.locator(ready).waitFor();
      await button("Pause").waitFor();
      await expect(page.locator(".hero h2")).toHaveText(label);
    },
  },
  {
    name: "save focus session",
    needs: ["start and reload"],
    async run({ button, page }) {
      await button("Stop").click();
      await button("Save elapsed time").click();
      await page.getByLabel("Focus on").waitFor();
    },
  },
  {
    name: "accept after zone change",
    needs: ["rest and Later"],
    async run({ page, width, user, rows, flow, button, api }) {
      // Keep both clocks on the same day even when this runs near UTC midnight.
      const now = Date.now();
      suggestionClocks.set(page, suggestionClock(now));
      const zones = new Date(now).getUTCHours() < 21 ? ["UTC", "Etc/GMT-1"] : ["Etc/GMT+3", "Etc/GMT+2"];
      const [plan, preference] = width === 1280 ? zones : zones.reverse();
      const date = calendar(plan).date();
      const source = "today:" + date;
      for (const { id } of await rows`select id from flow_proposals
        where user_id=${user.id} and from_id=${source} and status='pending'`)
        assert.equal((await api("today", "proposals.reject", { id })).status, 200);
      // The earlier mood step already made today's plan. Start it in the fixture zone.
      await rows`update day_plans set timezone=${plan} where user_id=${user.id} and local_date=${date}`;
      await rows`insert into user_preferences(user_id,time_zone) values(${user.id},${plan})
        on conflict do nothing`;
      await rows`update user_preferences set time_zone=${plan} where user_id=${user.id}`;
      await flow("plan");
      await button("Commit plan").click();
      await page.locator(".tf output.saved").waitFor();
      await flow("settings/preferences");
      const field = page.locator("input[name=zone]");
      await expect(field).toHaveValue(plan);
      await field.selectText();
      await page.keyboard.type(preference, { delay: 50 });
      await field.blur();
      await expect(page.locator("[data-setting]").filter({ has: field }).locator("output")).toHaveText("Saved");
      await expect(page.locator(".content > fieldset")).toHaveAttribute("aria-busy", "false");
      await flow("today");
      const [state] = await rows`select p.timezone, p.status, f.time_zone from day_plans p
        join user_preferences f using(user_id) where p.user_id=${user.id} and p.local_date=${date}`;
      assert.equal(state.timezone, plan);
      assert.equal(state.status, "committed");
      assert.equal(state.time_zone, preference);
      const count = async () => (await rows`select count(*)::int as n from time_blocks
        where user_id=${user.id} and deleted_at is null`)[0].n;
      const before = await count();
      await page.locator(".day-ideas > small").waitFor();
      await button("Suggest my day").click();
      await page.locator(cards).first().waitFor();
      const [idea] = await rows`select id,title,payload from flow_proposals
        where user_id=${user.id} and from_id=${source} and status='pending'
        order by (payload->>'startsAtMs')::bigint desc limit 1`;
      assert.equal(await count(), before);
      const card = page.locator(cards).filter({ hasText: idea.title });
      const time = await displayedTime(page, idea.payload.startsAtMs, preference);
      await expect(card).toContainText("today " + time, { useInnerText: true });
      const response = page.waitForResponse(r => r.url().endsWith("/api/flow/today") &&
        r.request().postDataJSON().op === "proposals.accept");
      await card.locator("..").getByRole("button", { name: "Accept", exact: true }).click();
      const result = await response;
      if ((await result.json()).overlap) assert.equal(await count(), before);
      assert.equal(await acceptedStatus(page, result), 200);
      assert.deepEqual(result.request().postDataJSON(), { op: "proposals.accept", id: idea.id });
      assert.equal(await count(), before + 1);
      const [saved] = await rows`select b.id,b.starts_at_ms,b.ends_at_ms,b.start_minute
        from time_blocks b join flow_proposals p on p.saved_id=b.id
        where b.user_id=${user.id} and p.id=${idea.id} and p.status='accepted'`;
      assert.equal(Number(saved.starts_at_ms), idea.payload.startsAtMs);
      assert.equal(Number(saved.ends_at_ms), idea.payload.endsAtMs);
      assert.equal(saved.start_minute, idea.payload.startMinute);
      const row = page.locator("[data-move-id='" + saved.id + "']");
      await expect(row).toContainText("today " + time);
      await page.reload();
      await page.locator(ready).waitFor();
      await expect(row).toContainText("today " + time);
      await row.scrollIntoViewIfNeeded();
      console.log(width, plan, "to", preference, result.status(), before, "to", before + 1, time);
    },
  },
  {
    name: "edit title on Plan",
    needs: ["accept after zone change"],
    async run({ page, width, user, rows, flow, button, api }) {
      const { plan, preference, date } = suggestionClocks.get(page)!;
      const source = "today:" + date;
      for (const { id } of await rows`select id from flow_proposals
        where user_id=${user.id} and from_id=${source} and status='pending'`)
        assert.equal((await api("today", "proposals.reject", { id })).status, 200);
      await rows`update day_plans set timezone=${plan} where user_id=${user.id} and local_date=${date}`;
      await rows`update user_preferences set time_zone=${preference} where user_id=${user.id}`;
      await flow("plan");
      await page.locator(".day-ideas > small").waitFor();
      const count = async () => (await rows`select count(*)::int as n from time_blocks
        where user_id=${user.id} and deleted_at is null`)[0].n;
      const before = await count();
      await button("Suggest my day").click();
      await page.locator(cards).first().waitFor();
      const [idea] = await rows`select id,title,payload from flow_proposals
        where user_id=${user.id} and from_id=${source} and status='pending'
        order by (payload->>'startsAtMs')::bigint desc limit 1`;
      const card = page.locator(cards).filter({ hasText: idea.title });
      const { startsAtMs, endsAtMs } = idea.payload;
      const range = "today " + await displayedTime(page, startsAtMs, plan) +
        " – " + await displayedTime(page, endsAtMs, plan) + " (" + plan + ")";
      await expect(card).toContainText(range, { useInnerText: true });
      await card.getByRole("button", { name: "Edit" }).click();
      const start = card.locator("input[name=time]");
      await expect(start).toHaveValue(calendar(plan).time(startsAtMs));
      await expect(start).toHaveAccessibleName(new RegExp("Start.*" + plan));
      const title = "Revised " + width;
      await card.getByLabel("Title").selectText();
      await page.keyboard.type(title, { delay: 50 });
      const response = page.waitForResponse(r => r.url().endsWith("/api/flow/today") &&
        r.request().postDataJSON().op === "proposals.accept");
      await card.getByRole("button", { name: "Save and accept" }).click();
      const result = await response;
      if ((await result.json()).overlap) assert.equal(await count(), before);
      assert.equal(await acceptedStatus(page, result), 200);
      assert.deepEqual(result.request().postDataJSON().payload, { ...idea.payload, title });
      assert.equal(await count(), before + 1);
      const [saved] = await rows`select b.id,b.title,b.starts_at_ms,b.ends_at_ms
        from time_blocks b join flow_proposals p on p.saved_id=b.id
        where b.user_id=${user.id} and p.id=${idea.id} and p.status='accepted'`;
      assert.equal(saved.title, title);
      assert.equal(Number(saved.starts_at_ms), startsAtMs);
      assert.equal(Number(saved.ends_at_ms), endsAtMs);
      const row = page.locator("[data-move-id='" + saved.id + "']");
      const accepted = page.locator(".proposal-card[data-status=accepted]").filter({ hasText: title });
      for (const reload of [false, true]) {
        if (reload) await page.reload();
        await expect(row).toContainText(range);
        await expect(accepted).toContainText(range, { useInnerText: true });
      }
      await row.scrollIntoViewIfNeeded();
      console.log(width, plan, preference, result.status(), before, "to", before + 1, range);
    },
  },
  ...(["plan", "today", "tomorrow"] as const).map((scenario): AreaStep => ({
    name: "suggestion day on " + scenario,
    needs: ["edit title on Plan"],
    async run({ page, width, user, rows, flow, propose }) {
      const move = scenario === "tomorrow";
      const fixture = suggestionClocks.get(page)!;
      const { plan, date, edit } = fixture;
      const preference = move ? plan : fixture.preference;
      const cal = calendar(plan);
      const target = move ? shift(date, 1) : date;
      await rows`update user_preferences set time_zone=${preference} where user_id=${user.id}`;
      const title = "Draft " + scenario + width;
      const startsAtMs = cal.at(date, fixture.start);
      const [idea] = await propose([{
        kind: "block", title, confidence: 0.8, why: "A quiet moment.",
        payload: { title, localDate: date, startMinute: minutes(fixture.start), durationMinutes: 15,
          startsAtMs, endsAtMs: startsAtMs + 900000 },
      }], { area: "coach", id: "today:" + date });
      await flow(scenario === "today" ? "today" : "plan");
      const card = page.locator(cards).filter({ hasText: title });
      await card.getByRole("button", { name: "Edit" }).click();
      const day = card.getByLabel("Day", { exact: true });
      const save = async () => {
        const response = page.waitForResponse(r => r.url().endsWith("/api/flow/today") &&
          r.request().postDataJSON().op === "proposals.accept");
        await card.getByRole("button", { name: "Save and accept" }).click();
        return acceptedStatus(page, await response);
      };
      const count = async () => (await rows`select count(*)::int as n from time_blocks
        where user_id=${user.id} and deleted_at is null`)[0].n;
      const before = await count();
      const revised = move ? title : "Evening " + scenario + width;
      if (move) {
        await expect(day).toHaveValue(date);
        await expect(card.getByText(/another day/)).toHaveCount(0);
        await day.focus();
        const [year, month, number] = target.split("-");
        await page.keyboard.type(month + number + year, { delay: 90 });
        await expect(day).toHaveValue(target);
      } else {
        await expect(card.locator('input[type=date]')).toHaveCount(0);
        await expect(day).toBeHidden();
        const note = card.getByText(/another day/);
        await expect(note).toBeVisible();
        await expect(note).toContainText(plan);
        await expect(note).toContainText(preference);
        const name = card.getByLabel("Title");
        const start = card.locator("input[name=time]");
        const minutes = card.getByLabel("Minutes");
        await name.selectText();
        await page.keyboard.type(revised, { delay: 50 });
        await start.focus();
        const twelve = await page.evaluate(() => new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12);
        await page.keyboard.type(twelve ? fixture.twelveHourKeys : edit.replace(":", ""), { delay: 90 });
        await minutes.selectText();
        await page.keyboard.type("2", { delay: 50 });
        await card.getByRole("button", { name: "Save and accept" }).click();
        await expect(card.getByRole("alert")).toContainText("5 to 720");
        await expect(name).toHaveValue(revised);
        await expect(start).toHaveValue(edit);
        await expect(minutes).toHaveValue("2");
        assert.equal(await count(), before);
        await minutes.selectText();
        await page.keyboard.type("20", { delay: 50 });
      }
      await card.screenshot({ path: `playwright-report/trim-${width}-${scenario}.jpg` });
      assert.equal(await save(), 200);
      assert.equal(await count(), before + 1);
      await page.reload();
      // The load summary and cards render together after open_day and proposals.list.
      await page.locator(".day-ideas > small").waitFor();
      const [saved] = await rows`select b.id,b.title,b.local_date::text as day,b.starts_at_ms,b.ends_at_ms
        from time_blocks b join flow_proposals p on p.saved_id=b.id
        where b.user_id=${user.id} and p.id=${idea.id} and p.status='accepted'`;
      assert.equal(saved.title, revised);
      assert.equal(saved.day, target);
      const expected = cal.at(target, move ? fixture.start : edit);
      assert.equal(Number(saved.starts_at_ms), expected);
      assert.equal(Number(saved.ends_at_ms), expected + (move ? 15 : 20) * 60000);
      const accepted = page.locator(".proposal-card[data-status=accepted]").filter({ hasText: revised });
      await expect(accepted).toContainText(move ? "tomorrow" : "today", { useInnerText: true });
      const row = move ? accepted : page.locator("[data-move-id='" + saved.id + "']");
      if (!move) {
        // Where three things meet, the third is behind "+1 more".
        const more = page.locator(`[data-more~="${saved.id}"]`);
        await expect(row.or(more)).toHaveCount(1);
        if (await more.count()) await more.click();
      }
      await expect(row).toContainText(revised);
      await row.scrollIntoViewIfNeeded();
      console.log(width, scenario, plan, preference, 200, before, "to", before + 1, saved.day);
    },
  })),
  {
    name: "open drafts past start on Plan and Today",
    needs: ["edit title on Plan"],
    async run({ page, width, user, rows, propose, flow }) {
      const { plan, preference, date } = suggestionClocks.get(page)!;
      const cal = calendar(plan);
      await rows`update user_preferences set time_zone=${preference} where user_id=${user.id}`;
      await page.clock.install();
      for (const screen of ["plan", "today"]) {
        // Only Today moves the feelings into the menu behind the person. Plan keeps them on the page.
        const inMenu = look && screen === "today";
        const label = screen + width;
        const start = Math.ceil((await page.evaluate(() => Date.now())) / 60000) * 60000 + 120000;
        const ideas = await propose(["Cancel ", "Keep ", "Reject "].map((prefix, index) => {
          const title = prefix + label;
          const startsAtMs = start + index * 600000;
          return {
            kind: "block" as const, title, confidence: 0.8, why: "A quiet moment.",
            payload: { title, localDate: date, startMinute: minutes(cal.time(startsAtMs)),
              durationMinutes: 5, startsAtMs, endsAtMs: startsAtMs + 300000 },
          };
        }), { area: "coach", id: "today:" + date });
        await flow(screen);
        const section = page.locator(".day-ideas");
        const suggest = section.getByRole("button", { name: "Suggest my day" });
        const card = (i: number) => section.locator(cards).filter({ hasText: ideas[i].title });
        const typeTitle = async (i: number, title: string) => {
          await card(i).getByRole("button", { name: "Edit" }).click();
          await card(i).getByLabel("Title").selectText();
          await page.keyboard.type(title, { delay: 50 });
          await expect(card(i).getByLabel("Title")).toHaveValue(title);
          await expect(suggest).toHaveCount(0);
        };
        await typeTitle(0, "Temporary");
        await page.clock.fastForward(180000);
        await expect(card(0).getByLabel("Title")).toHaveValue("Temporary");
        await expect(suggest).toHaveCount(0);
        await card(0).getByRole("button", { name: "Cancel" }).click();
        await expect(suggest).toBeVisible();
        const revised = "Saved draft " + label;
        await typeTitle(1, revised);
        await page.clock.fastForward(600000);
        await (inMenu ? openPersonMenu(page) : feeling(page).click());
        await expect(page.getByRole("button", { name: "Very low", exact: true })).toBeDisabled();
        await expect(page.getByRole("button", { name: "Low", exact: true })).toBeDisabled();
        await page.getByRole("button", { name: "Good", exact: true }).click();
        if (inMenu) await closePersonMenu(page);
        await page.locator(ready).waitFor();
        await card(2).getByRole("button", { name: "Reject" }).click();
        await expect(card(2)).toHaveCount(0);
        await page.locator(ready).waitFor();
        await expect(card(1).getByLabel("Title")).toHaveValue(revised);
        await expect(suggest).toHaveCount(0);
        await card(1).screenshot({ path: `playwright-report/draft-${width}-${screen}.jpg` });
        const response = page.waitForResponse(r => r.url().endsWith("/api/flow/today") &&
          r.request().postDataJSON().op === "proposals.accept");
        await card(1).getByRole("button", { name: "Save and accept" }).click();
        assert.equal(await acceptedStatus(page, await response), 200);
        await expect(suggest).toBeVisible();
        await (inMenu ? openPersonMenu(page) : feeling(page).click());
        await expect(page.getByRole("button", { name: "Very low", exact: true })).toBeEnabled();
        await (inMenu ? closePersonMenu(page) : page.keyboard.press("Escape"));
        await page.reload();
        const [saved] = await rows`select b.id,b.title,b.starts_at_ms from time_blocks b
          join flow_proposals p on p.saved_id=b.id where p.id=${ideas[1].id} and b.user_id=${user.id}`;
        assert.equal(saved.title, revised);
        assert.equal(Number(saved.starts_at_ms), start + 600000);
        await expect(page.locator("[data-move-id='" + saved.id + "']")).toContainText(revised);
        console.log(width, screen, "draft retained past start, Cancel restored suggestions, save 200");
      }
      await page.clock.setSystemTime(new Date());
    },
  },
  {
    name: "keyboard move across zones",
    needs: ["edit title on Plan"],
    async run({ page, width, user, rows, flow, button }) {
      const { plan, preference, date, start } = suggestionClocks.get(page)!;
      assert.notEqual(plan, preference);
      await rows`update day_plans set timezone=${plan} where user_id=${user.id} and local_date=${date}`;
      await rows`update user_preferences set time_zone=${preference} where user_id=${user.id}`;
      const cal = calendar(plan);
      const at = cal.at(date, start);
      const title = "Two clocks" + width;
      const [made] = await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
        values(${await fixtureBlock(rows, user.id, at, at + 1500000)},${user.id},${title},${date},${minutes(start)},25,${at},${at + 1500000},'focus','planned','user',1,1) returning id`;
      // Keep the last five minutes of the appointment inside the moved block.
      const target = at - 15 * 60000;
      const from = target - 5 * 60000;
      const until = target + 5 * 60000;
      const appointment = await fixtureBlock(rows, user.id, from, until);
      await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
        values(${appointment},${user.id},'Appointment',${date},${minutes(cal.time(from))},10,${from},${until},'focus','planned','user',1,1)`;
      await flow("today");
      const person = calendar(preference);
      await button("Move " + title).press("Enter");
      const field = page.getByLabel("New start");
      // The person reads and types their own clock. The plan keeps its own.
      const wanted = person.time(target);
      if (look) {
        await expect(startPicker(page)).toHaveAttribute("aria-label", pickerWords(person.time(at)));
        await typeStart(page, wanted);
      } else {
      await expect(field).toHaveValue(person.time(at));
      await field.focus();
      const twelve = await page.evaluate(() => new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12);
      const hour = Number(wanted.slice(0, 2));
      await page.keyboard.type((twelve ? String(hour % 12 || 12).padStart(2, "0") : wanted.slice(0, 2))
        + wanted.slice(3) + (twelve ? hour >= 12 ? "p" : "a" : ""), { delay: 90 });
      await expect(field).toHaveValue(wanted);
      }
      // Earlier suggestions can occupy the first minutes of the new slot.
      const move = JSON.stringify({ key: "block:" + made.id, start: target, end: target + 1500000 });
      const [{ result }] = await rows`select flow_today(${user.id},'check_time',${move}::text::jsonb) as result`;
      await button("Move time").press("Enter");
      const dialog = page.getByRole("dialog", { name: "Check the time", exact: true });
      await expect(dialog).toBeVisible();
      const lines = [];
      for (const hit of result.overlap.hits) {
        const time = await displayedTime(page, hit.at, preference);
        lines.push(`today ${time} overlaps “${hit.title}” by ${hit.minutes} ${hit.minutes === 1 ? "minute" : "minutes"}.`);
      }
      assert(lines.includes(`today ${await displayedTime(page, target, preference)} overlaps “Appointment” by 5 minutes.`));
      await expect(dialog.locator("p")).toHaveText(lines);
      await dialog.getByRole("button", { name: "Keep both", exact: true }).press("Enter");
      await page.getByText("Time moved.", { exact: true }).waitFor();
      for (const reload of [false, true]) {
        if (reload) await page.reload();
        const row = page.locator("[data-move-id='" + made.id + "']"), folded = page.locator("[data-more~='" + made.id + "']");
        await expect(row.or(folded).first()).toBeVisible();
        const time = "today " + await displayedTime(page, target, preference);
        // "Time moved." stands there before the day is drawn anew. Until then the block is in its old place, and then it can
        // be behind "+1 more". So it is looked for again within the same five seconds.
        await expect(async () => {
          if (!await row.isVisible() && await folded.isVisible()) await folded.click({ timeout: 1000 });
          await expect(row).toContainText(time, { timeout: 1000 });
        }).toPass({ timeout: 5000 });
      }
      await page.keyboard.press("Escape");
      const [saved] = await rows`select starts_at_ms,ends_at_ms,start_minute,local_date::text as day from time_blocks where id=${made.id}`;
      assert.equal(Number(saved.starts_at_ms), target);
      assert.equal(Number(saved.ends_at_ms), target + 1500000);
      assert.equal(saved.start_minute, minutes(start) - 15);
      assert.equal(saved.day, date);
      console.log(width, "keyboard", plan, "to", preference, start, wanted);
      await rows`update time_blocks set deleted_at=1 where id in (${made.id},${appointment})`;
    },
  },
  {
    name: "small day across zones, and what came in",
    needs: ["edit title on Plan"],
    async run({ page, width, user, other, rows, flow, button, api, propose }) {
      // The screen is one hour ahead of the plan, so just after midnight here is yesterday there.
      const { plan: preference, preference: plan, date } = suggestionClocks.get(page)!;
      await rows`update user_preferences set time_zone=${preference} where user_id=${user.id}`;
      const at = calendar(preference).startOfDay(date) + 10 * 60000;
      assert.equal(calendar(plan).date(at), shift(date, -1));
      const title = "Night" + width;
      const [task] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        values(${user.id},${title},'todo','high',1,1) returning id`;
      const [block] = await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,task_id,first_step,status,source,created_at,updated_at)
        values(${await fixtureBlock(rows, user.id, at, at + 1500000)},${user.id},${title},${shift(date, -1)},1390,25,${at},${at + 1500000},'task',${task.id},'Put the lamp on.','planned','user',1,1) returning id`;
      await rows`update day_plans set timezone=${plan},top_task_ids=array[${task.id}::uuid] where user_id=${user.id} and local_date=${date}`;
      const day = await api("today", "open_day", { date });
      assert.equal(day.data.plan.timezone, plan);
      assert(!JSON.stringify(day.data.blocks).includes(block.id));
      const [message] = await rows`insert into coach_outreach(user_id,kind,due_at,sent_at,body,state,once_key,created_at,updated_at)
        values(${user.id},'morning',${Date.now()},${Date.now()},${"A quiet hello " + width},'sent',${"look-" + width},1,1) returning id`;
      await flow("today");
      await feel(page, "Low");
      const small = page.locator(".small-steps");
      await expect(small.locator("li").first()).toContainText(title);
      await expect(small.locator(nextThing)).toContainText("Put the lamp on.");
      await page.locator(ready).waitFor();
      const bread = "Buy bread " + width;
      const [idea] = await propose([{ kind: "task", title: bread, payload: { title: bread }, confidence: 1, why: null }], { area: "capture", id: "look" });
      const accepted = await api("capture", "proposals.accept", { id: idea.id });
      assert.equal(accepted.status, 200);
      await page.reload();
      await expect(small.locator(nextThing)).toContainText("Put the lamp on.");
      // At some hours fewer tasks are of this day, and it is also folded behind "Pick another small thing".
      await expect(page.getByText(bread, { exact: true }).filter({ visible: true })).toHaveCount(0);
      await page.getByRole("button", { name: /more things? (is|are) waiting$/ }).click();
      await expect(page.locator("[data-task]").getByText(bread, { exact: true })).toBeVisible();
      await button("The coach left you a message").click();
      await expect(page.getByText("A quiet hello " + width, { exact: true })).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await button("Show the full day").click();
      await expect(page.locator(".today-day")).toBeVisible();
      await expect(page.locator(look ? ".look-hero" : ".today-three")).toBeVisible();
      const [kept] = await rows`select mood,mode from day_plans where user_id=${user.id} and local_date=${date}`;
      assert.deepEqual({ ...kept }, { mood: 2, mode: "small" });
      const [theirs] = await rows`select flow_today(${other.id},'open_day',jsonb_build_object('date',${date}::text)) as day`;
      assert(!JSON.stringify(theirs.day).includes(title));
      await feel(page, "Good");
      await page.locator(ready).waitFor();
      await rows`update coach_outreach set state='skipped' where id=${message.id}`;
      await rows`update day_plans set top_task_ids=null where user_id=${user.id} and local_date=${date}`;
      await rows`update time_blocks set deleted_at=1 where id=${block.id}`;
      await rows`update tasks set deleted_at=1 where user_id=${user.id} and id in (${task.id},${accepted.data.savedId})`;
    },
  },
  {
    name: "the rule says what is saved",
    needs: ["edit title on Plan"],
    async run({ page, width, user, rows, flow, button }) {
      const { plan, preference: zone, date, start } = suggestionClocks.get(page)!;
      await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      await rows`update day_plans set timezone=${zone},mood=4,mode='normal' where user_id=${user.id} and local_date=${date}`;
      // Only this step's own things stand on the rule. The others come back at the end.
      await rows`update time_blocks set deleted_at=7 where user_id=${user.id} and deleted_at is null`;
      await rows`update calendar_events set deleted_at=7 where user_id=${user.id} and deleted_at is null`;
      const at = calendar(plan).at(date, start) - 15 * 60000;
      // Their quiet hours lie on the other side of the clock, so that the hour of this walk changes nothing.
      const [quiet] = await rows`select quiet_from::text as "from",quiet_to::text as "to" from outreach_settings where user_id=${user.id}`;
      const hours = (from: string, to: string) => rows`update outreach_settings set quiet_from=${from}::time,quiet_to=${to}::time where user_id=${user.id}`;
      if (quiet) await hours(clock((minutes(calendar(plan).time(at)) + 720) % 1440), clock((minutes(calendar(plan).time(at)) + 780) % 1440));
      const add = async (title: string, from: number, long: number) => {
        const [made] = await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
          values(${await fixtureBlock(rows, user.id, from, from + long * 60000)},${user.id},${title},${date},${minutes(calendar(zone).time(from))},${long},${from},${from + long * 60000},'focus','planned','user',1,1) returning id`;
        return made.id as string;
      };
      const lunch = await add("Lunch" + width, at, 35);
      const trio: string[] = [];
      for (const title of ["Meet Ana", "Book train", "Collect bag"])
        trio.push(await add(title + width, at + 90 * 60000, 15));
      await flow("today");
      const row = page.locator("[data-move-id='" + lunch + "']");
      const saved = async (id: string) => (await rows`select starts_at_ms,ends_at_ms,updated_at from time_blocks where id=${id}`)[0];
      const honest = async (id: string, wanted: number, long: number) => {
        const now = await saved(id);
        assert.equal(Number(now.starts_at_ms), wanted);
        assert.equal(Number(now.ends_at_ms), wanted + long * 60000);
        const card = page.locator("[data-move-id='" + id + "']");
        await expect(card).toContainText("today " + await displayedTime(page, wanted, zone));
        await expect(card).toHaveAttribute("data-lifted", "false");
      };
      const top = () => row.evaluate((el) => (el as HTMLElement).offsetTop);
      await row.waitFor();
      const first = await top();
      const move = async (halves: number) => {
        const wait = page.waitForResponse((r) => r.url().endsWith("/api/flow/today") && r.request().postDataJSON().op === "move");
        await drag(page, "Lunch" + width, halves);
        assert.equal((await wait).status(), 200);
        await page.locator(ready).waitFor();
      };
      await move(1);
      await honest(lunch, at + 1800000, 35);
      await move(-1);
      await honest(lunch, at, 35);
      assert.equal(await top(), first);
      // Away by hand and back by the keyboard.
      await move(1);
      await button("Move Lunch" + width).press("Enter");
      const field = page.getByLabel("New start");
      if (look) {
        await typeStart(page, calendar(zone).time(at));
        await button("Move time").press("Enter");
        await expect(startPicker(page)).toHaveCount(0);
      } else {
      await field.fill(calendar(zone).time(at));
      await field.press("Enter");
      await expect(field).toHaveCount(0);
      }
      await page.locator(ready).waitFor();
      await honest(lunch, at, 35);
      assert.equal(await top(), first);
      // Letting go beside the rule writes nothing.
      const before = await saved(lunch);
      await drag(page, "Lunch" + width, 2, true);
      await expect(page.getByText("Not moved. You let go outside the day.", { exact: true })).toBeVisible();
      assert.deepEqual({ ...(await saved(lunch)) }, { ...before });
      await honest(lunch, at, 35);
      // The rule goes on behind the bar and below the window. What cannot be seen there moves nothing.
      const moves: string[] = [];
      const count = (r: { url(): string; postData(): string | null }) => {
        if (r.url().endsWith("/api/flow/today") && r.postData()?.includes('"move"')) moves.push(r.url());
      };
      page.on("request", count);
      const view = page.viewportSize()!;
      const places: { x?: number; y: number }[] = [{ y: view.height + 8 }];
      if (width === 390) {
        const bar = await (look ? page.locator(".dock button").last() : page.getByRole("button", { name: "More", exact: true }).last()).boundingBox();
        assert(bar);
        places.push({ x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 });
        // The coach's word is at most two lines, so the day begins on the first screen.
        const lines = await page.locator(look ? ".look-hero p[dir=auto]" : ".coach-says p").first().evaluate((el) => {
          const { lineHeight, paddingTop, paddingBottom } = getComputedStyle(el);
          return (el.getBoundingClientRect().height - Number.parseFloat(paddingTop) - Number.parseFloat(paddingBottom)) / Number.parseFloat(lineHeight);
        });
        assert(lines < 2.1, "coach's word has " + lines + " lines");
      }
      for (const place of places) {
        await page.reload();
        await row.waitFor();
        await fingerDrag(page, "Lunch" + width, place);
        await expect(page.getByText("Not moved. You let go outside the day.", { exact: true })).toBeVisible();
        await page.locator(ready).waitFor();
        assert.deepEqual({ ...(await saved(lunch)) }, { ...before });
        await honest(lunch, at, 35);
      }
      page.off("request", count);
      assert.deepEqual(moves, []);
      // Three things at one moment: two with a name, one behind "+1 more" with the same actions.
      const more = page.getByRole("button", { name: "+1 more at this time", exact: true });
      const hidden = (await more.getAttribute("data-more"))!;
      assert(trio.includes(hidden));
      for (const id of trio.filter((id) => id !== hidden)) {
        const name = page.locator("[data-move-id='" + id + "'] bdi");
        const [box, card] = [await name.boundingBox(), await page.locator("[data-move-id='" + id + "']").boundingBox()];
        assert(box && card && box.width >= 50 && box.x >= card.x && box.x + box.width <= card.x + card.width && box.y + box.height <= card.y + card.height);
        await expect(page.locator("[data-move-id='" + id + "']")).toContainText("today " + await displayedTime(page, at + 90 * 60000, zone));
      }
      await more.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: `playwright-report/together-${width}.png` });
      await more.click();
      const other = page.locator("[data-move-id='" + hidden + "']");
      await expect(other).toContainText("today " + await displayedTime(page, at + 90 * 60000, zone));
      await other.getByRole("button", { name: /^Move / }).click();
      if (look) {
        await typeStart(page, calendar(zone).time(at + 45 * 60000));
        await button("Move time").press("Enter");
      } else {
      await field.fill(calendar(zone).time(at + 45 * 60000));
      await field.press("Enter");
      }
      await expect(more).toHaveCount(0);
      await page.locator(ready).waitFor();
      await honest(hidden, at + 45 * 60000, 15);
      await page.reload();
      await page.locator(ready).waitFor();
      await honest(lunch, at, 35);
      await honest(hidden, at + 45 * 60000, 15);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      for (const id of [lunch, ...trio]) await rows`update time_blocks set deleted_at=1 where id=${id}`;
      await restoreDay(rows, user.id);
      if (quiet) await hours(quiet.from, quiet.to);
      console.log(width, "rule and row agree", zone, lunch);
    },
  },
  {
    name: "the date and the feeling never touch",
    needs: ["edit title on Plan"],
    async run({ page, width, flow, rows, user }) {
      const { preference: zone, date } = suggestionClocks.get(page)!;
      await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      const view = page.viewportSize()!;
      const [plan] = await rows`select id,mood,mode from day_plans where user_id=${user.id} and local_date=${date} and deleted_at is null`;
      for (const [mood, mode] of [[null, "normal"], [5, "normal"], [1, "small"]] as const) {
        await rows`update day_plans set mood=${mood},mode=${mode} where id=${plan.id}`;
        await flow("today");
        if (look) {
          // The feeling lies in the menu behind the person. What shares the line with the date now are the greeting, the link and the pill.
          await openPersonMenu(page);
          await expect(page.locator('.look-feelings [aria-pressed="true"]')).toHaveText(mood === null ? [] : [mood === 5 ? "Very good" : "Very low"]);
          await closePersonMenu(page);
          for (const wide of width === 390 ? [390, 320, 360, 430] : [1280, 1366]) {
            await page.setViewportSize({ width: wide, height: view.height });
            for (const longest of [false, true]) assert.deepEqual(await page.evaluate((longest) => {
              const time = document.querySelector(".page-head time")!;
              const was = time.firstChild!.nodeValue;
              if (longest) time.firstChild!.nodeValue = "Wednesday 30 September";
              const boxes = [time, document.querySelector(".page-head h1")!].flatMap((el) => {
                const words = document.createRange();
                words.selectNodeContents(el);
                return [...words.getClientRects()].filter((box) => box.width > 2);
              });
              const others = [...document.querySelectorAll(".look-pill, .page-head .help-link")].filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect());
              const apart = boxes.every((r) => others.every((b) => r.right <= b.left || r.bottom <= b.top + 1 || r.top >= b.bottom || r.left >= b.right));
              const below = document.querySelector("#flow-content > fieldset .look-hero, #flow-content > fieldset .today-small")!.getBoundingClientRect().top;
              const above = boxes.every((r) => r.bottom <= below + 1);
              time.firstChild!.nodeValue = was;
              return { apart, above, inside: others.every((b) => b.right <= innerWidth), sideways: document.documentElement.scrollWidth <= innerWidth };
            }, longest), { apart: true, above: true, inside: true, sideways: true }, `at ${wide}`);
          }
          await page.setViewportSize(view);
          continue;
        }
        await expect(feeling(page)).toHaveText(mood === null ? "How are you feeling?" : mood === 5 ? "Feeling very good" : "Feeling very low");
        // The feeling is there while the day is still read. The coach's word comes with the day.
        await page.locator(".coach-says").waitFor();
        for (const wide of width === 390 ? [390, 320, 360, 430] : [1280, 1366]) {
          await page.setViewportSize({ width: wide, height: view.height });
          for (const longest of [false, true]) {
            const found = await page.evaluate((longest) => {
              const time = document.querySelector(".page-head time")!;
              const was = time.firstChild!.nodeValue;
              if (longest) time.firstChild!.nodeValue = "Wednesday 30 September";
              const words = document.createRange();
              words.selectNodeContents(time);
              const button = document.querySelector(".day-feeling")!.getBoundingClientRect();
              const apart = [...words.getClientRects()].every((r) =>
                r.right <= button.left || r.bottom <= button.top + 1 || r.top >= button.bottom || r.left >= button.right);
              const coach = document.querySelector(".coach-says")!.getBoundingClientRect().top;
              time.firstChild!.nodeValue = was;
              return { apart, inside: button.right <= innerWidth, above: button.bottom <= coach + 6, sideways: document.documentElement.scrollWidth <= innerWidth };
            }, longest);
            assert.deepEqual(found, { apart: true, inside: true, above: true, sideways: true }, `at ${wide}`);
          }
        }
        await page.setViewportSize(view);
      }
      await rows`update day_plans set mood=${plan.mood},mode=${plan.mode} where id=${plan.id}`;
    },
  },
  {
    name: "a broken answer about habits leaves the rest of Today",
    needs: ["edit title on Plan"],
    async run({ page, width, flow, rows, user }) {
      const { date } = suggestionClocks.get(page)!;
      await rows`update day_plans set mood=4,mode='normal' where user_id=${user.id} and local_date=${date}`;
      const [habit] = await rows`insert into habits(user_id,name,cadence,created_at,updated_at) values(${user.id},${"Stretch" + width},'daily',1,1) returning id`;
      // Earlier fixtures were due at midnight in a different zone. They may all be left over here.
      const [task] = await rows`insert into tasks(user_id,title,status,priority,do_on,created_at,updated_at)
        values(${user.id},${"Read a page " + width},'todo','high',${date},1,1) returning id`;
      await page.route("**/api/flow/habits", (route) => route.fulfill({ contentType: "application/json", body: "{}" }));
      try {
        await flow("today").catch(() => {});
        await expect(page.locator(".today-rest").getByRole("alert")).toContainText("Could not load habits.");
        await expect(page.locator(look ? ".look-hero, .today-plan .look-row" : ".today-three li").first()).toBeVisible();
        await expect(page.locator(`[data-task="${task.id}"]`)).toHaveCount(1);
        await expect(page.locator(".today-day")).toBeVisible();
      } finally {
        await page.unroute("**/api/flow/habits");
      }
      await page.locator(".today-rest").getByRole("button", { name: "Reload", exact: true }).click();
      await expect(page.locator(".today-rest").getByText("Stretch" + width, { exact: true })).toBeVisible();
      await expect(page.locator(".today-rest").getByRole("alert")).toHaveCount(0);
      await rows`update habits set deleted_at=1 where id=${habit.id}`;
    },
  },
  {
    name: "a message line only with a message",
    needs: ["edit title on Plan"],
    async run({ page, width, user, rows, flow, button, api }) {
      const { preference: zone, date } = suggestionClocks.get(page)!;
      await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      const open = await rows`select id from coach_outreach where user_id=${user.id} and state='sent'`;
      await rows`update coach_outreach set state='opened' where user_id=${user.id} and state='sent'`;
      const now = Date.now();
      const from = now - 3600000;
      const [block] = await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
        values(${await fixtureBlock(rows, user.id, from, now - 1800000)},${user.id},${"Letters" + width},${date},0,30,${from},${now - 1800000},'focus','planned','user',1,1) returning id`;
      const body = "Time to start: Letters" + width;
      const [message] = await rows`insert into coach_outreach(user_id,kind,due_at,sent_at,body,target_id,state,once_key,created_at,updated_at)
        values(${user.id},'start',${from},${from},${body},${block.id},'sent',${"start:" + block.id + ":" + from},1,1) returning id`;
      await flow("today");
      await feel(page, "Low");
      await page.locator(".small-steps").waitFor();
      const inbox = () => page.waitForResponse((r) => r.url().endsWith("/api/flow/reach") && r.request().postDataJSON().op === "inbox");
      const line = button("The coach left you a message");
      const reload = async () => {
        const { data } = await api("reach", "inbox");
        assert.equal(data.items.find((i: { id: string }) => i.id === message.id)?.state, "sent");
        // Away first, so the answer that is waited for is the new page's own.
        await page.goto("about:blank");
        const answer = inbox();
        await flow("today");
        assert.equal((await answer).status(), 200);
        await page.locator(".small-steps").waitFor();
        await page.locator(ready).waitFor();
      };
      // The time is over: the message is still in the list, and nothing here promises it.
      await reload();
      await page.waitForTimeout(500);
      await expect(line).toHaveCount(0);
      // The same message while its time runs: one press opens it.
      await fixtureBlock(rows, user.id, from, now + 1800000, block.id);
      await rows`update time_blocks set ends_at_ms=${now + 1800000} where id=${block.id}`;
      await reload();
      await line.click();
      const card = page.locator(".reach-card").getByText(body, { exact: true });
      await expect(card).toBeVisible();
      // Answered somewhere else while this page stays open: the line opens the message or is gone, never an empty place.
      assert.equal((await api("reach", "answer", { id: message.id, action: "skip" })).status, 200);
      assert.equal((await rows`select state from coach_outreach where id=${message.id}`)[0].state, "skipped");
      await line.click();
      await expect(card).toBeHidden();
      await line.click();
      await expect(card).toBeVisible();
      const look = inbox();
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      assert.equal((await look).status(), 200);
      await expect(line).toHaveCount(0);
      await expect(page.locator(".today-message")).toBeHidden();
      await feel(page, "Good");
      await page.locator(ready).waitFor();
      await rows`update coach_outreach set state='opened' where id=${message.id}`;
      for (const { id } of open) await rows`update coach_outreach set state='sent' where id=${id}`;
      await rows`update time_blocks set deleted_at=1 where id=${block.id}`;
    },
  },
  {
    name: "a drag across noon saves the tick it lies on",
    needs: ["edit title on Plan"],
    async run({ page, width, user, rows, flow }) {
      // A clock where it is ten in the morning now, so noon is ahead at any hour.
      const ahead = 10 - new Date().getUTCHours();
      const offset = ahead < -12 ? ahead + 24 : ahead;
      const zone = offset ? `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}` : "Etc/GMT";
      const cal = calendar(zone);
      const date = cal.date();
      await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      await rows`update time_blocks set deleted_at=7 where user_id=${user.id} and deleted_at is null`;
      await rows`update calendar_events set deleted_at=7 where user_id=${user.id} and deleted_at is null`;
      const ids: string[] = [];
      for (const [title, time, long] of [["Morning", "11:15", 15], ["Tea", "11:45", 15], ["Lunch", "12:00", 35], ["Walk", "14:00", 60]] as const) {
        const from = cal.at(date, time);
        const [made] = await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
          values(${await fixtureBlock(rows, user.id, from, from + long * 60000)},${user.id},${title + width},${date},${minutes(time)},${long},${from},${from + long * 60000},'focus','planned','user',1,1) returning id`;
        ids.push(made.id);
      }
      await flow("today");
      if (await page.locator(".today-small").count()) await feel(page, "Good");
      const card = page.locator("[data-move-id='" + ids[0] + "']");
      await card.waitFor();
      await page.locator(ready).waitFor();
      if (width === 390) {
        const start = await displayedTime(page, cal.at(date, "15:00"), zone);
        const end = await displayedTime(page, cal.at(date, "18:00"), zone);
        const afternoon = page.locator(".rule-part").filter({ hasText: "Afternoon" });
        await expect(afternoon.locator(".rule-empty").last()).toHaveText(`Free from ${start.replace(/ PM$/i, "")} to ${end}`);
      }
      for (const time of ["13:00", "11:00"]) {
        const wanted = cal.at(date, time);
        const place = () => card.evaluate((el, wanted) => {
          const hour = (r: HTMLElement) => (r.getBoundingClientRect().height / Number(r.dataset.long)) * Number(r.dataset.hour);
          const ruler = [...document.querySelectorAll<HTMLElement>("[data-rule]")].find((r) => Number(r.dataset.start) <= wanted && wanted < Number(r.dataset.end))!;
          const handle = el.querySelector(".rule-handle")!.getBoundingClientRect();
          return {
            card: el.getBoundingClientRect().top, x: handle.left + handle.width / 2, y: handle.top + 12,
            tick: ruler.getBoundingClientRect().top + ((wanted - Number(ruler.dataset.start)) / 3600000) * hour(ruler),
          };
        }, wanted);
        await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const from = await place();
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(from.x, from.y + from.tick - from.card, { steps: 6 });
        await expect.poll(async () => { const now = await place(); return Math.abs(now.card - now.tick); }).toBeLessThan(3);
        const answer = page.waitForResponse((r) => r.url().endsWith("/api/flow/today") && r.request().postDataJSON().op === "move");
        await page.mouse.up();
        assert.equal((await answer).status(), 200);
        await page.locator(ready).waitFor();
        const [saved] = await rows`select starts_at_ms,ends_at_ms from time_blocks where id=${ids[0]}`;
        assert.equal(Number(saved.starts_at_ms), wanted);
        assert.equal(Number(saved.ends_at_ms), wanted + 900000);
        await expect(card).toContainText("today " + await displayedTime(page, wanted, zone));
      }
      for (const id of ids) await rows`update time_blocks set deleted_at=1 where id=${id}`;
      await restoreDay(rows, user.id);
    },
  },
  {
    name: "an unchanged start keeps its instant when the clock changes",
    needs: ["edit title on Plan"],
    async run({ page, width, user, rows, flow, button }) {
      const zone = "America/New_York";
      await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      try {
        for (const [date, now, first, second] of [
          // The first 01:45 and the second 01:15. In March 01:45 and 03:15.
          ["2026-11-01", "2026-11-01T04:45:00Z", "2026-11-01T05:45:00Z", "2026-11-01T06:15:00Z"],
          ["2026-03-08", "2026-03-08T05:45:00Z", "2026-03-08T06:45:00Z", "2026-03-08T07:15:00Z"],
        ]) {
          const title = "Night" + date + width;
          const [block] = await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
            values(${await fixtureBlock(rows, user.id, Date.parse(first), Date.parse(first) + 900000)},${user.id},${title},${date},105,15,${Date.parse(first)},${Date.parse(first) + 900000},'focus','planned','user',1,1) returning id`;
          await page.clock.setSystemTime(new Date(now));
          await flow("today");
          const instant = async () => Number((await rows`select starts_at_ms from time_blocks where id=${block.id}`)[0].starts_at_ms);
          const confirm = async () => {
            await button("Move " + title).press("Enter");
            const field = page.getByLabel("New start");
            const answer = page.waitForResponse((r) => r.url().endsWith("/api/flow/today") && r.request().postDataJSON().op === "move");
            await (look ? button("Move time") : field).press("Enter");
            assert.equal((await answer).status(), 200);
            await expect(look ? startPicker(page) : field).toHaveCount(0);
            await page.locator(ready).waitFor();
          };
          await confirm();
          assert.equal(await instant(), Date.parse(first));
          await drag(page, title);
          await page.getByText("Time moved.", { exact: true }).waitFor();
          await page.locator(ready).waitFor();
          assert.equal(await instant(), Date.parse(second));
          await confirm();
          assert.equal(await instant(), Date.parse(second));
          await rows`update time_blocks set deleted_at=1 where id=${block.id}`;
        }
      } finally {
        await page.clock.setSystemTime(new Date());
      }
    },
  },
  {
    name: "saved edits across zones",
    async run({ user, rows, propose, width }) {
      const { dayProposal } = await import("../../apps/web/components/flow/Plan");
      const { editFields, editedPayload } = await import("../../apps/web/components/flow/ProposalCard");
      // Reach schedules its own blocks in the week ahead.
      let date = shift(calendar("UTC").date(), 14);
      for (const [plan, preference] of [
        ["Europe/Paris", "Europe/London"], ["Europe/London", "Europe/Paris"],
        ["UTC", "Etc/GMT-1"], ["Etc/GMT-1", "UTC"],
      ]) {
        date = shift(date, 1);
        await rows`insert into day_plans(user_id,local_date,timezone,status,created_at,updated_at)
          values(${user.id},${date},${plan},'draft',1,1)`;
        await rows`update user_preferences set time_zone=${preference} where user_id=${user.id}`;
        const start = calendar(plan).at(date, "11:15");
        for (const edit of ["title", "minutes", "time"]) {
          const [card] = await propose([{
            kind: "block", title: "Read", confidence: 0.8, why: "A quiet moment.",
            payload: { title: "Read", localDate: date, startMinute: 675, durationMinutes: 15,
              startsAtMs: start, endsAtMs: start + 900000 },
          }], { area: "coach", id: "today:" + date });
          const { proposal, cal } = dayProposal(card, plan, preference, "plan");
          const fields = Object.fromEntries(editFields(proposal, cal).map(f => [f.name, f.value]));
          fields[edit] = edit === "title" ? "Draw" : edit === "minutes" ? "20" : "11:25";
          const input = { id: card.id, payload: editedPayload(proposal, fields, cal) };
          const accept = async () => (await rows`select flow_proposal(${user.id},'accept',${JSON.stringify(input)}::text::jsonb) as result`)[0];
          let out = await accept();
          if (edit !== "title") {
            // Each edit deliberately overlaps the first proposal on this day.
            const { overlap } = out.result;
            assert.equal(overlap.hits.length, edit === "minutes" ? 1 : 2);
            assert.deepEqual(overlap.hits.map((hit: { minutes: number }) => hit.minutes).sort((a: number, b: number) => a - b), edit === "minutes" ? [15] : [5, 10]);
            assert(!out.result.savedId);
            const review = JSON.stringify({ ...overlap, keep: overlap.hits });
            const [decision] = await rows`select flow_today(${user.id},'check_time',${review}::text::jsonb) as result`;
            assert.deepEqual(decision.result, {});
            out = await accept();
          }
          assert(out.result.savedId, out.result.error);
          const [saved] = await rows`select title,starts_at_ms,ends_at_ms,start_minute from time_blocks
            where user_id=${user.id} and id=${out.result.savedId} and deleted_at is null`;
          const expected = start + (edit === "time" ? 600000 : 0);
          assert.equal(saved.title, edit === "title" ? "Draw" : "Read");
          assert.equal(saved.start_minute, edit === "time" ? 685 : 675);
          assert.equal(Number(saved.starts_at_ms), expected);
          assert.equal(Number(saved.ends_at_ms), expected + (edit === "minutes" ? 1200000 : 900000));
        }
        console.log(width, plan, preference, "SQL title, minutes, start saved");
      }
    },
  },
  {
    name: "restore browser and plan clocks",
    async run({ page, rows, user }) {
      const session = overrides.get(page);
      if (session) {
        await session.send("Emulation.setTimezoneOverride", { timezoneId: "" });
        await session.detach();
        overrides.delete(page);
      }
      const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      await rows`update day_plans set timezone=${zone}
        where user_id=${user.id} and local_date=${calendar(zone).date()} and deleted_at is null`;
    },
  },
  {
    name: "no dose in the suggestions",
    needs: ["restore browser and plan clocks"],
    async run({ page, width, user, rows, api, flow }) {
      // Leave space for an actual proposal even near midnight, after the earlier drag tests.
      const original = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      const { plan: zone, date } = suggestionClock(Date.now());
      const cal = calendar(zone);
      const [before] = await rows`select timezone,top_task_ids from day_plans
        where user_id=${user.id} and local_date=${date} and deleted_at is null`;
      await rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      try {
        const title = "Take my allergy pill at 8 " + width;
        const from = "today:" + date;
        for (const { id } of await rows`select id from flow_proposals
          where user_id=${user.id} and from_id=${from} and status='pending'`)
          await api("today", "proposals.reject", { id });
        // The first task that SQL would choose.
        const [task] = await rows`insert into tasks(user_id,title,status,priority,due_at,created_at,updated_at)
          values(${user.id},${title},'todo','high',${cal.startOfDay(date)},0,0) returning id`;
        await rows`update day_plans set timezone=${zone},top_task_ids=array[${task.id}::uuid]
          where user_id=${user.id} and local_date=${date} and deleted_at is null`;
        const out = await api("today", "suggest_day", { date });
        assert.equal(out.status, 200);
        assert(!JSON.stringify(out.data).includes(title));
        const made = await rows`select status from flow_proposals where user_id=${user.id} and title=${title}`;
        assert(made.length > 0 && made.every((card: { status: string }) => card.status === "rejected"));
        await flow("today");
        await page.locator(ready).waitFor();
        await expect(page.locator(cards).filter({ hasText: title })).toHaveCount(0);
        // The person's own task is still theirs.
        const [own] = await rows`select title,status from tasks where user_id=${user.id} and title=${title} and deleted_at is null`;
        assert.deepEqual({ ...own }, { title, status: "todo" });
        await rows`update tasks set deleted_at=1 where user_id=${user.id} and title=${title}`;
      } finally {
        await rows`update user_preferences set time_zone=${original} where user_id=${user.id}`;
        if (before) await rows`update day_plans set timezone=${before.timezone},top_task_ids=${before.top_task_ids}::uuid[]
          where user_id=${user.id} and local_date=${date} and deleted_at is null`;
      }
    },
  },
  {
    name: "Quick add tomorrow, a brain dump today and a deadline that stays",
    async run({ page, flow, rows, user, other, width, button, propose, api }) {
      await flow("tasks");
      const title = "Plant beans " + width;
      const date = page.locator(".quick-add input[name=do]");
      const today = look ? await plannedDay(page) : await date.inputValue();
      const tomorrow = shift(today, 1);
      await page.getByLabel("Quick add", { exact: true }).fill(title);
      await (look ? chooseDay(page, tomorrow) : date.fill(tomorrow));
      await button("Add task").click();
      await page.locator("[data-task]").getByText(title, { exact: true }).waitFor();
      const read = async () => (await rows`select id,do_on::text as day,due_at from tasks
        where user_id=${user.id} and title=${title} and deleted_at is null`)[0];
      const task = await read();
      assert.equal(task.day, tomorrow);
      assert.equal(task.due_at, null);
      const dump = "Find a pot " + width;
      const [card] = await propose([{ kind: "task", title: dump, payload: { title: dump, doOn: today },
        confidence: 1, why: null }], { area: "capture", id: "today-plan" });
      const accepted = await api("capture", "proposals.accept", { id: card.id });
      assert.equal(accepted.status, 200);
      const [saved] = await rows`select do_on::text as day,due_at from tasks where user_id=${user.id} and id=${accepted.data.savedId}`;
      assert.equal(saved.day, today);
      assert.equal(saved.due_at, null);
      await flow("plan");
      await expect(page.locator("#plan-pick-" + accepted.data.savedId)).toHaveCount(1);
      // Every open task can be picked. What is planned for later comes last.
      await expect(page.locator("#plan-pick-" + task.id)).toHaveCount(1);
      const picks = await page.locator("[id^=plan-pick-]").evaluateAll((all) => all.map((one) => one.id));
      assert(picks.indexOf("plan-pick-" + accepted.data.savedId) < picks.indexOf("plan-pick-" + task.id));
      await flow("today");
      const line = page.locator('[data-task="' + task.id + '"]');
      const unfold = async () => { if (look && await page.getByRole("button", { name: /^\d+ more$/ }).count()) await showMore(page); };
      await unfold();
      await expect(page.locator('[data-task="' + accepted.data.savedId + '"]')).toBeVisible();
      await expect(line).toHaveCount(0);
      await rows`update tasks set do_on=${today} where id=${task.id}`;
      assert.equal((await read()).day, today);
      await flow("today");
      await unfold();
      await expect(line).toBeVisible();
      const due = calendar("UTC").at(shift(today, 3), "15:45");
      await rows`update tasks set do_on=${shift(today, -1)},due_at=${due} where id=${task.id}`;
      await flow("today");
      await button("Left over from before").click();
      if (look) {
        // The same two moves behind the three dots: on Today to tomorrow, and on Tasks back to today.
        await choose(page, title, "Tomorrow");
        await expect.poll(async () => (await read()).day).toBe(tomorrow);
        assert.equal(Number((await read()).due_at), due);
        await flow("tasks");
        await choose(page, title, "Do it today");
        await expect.poll(async () => (await read()).day).toBe(today);
        await flow("today");
        await unfold();
      } else {
      await line.getByRole("button", { name: "Tomorrow", exact: true }).click();
      await expect(line).toHaveCount(0);
      assert.equal((await read()).day, tomorrow);
      assert.equal(Number((await read()).due_at), due);
      await page.locator("output").getByRole("button", { name: "Bring to today" }).click();
      }
      await expect(line).toBeVisible();
      assert.equal((await read()).day, today);
      assert.equal(Number((await read()).due_at), due);
      const [privateDay] = await rows`select flow_today(${other.id},'open_day',jsonb_build_object('date',${today}::text)) as day`;
      for (const id of [task.id, accepted.data.savedId]) assert(!JSON.stringify(privateDay.day).includes(id));
    },
  },
  {
    name: "a task with only a day keeps its day in another time zone",
    needs: ["restore browser and plan clocks"],
    async run({ page, flow, rows, user, width, button }) {
      const [before] = await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
      const zoned = (zone: string) => rows`update user_preferences set time_zone=${zone} where user_id=${user.id}`;
      const berlin = calendar("Europe/Berlin");
      const title = "Return the key " + width;
      const hour = /\d:\d\d/;
      try {
        await zoned("Europe/Berlin");
        const day = shift(berlin.date(), 3);
        const [task] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
          values(${user.id},${title},'todo','medium',1,1) returning id`;
        const read = async () => (await rows`select due_on::text as day,due_at from tasks where id=${task.id}`)[0];
        const row = page.locator('[data-task="' + task.id + '"]');
        const sheet = page.getByRole("dialog", { name: "Task details" });
        // The person picks a day in the form.
        const pick = async () => {
          await flow("tasks");
          await row.getByRole("button", { name: title, exact: true }).click();
          await (look ? pickIn(page, sheet.getByRole("button", { name: /^Must be done by: / }), day) : sheet.locator("input[name=due]").fill(day));
          await sheet.getByRole("button", { name: "Save", exact: true }).click();
          await expect(sheet).toHaveCount(0);
        };
        await pick();
        assert.deepEqual({ ...(await read()) }, { day, due_at: String(berlin.at(day)) });
        for (const zone of ["Asia/Jerusalem", "America/Los_Angeles", "UTC"]) {
          await zoned(zone);
          await flow("tasks");
          if (look) {
            // The line is short for the eye and whole for a screen reader.
            await expect(row.locator(".look-row-note .sr-only")).toHaveText("by " + words(zone).day(day));
            await expect(row).not.toContainText(hour);
            await flow("calendar");
            if (width === 390) { await button("More for the calendar").click(); await page.getByRole("menuitem", { name: /^Not planned yet/ }).click(); }
            const loose = page.locator(".cal-loose li").filter({ hasText: title });
            await expect(loose.locator("small")).toHaveText("By " + new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
            continue;
          }
          await expect(row.locator("small")).toHaveText("by " + words(zone).day(day));
          await flow("calendar");
          if (width === 390) await button("Not planned yet").click();
          const place = page.locator(".cal-task").filter({ hasText: title });
          await expect(place).toContainText("by " + words(zone).day(day));
          await expect(place).not.toHaveText(hour);
        }
        // Saving something else from here moves nothing.
        await flow("tasks");
        await row.getByRole("button", { name: title, exact: true }).click();
        await sheet.locator("textarea[name=description]").fill("By the door");
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        await expect(sheet).toHaveCount(0);
        assert.deepEqual({ ...(await read()) }, { day, due_at: String(berlin.at(day)) });
        // Code that knows only the moment has chosen one, also when it is the same. The day goes, and the hour shows.
        for (const at of [berlin.at(day), calendar("UTC").at(day, "15:45")]) {
          await rows`update tasks set due_on=${day} where id=${task.id}`;
          await rows`update tasks set due_at=${at} where id=${task.id}`;
          assert.deepEqual({ ...(await read()) }, { day: null, due_at: String(at) });
          await flow("tasks");
          await expect(row.locator(look ? ".look-row-note" : "small")).toHaveText(hour);
        }
        // Due today in Los Angeles is on Today there, without an hour.
        await zoned("America/Los_Angeles");
        const today = calendar("America/Los_Angeles").date();
        await rows`update tasks set due_at=${berlin.at(today)},due_on=${today} where id=${task.id}`;
        await flow("today");
        // In the new look it is the next thing on its card, with its day right under it, or a line of the list.
        const due = look ? page.locator(`.look-hero[data-task="${task.id}"] ~ .today-facts[data-due], .look-row[data-task="${task.id}"] .look-row-note > [aria-hidden]`).first() : row.first();
        await (look ? expect(due).toHaveText("By today") : expect(due).toContainText("by today"));
        await expect(due).not.toHaveText(hour);
        await rows`update tasks set deleted_at=1 where id=${task.id}`;
      } finally {
        await rows`update user_preferences set time_zone=${before.time_zone} where user_id=${user.id}`;
      }
    },
  },
  {
    name: "two tabs keep the first planning write and reject the stale one",
    async run({ page, flow, rows, user }) {
      const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      const cal = calendar(zone), today = cal.date(), yesterday = shift(today, -1);
      const due = cal.at(yesterday, "11:15");
      const [task] = await rows`insert into tasks(user_id,title,status,priority,due_at,created_at,updated_at)
        values(${user.id},'Two tabs','todo','medium',${due},1,1) returning id`;
      const read = async () => (await rows`select do_on::text as day,due_at,updated_at,status from tasks
        where user_id=${user.id} and id=${task.id}`)[0];
      const second = await page.context().newPage();
      try {
        for (const action of ["Tomorrow", "Bring to today", "No date", "Let it go"]) {
          for (const clear of [false, true]) {
            // Without a day there is none to take away, so the new look does not offer it.
            if (look && action === "No date" && !clear) continue;
            await rows`update tasks set do_on=${clear ? yesterday : null},updated_at=updated_at+1 where id=${task.id}`;
            await flow("today");
            await second.goto(page.url());
            const control = (tab: Page, name: string) =>
              tab.locator('[data-task="' + task.id + '"]').getByRole("button", { name, exact: true });
            for (const tab of [page, second]) {
              await tab.locator(ready).waitFor();
              await tab.getByRole("button", { name: "Left over from before", exact: true }).click();
              if (look) await tab.locator('[data-task="' + task.id + '"] .look-more').waitFor();
              else await control(tab, action).waitFor();
            }
            // In the new look the four moves lie behind the three dots of the line, in other words.
            const press = async (tab: Page, name: string) => {
              if (!look) return control(tab, name).click();
              await tab.locator('[data-task="' + task.id + '"] .look-more').click();
              await tab.getByRole("menuitem", { name: { "Bring to today": "Do it today", "No date": "Let it wait, no day" }[name] ?? name, exact: true }).click();
            };
            await press(second, clear ? "No date" : "Tomorrow");
            if (look) await expect.poll(async () => (await read()).day).toBe(clear ? null : shift(today, 1));
            else await second.getByText(clear ? /^Still due / : /^Planned for tomorrow/).waitFor();
            const saved = await read();
            assert.equal(saved.day, clear ? null : shift(today, 1));
            assert.equal(Number(saved.due_at), due);
            await press(page, action);
            await page.getByText("This record changed or expired. Reload to continue.").waitFor();
            assert.deepEqual(await read(), saved);
            await expect(page.locator(".saved")).toHaveCount(0);
            // Recover from the intentional conflict before using the menu again.
            await page.locator("#flow-error").getByRole("button", { name: "Reload" }).click();
            await page.locator(ready).waitFor();
            await expect(page.locator("#flow-error")).toHaveCount(0);
            await expect(page.locator('[data-task="' + task.id + '"]')).toHaveCount(clear ? 1 : 0);
          }
        }
      } finally {
        await second.close();
      }
    },
  },
  ...domainSteps,
];
// The new look does everything the look before did, and then has steps of its own.
export const steps = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" ? [...before, ...freshSteps] : before;
