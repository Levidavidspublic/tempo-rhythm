// Browser steps of the reach area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=reach bun scripts/tempo-walk.ts
// The tick moves through future days. Only the live expiry check advances the screen clock.
import assert from "node:assert/strict";
import { expect, type Locator } from "@playwright/test";
import { calendar, minutes, shift } from "../../apps/web/lib/insforge/flow/dates";
import type { AreaStep, AreaWalk } from "../tempo-walk";

async function clock({ page }: AreaWalk) {
	const cal = calendar(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
	return { today: cal.date(), at: (ahead: number, time: string) => cal.at(shift(cal.date(), ahead), time) };
}
/** Puts blocks in the calendar the way an accepted proposal does. */
async function blocks(walk: AreaWalk, ahead: number, items: { title: string; time: string; taskId?: string }[]) {
	const { today, at } = await clock(walk);
	const made = await walk.propose(
		items.map(({ title, time, taskId }) => {
			const startsAtMs = at(ahead, time);
			const payload = {
				title,
				localDate: shift(today, ahead),
				startMinute: minutes(time),
				durationMinutes: 30,
				startsAtMs,
				endsAtMs: startsAtMs + 30 * 60_000,
				kind: "task",
				...(taskId && { taskId }),
			};
			return { kind: "block" as const, title, payload, confidence: 1, why: null };
		}),
	);
	for (const { id } of made) assert.equal((await walk.api("reach", "proposals.accept", { id })).status, 200);
}
/** Wakes the coach twice for one moment, as a scheduler may, and reads back what was saved as sent. */
async function twice(walk: AreaWalk, ahead: number, time: string) {
	const now = (await clock(walk)).at(ahead, time);
	const before = await walk.rows`select id from coach_outreach where user_id = ${walk.user.id} and sent_at = ${now}`;
	assert.equal(before.length, 0);
	for (let i = 0; i < 2; i++) assert.deepEqual((await walk.tick(now)).data, { ok: true, reach: "ok", jobs: "ok", updates: "ok" });
	return walk.rows`select id, kind, body, state from coach_outreach where user_id = ${walk.user.id} and sent_at = ${now}`;
}
/** Opens a screen and waits until the coach's messages are on it. Before that, "nothing there" proves nothing. */
async function opens(walk: AreaWalk, path: string) {
	await walk.flow(path);
	await walk.page.locator(".reach[data-loaded]").waitFor({ state: "attached" });
	if (path === "notifications") await walk.page.locator(".reach-times").waitFor();
}
/**
 * Shows today's wrap-up on Today, at 20:31 of today. The message moves to today, because the ticks run days ahead, and
 * only the open page gets the hour: a page loaded at another hour would find its session over.
 */
async function inEvening(walk: AreaWalk, id: string, look: () => Promise<unknown>) {
	const { at } = await clock(walk);
	const { page, rows } = walk;
	const [{ sent_at: before }] = await rows`select sent_at from coach_outreach where id = ${id}`;
	// As when a browser message comes in: only the coach's messages are read again, not the session.
	const again = () => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message")));
	try {
		await rows`update coach_outreach set sent_at = ${at(0, "20:30")} where id = ${id}`;
		await opens(walk, "today");
		await page.clock.setSystemTime(new Date(at(0, "20:31")));
		await again();
		await look();
	} finally {
		await page.clock.setSystemTime(new Date());
		await rows`update coach_outreach set sent_at = ${before} where id = ${id}`;
	}
}
/** Presses one key after the other, as a person does. */
async function types({ page }: AreaWalk, field: Locator, text: string, delay = 0) {
	await field.focus();
	// A time field starts at its hours. A text field starts with what is in it.
	if ((await field.getAttribute("type")) !== "time") await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.type(text, { delay });
}
const card = ({ page }: AreaWalk) => page.locator(".reach-card");
const tap = (walk: AreaWalk, name: string) => card(walk).getByRole("button", { name, exact: true }).click();
const state = async ({ rows }: AreaWalk, id: string) => (await rows`select state from coach_outreach where id = ${id}`)[0].state;
async function sees(walk: AreaWalk, body: string) {
	await opens(walk, "today");
	await expect(card(walk).locator(".reach-said")).toHaveText(body);
	await fits(walk);
}
async function fits({ page }: AreaWalk) {
	if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow reach");
}

export const steps: AreaStep[] = [
	{
		name: "zone",
		run: async (walk) => {
			await walk.flow("today");
			const zone = await walk.page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
			await expect
				.poll(async () => (await walk.rows`select timezone from outreach_settings where user_id = ${walk.user.id}`)[0]?.timezone)
				.toBe(zone);
		},
	},
	{
		name: "morning",
		needs: ["zone"],
		run: async (walk) => {
			const title = `Water the garden ${walk.width}`;
			const [task] = await walk.propose([{ kind: "task", title, payload: { title }, confidence: 1, why: null }]);
			const { data } = await walk.api("reach", "proposals.accept", { id: task.id });
			await blocks(walk, 2, [{ title, time: "10:00", taskId: data.savedId }]);
			assert.equal((await twice(walk, 2, "08:29")).length, 0);
			const sent = await twice(walk, 2, "08:30");
			assert.equal(sent.length, 1);
			assert.equal(sent[0].kind, "morning");
			assert(sent[0].body.includes(title));
			await sees(walk, sent[0].body);
		},
	},
	{
		name: "open the plan",
		needs: ["morning"],
		run: async (walk) => {
			const [{ id }] = await walk.rows`select id from coach_outreach where user_id = ${walk.user.id} and kind = 'morning' and state = 'sent' order by sent_at desc limit 1`;
			await tap(walk, "See my plan");
			await expect(walk.page).toHaveURL(walk.beta + "/plan");
			assert.equal(await state(walk, id), "opened");
		},
	},
	{
		name: "start",
		needs: ["open the plan"],
		run: async (walk) => {
			const sent = await twice(walk, 2, "10:00");
			assert.equal(sent.length, 1);
			assert.equal(sent[0].kind, "start");
			await sees(walk, sent[0].body);
			await tap(walk, "In 10 minutes");
			await expect(card(walk)).toHaveCount(0);
			assert.equal(await state(walk, sent[0].id), "snoozed");
			assert.equal((await twice(walk, 2, "10:09")).length, 0);
			const again = await twice(walk, 2, "10:10");
			assert.deepEqual(again.map((r: { id: string }) => r.id), [sent[0].id]);
			await sees(walk, sent[0].body);
		},
	},
	{
		name: "start it",
		needs: ["start"],
		run: async (walk) => {
			await tap(walk, "Start");
			await expect(walk.page).toHaveURL(walk.beta + "/tracking");
		},
	},
	{
		name: "evening",
		needs: ["start"],
		run: async (walk) => {
			const { at } = await clock(walk);
			const title = `Water the garden ${walk.width}`;
			await walk.rows`update tasks set status = 'done', completed_at = ${at(2, "10:40")} where user_id = ${walk.user.id} and title = ${title}`;
			const sent = await twice(walk, 2, "20:30");
			assert.equal(sent.length, 1);
			assert.equal(sent[0].kind, "evening");
			assert(sent[0].body.includes(title));
			await inEvening(walk, sent[0].id, async () => {
				await expect(card(walk).locator(".reach-said")).toHaveText(sent[0].body);
				await fits(walk);
			});
			// Three moments, three rows, in that day.
			const day = await walk.rows`select kind from coach_outreach where user_id = ${walk.user.id} and sent_at >= ${at(2, "00:00")} and sent_at < ${at(3, "00:00")}`;
			assert.deepEqual(day.map((r: { kind: string }) => r.kind).sort(), ["evening", "morning", "start"]);
		},
	},
	{
		name: "skip two",
		needs: ["evening"],
		run: async (walk) => {
			await blocks(walk, 3, [
				{ title: "First block", time: "10:00" },
				{ title: "Second block", time: "11:00" },
				{ title: "Third block", time: "12:00" },
			]);
			const [{ id }] = await walk.rows`select id from coach_outreach where user_id = ${walk.user.id} and kind = 'evening' and state = 'sent' order by sent_at desc limit 1`;
			await inEvening(walk, id, async () => {
				await tap(walk, "Skip this one");
				await expect(card(walk)).toHaveCount(0);
			});
			assert.equal(await state(walk, id), "skipped");
			const morning = await twice(walk, 3, "08:30");
			assert.equal(morning.length, 1);
			await sees(walk, morning[0].body);
			await tap(walk, "Skip this one");
			await expect(card(walk)).toHaveCount(0);
			assert.equal(await state(walk, morning[0].id), "skipped");
			// Half as many: one is held back, the next one comes, the one after that is held back.
			assert.equal((await twice(walk, 3, "10:00")).length, 0);
			assert.equal((await twice(walk, 3, "11:00")).length, 1);
			assert.equal((await twice(walk, 3, "12:00")).length, 0);
			await opens(walk, "notifications");
			await walk.page.getByText("You get fewer messages for now.").waitFor();
			await fits(walk);
		},
	},
	{
		name: "answer one",
		needs: ["skip two"],
		run: async (walk) => {
			await opens(walk, "today");
			await tap(walk, "Start");
			await expect(walk.page).toHaveURL(walk.beta + "/tracking");
			assert.equal((await twice(walk, 3, "20:30")).length, 1);
			await opens(walk, "notifications");
			await expect(walk.page.getByText("You get fewer messages for now.")).toHaveCount(0);
		},
	},
	{
		name: "five a day",
		needs: ["answer one"],
		run: async (walk) => {
			const { at } = await clock(walk);
			const hours = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"];
			await blocks(walk, 4, hours.map((time) => ({ title: `Block at ${time}`, time })));
			for (const time of ["08:30", ...hours, "20:30"]) await walk.tick(at(4, time));
			const day = await walk.rows`select kind from coach_outreach where user_id = ${walk.user.id} and sent_at >= ${at(4, "00:00")} and sent_at < ${at(5, "00:00")}`;
			assert.equal(day.length, 5);
			assert(day.some((r: { kind: string }) => r.kind === "evening"));
		},
	},
	{
		name: "quiet at night",
		needs: ["zone"],
		run: async (walk) => {
			await blocks(walk, 5, [{ title: "Night block", time: "03:00" }]);
			assert.equal((await twice(walk, 5, "03:00")).length, 0);
		},
	},
	{
		name: "pause",
		needs: ["answer one"],
		run: async (walk) => {
			await blocks(walk, 0, [{ title: `Paused block ${walk.width}`, time: "14:00" }]);
			await opens(walk, "today");
			await tap(walk, "Pause for today");
			await card(walk).getByText("The coach is quiet until tomorrow.").waitFor();
			assert.equal((await twice(walk, 0, "14:00")).length, 0);
			await fits(walk);
		},
	},
	{
		name: "resume",
		needs: ["pause"],
		run: async (walk) => {
			await tap(walk, "Resume");
			await card(walk).getByRole("button", { name: "Pause for today", exact: true }).waitFor();
			// The same moment that the pause kept quiet.
			// Blocks of other steps may start in the quarter of an hour before it, so look for this one.
			const sent = await twice(walk, 0, "14:00");
			assert.equal(sent.filter((r: { kind: string; body: string }) => r.kind === "start" && r.body.includes(`“Paused block ${walk.width}”`)).length, 1);
		},
	},
	{
		name: "own words",
		needs: ["resume"],
		run: async (walk) => {
			const { page } = walk;
			await walk.flow("settings/nags");
			await types(walk, page.locator("input[name=label]"), "laundry");
			await types(walk, page.locator("input[name=phrase]"), "Socks do not wash themselves");
			await walk.button("Review phrase").click();
			await walk.button("Accept wording").click();
			await walk.button("Enable").click();
			await walk.button("Pause").waitFor();
			await blocks(walk, 6, [{ title: "Do the laundry", time: "10:00" }]);
			// The first tick of that day also brings its morning plan.
			const sent = (await twice(walk, 6, "10:00")).filter((r: { kind: string }) => r.kind === "start");
			assert.equal(sent.length, 1);
			assert(sent[0].body.startsWith("Socks do not wash themselves\n"));
			await sees(walk, sent[0].body);
		},
	},
	{
		name: "settings",
		needs: ["zone"],
		run: async (walk) => {
			const { page } = walk;
			await opens(walk, "notifications");
			const form = page.locator(".reach-times");
			// The walk's browser is set to English (US): hours, minutes, then AM or PM.
			await types(walk, form.getByLabel("Evening wrap-up"), "0715PM", 95);
			await expect(form.getByLabel("Evening wrap-up")).toHaveValue("19:15");
			await form.getByLabel("At most in a day").click();
			await page.getByRole("option", { name: "3 messages", exact: true }).click();
			await form.getByRole("button", { name: "Save", exact: true }).click();
			await expect
				.poll(async () => [...(await walk.rows`select to_char(evening_at,'HH24:MI') as evening, max_per_day::int as most from outreach_settings where user_id = ${walk.user.id}`)])
				.toEqual([{ evening: "19:15", most: 3 }]);
			await page.reload();
			await form.waitFor();
			await expect(form.getByLabel("Evening wrap-up")).toHaveValue("19:15");
			// This test site has no keys for browser messages, and says so in words.
			await page.getByText("Browser messages are not set up on this site yet.").waitFor();
			await fits(walk);
		},
	},
	{
		name: "other account",
		needs: ["zone"],
		run: async (walk) => {
			const body = `Private plan of the other tester ${walk.width}`;
			const later = (await clock(walk)).at(7, "10:00");
			const [theirs] = await walk.rows`insert into coach_outreach(user_id, kind, due_at, sent_at, body, state, once_key, created_at, updated_at)
				values (${walk.other.id}, 'morning', ${later}, ${later}, ${body}, 'sent', ${"walk:" + walk.width}, 1, 1) returning id`;
			try {
				const { status, data } = await walk.api("reach", "inbox", { u: walk.other.id, userId: walk.other.id });
				assert.equal(status, 200);
				assert(!data.items.some((i: { id: string }) => i.id === theirs.id));
				for (const action of ["open", "snooze", "skip"])
					assert.deepEqual(await walk.api("reach", "answer", { id: theirs.id, action }), { status: 404, data: { error: "missing" } });
				// The server's own work is closed to a signed-in person.
				for (const op of ["tick", "job", "gone"]) assert.equal((await walk.api("reach", op, { now: later, userId: walk.other.id })).status, 400);
				for (const path of ["today", "notifications"]) {
					await opens(walk, path);
					await expect(walk.page.getByText(body)).toHaveCount(0);
				}
				assert.equal(await state(walk, theirs.id), "sent");
			} finally {
				// Out of the way of the other tester's own walk.
				await walk.rows`update coach_outreach set state = 'opened' where id = ${theirs.id}`;
			}
		},
	},
	{
		name: "two ticks send one start",
		needs: ["zone"],
		run: async (walk) => {
			const title = `Scheduled block ${walk.width}`;
			await blocks(walk, 8, [{ title, time: "10:00" }]);
			const sent = (await twice(walk, 8, "10:00")).filter((r: { kind: string }) => r.kind === "start");
			assert.equal(sent.length, 1);
			await sees(walk, sent[0].body);
			const ended = Date.now();
			await walk.rows`update time_blocks set starts_at_ms = ${ended - 60_000}, ends_at_ms = ${ended - 1} where user_id = ${walk.user.id} and title = ${title}`;
			await opens(walk, "today");
			await expect(card(walk).locator(".reach-said").filter({ hasText: sent[0].body })).toHaveCount(0);
			await opens(walk, "notifications");
			await walk.page.getByText(sent[0].body).waitFor();
			await expect(walk.page.locator(".reach-card").getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
			await walk.rows`update coach_outreach set state = 'opened' where id = ${sent[0].id}`;
		},
	},
	{
		name: "ended start leaves Today",
		needs: ["zone"],
		run: async (walk) => {
			const title = `Ended block ${walk.width}`;
			// Start already passed, so only the end can move and ends_at_ms stays after starts_at_ms.
			const start = Date.now() - 60_000;
			const end = Date.now() + 20 * 60_000;
			const { today, at } = await clock(walk);
			// Later walk ticks leave messages dated days ahead. This one must be the newest.
			const sentAt = at(9, "12:00");
			// A morning just before it, so after this start ends the next card is not another Start.
			await walk.rows`insert into coach_outreach(user_id, kind, due_at, sent_at, body, state, once_key, created_at, updated_at)
				values (${walk.user.id}, 'morning', ${at(9, "11:00")}, ${at(9, "11:00")}, ${"Good morning. Ended block " + walk.width + "."}, 'sent', ${"morning:" + shift(today, 9)}, 1, 1)`;
			const [block] = await walk.rows`insert into time_blocks(user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
				values (${walk.user.id}, ${title}, ${today}, 600, 30, ${start}, ${end}, 'task', 'planned', 'user', 1, 1) returning id`;
			assert.ok(block?.id);
			const body = `Time to start: ${title}`;
			const [row] = await walk.rows`insert into coach_outreach(user_id, kind, due_at, sent_at, body, target_id, state, once_key, created_at, updated_at)
				values (${walk.user.id}, 'start', ${start}, ${sentAt}, ${body}, ${block.id}, 'sent', ${"start:" + block.id + ":" + start}, 1, 1) returning id`;
			assert.ok(row?.id);
			await sees(walk, body);
			const ended = Date.now();
			await walk.rows`update time_blocks set ends_at_ms = ${ended - 1} where id = ${block.id}`;
			await opens(walk, "today");
			await expect(card(walk).locator(".reach-said").filter({ hasText: body })).toHaveCount(0);
			await opens(walk, "notifications");
			await walk.page.getByText(body).waitFor();
			await expect(walk.page.locator(".reach-card").getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
			await walk.rows`update coach_outreach set state = 'opened' where user_id = ${walk.user.id} and once_key = ${"morning:" + shift(today, 9)}`;
			await walk.rows`update coach_outreach set state = 'opened' where id = ${row.id}`;
		},
	},
	{
		name: "ended start moves to history while Notifications stays open",
		needs: ["zone"],
		run: async (walk) => {
			const title = `Live end ${walk.width}`;
			const start = Date.now() - 60_000;
			// Long enough for a slow machine to open the screen first.
			const end = Date.now() + 20_000;
			const { today, at } = await clock(walk);
			const sentAt = at(9, "12:01");
			await walk.rows`insert into coach_outreach(user_id, kind, due_at, sent_at, body, state, once_key, created_at, updated_at)
				values (${walk.user.id}, 'morning', ${at(9, "11:30")}, ${at(9, "11:30")}, ${"Good morning. Live end " + walk.width + "."}, 'sent', ${"morning:live:" + walk.width}, 1, 1)`;
			const [block] = await walk.rows`insert into time_blocks(user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
				values (${walk.user.id}, ${title}, ${today}, 600, 30, ${start}, ${end}, 'task', 'planned', 'user', 1, 1) returning id`;
			assert.ok(block?.id);
			const body = `Time to start: ${title}`;
			const [row] = await walk.rows`insert into coach_outreach(user_id, kind, due_at, sent_at, body, target_id, state, once_key, created_at, updated_at)
				values (${walk.user.id}, 'start', ${start}, ${sentAt}, ${body}, ${block.id}, 'sent', ${"start:" + block.id + ":" + start}, 1, 1) returning id`;
			assert.ok(row?.id);
			// Run the screen's own expiry timer without reloading or changing the saved end.
			const { page } = walk;
			await page.clock.install();
			try {
				await opens(walk, "notifications");
				const startButton = page.locator(".reach-card").getByRole("button", { name: "Start", exact: true });
				await expect(startButton).toHaveCount(1);
				await expect(card(walk).locator(".reach-said")).toHaveText(body);
				await page.clock.runFor(20_000);
				await expect(page.locator(".reach-list .reach-said").filter({ hasText: body })).toHaveCount(1, { timeout: 10_000 });
				await expect(startButton).toHaveCount(0);
			} finally {
				await page.clock.setSystemTime(new Date());
			}
			await walk.rows`update coach_outreach set state = 'opened' where user_id = ${walk.user.id} and once_key = ${"morning:live:" + walk.width}`;
			await walk.rows`update coach_outreach set state = 'opened' where id = ${row.id}`;
		},
	},
	{
		name: "message worker",
		run: async ({ beta, page }) => {
			// Without any cookie, as the browser itself may ask for it. The app pages stay closed.
			const file = await fetch(beta + "/sw.js", { redirect: "manual" });
			assert.equal(file.status, 200);
			assert.match(file.headers.get("content-type") ?? "", /javascript/);
			assert((await file.text()).includes("Tempo has a message for you"));
			assert.equal((await fetch(beta + "/notifications", { redirect: "manual" })).status, 307);
			assert.equal((await page.request.get(beta + "/sw.js", { headers: { "accept-encoding": "identity" } })).status(), 200);
		},
	},
	{
		name: "shared browser",
		needs: ["zone"],
		run: async (walk) => {
			// The walk blocks service workers and no real push address may be asked for. So this tab gets an invented one
			// that the other tester left on. The screen, the route and the database are the real ones.
			const endpoint = `https://fcm.googleapis.com/fcm/send/walk-${walk.width}-${crypto.randomUUID()}`;
			const keys = { p256dh: "A".repeat(87), auth: "B".repeat(22) };
			const words = `Words of the other tester ${walk.width}`;
			const later = (await clock(walk)).at(7, "11:00");
			await walk.rows`insert into push_subscriptions(user_id, endpoint, keys, created_at) values (${walk.other.id}, ${endpoint}, ${JSON.stringify(keys)}::text::jsonb, 1)`;
			const [theirs] = await walk.rows`insert into coach_outreach(user_id, kind, due_at, sent_at, body, state, once_key, created_at, updated_at)
				values (${walk.other.id}, 'morning', ${later}, ${later}, ${words}, 'sent', ${"walk:shared:" + walk.width}, 1, 1) returning id`;
			const owners = async () => (await walk.rows`select user_id from push_subscriptions where endpoint = ${endpoint} and deleted_at is null`).map((r: { user_id: string }) => r.user_id);
			const tab = await walk.newPage(walk.page.context());
			try {
				await tab.addInitScript(
					({ endpoint, keys }) => {
						const push = {
							endpoint,
							toJSON: () => ({ endpoint, keys }),
							unsubscribe: async () => (localStorage.setItem("walk-push", "off"), true),
						};
						const pushManager = { getSubscription: async () => (localStorage.getItem("walk-push") === "off" ? null : push) };
						Object.defineProperty(navigator.serviceWorker, "getRegistration", { value: async () => ({ pushManager }) });
					},
					{ endpoint, keys },
				);
				const look = async () => {
					await tab.goto(walk.beta + "/notifications");
					await tab.locator(".reach-times").waitFor();
				};
				await look();
				await expect.poll(owners).toEqual([]);
				await expect.poll(() => tab.evaluate(() => localStorage.getItem("walk-push"))).toBe("off");
				await tab.getByText("Off. Turn this on to hear from the coach").waitFor();
				await expect(tab.getByText(words)).toHaveCount(0);
				// The same browser, turned on by the signed-in person: now it says On, and stays on.
				assert.deepEqual(await walk.api("reach", "subscribe", { endpoint, keys }), { status: 200, data: { on: true } });
				await tab.evaluate(() => localStorage.removeItem("walk-push"));
				await look();
				await tab.getByText("On. The coach can reach you here").waitFor();
				assert.deepEqual(await owners(), [walk.user.id]);
				await tab.getByRole("button", { name: "Turn off here", exact: true }).click();
				await tab.getByText("Off. Turn this on to hear from the coach").waitFor();
				assert.deepEqual(await owners(), []);
			} finally {
				await tab.evaluate(() => localStorage.removeItem("walk-push")).catch(() => {});
				await tab.close();
				await walk.rows`update coach_outreach set state = 'opened' where id = ${theirs.id}`;
			}
		},
	},
	{
		name: "device zone and chosen zone",
		needs: ["zone"],
		run: async (walk) => {
			const { rows, user, beta } = walk;
			const live = () => rows`select time_zone, zone_chosen, theme from user_preferences where user_id = ${user.id} and deleted_at is null`;
			const coach = async () => (await rows`select timezone from outreach_settings where user_id = ${user.id}`)[0]?.timezone;
			// As on the first day: no preferences. What the other areas saved is put back at the end.
			const old = await rows`update user_preferences set deleted_at = 1 where user_id = ${user.id} and deleted_at is null returning id`;
			const tab = await walk.newPage(walk.page.context());
			try {
				// Chromium calls this zone Asia/Katmandu.
				const session = await tab.context().newCDPSession(tab);
				await session.send("Emulation.setTimezoneOverride", { timezoneId: "Asia/Kathmandu" });
				const field = tab.locator("[name=zone]");
				const note = tab.getByText("Tempo uses your device’s time zone: Asia/Kathmandu", { exact: true });
				const open = async () => {
					await tab.goto(beta + "/settings/preferences");
					await expect(field).toHaveValue("Asia/Kathmandu");
					await note.waitFor();
				};
				const theme = async (name: string) => {
					await tab.getByRole("combobox", { name: "Theme" }).click();
					await tab.getByRole("option", { name, exact: true }).click();
					await expect(tab.getByRole("combobox", { name: "Theme" })).toContainText(name);
				};
				// The first save, with UTC typed over the shown zone, is a choice.
				await open();
				assert.equal((await live()).length, 0);
				await field.fill("UTC");
				await field.blur();
				await expect.poll(async () => [...(await live())]).toEqual([{ time_zone: "UTC", zone_chosen: true, theme: "system" }]);
				await expect(note).toHaveCount(0);
				await rows`delete from user_preferences where user_id = ${user.id} and deleted_at is null`;
				// The first save of only a theme is none, and the clock of the screens stays.
				await open();
				await theme("Dark");
				await expect.poll(async () => [...(await live())]).toEqual([{ time_zone: "Asia/Kathmandu", zone_chosen: false, theme: "dark" }]);
				// The device saves its choice after the database reply. Let that finish before navigating.
				await expect.poll(() => tab.evaluate(() => localStorage.getItem("tempo-theme"))).toBe("dark");
				await open();
				if (await tab.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow preferences");
				await tab.goto(beta + "/today");
				await expect.poll(coach).toBe("Asia/Kathmandu");
				// A name that is no zone is refused in words, and nothing changes.
				await open();
				await field.fill("Mars/Olympus");
				await field.blur();
				await tab.getByText("Tempo doesn’t know this time zone.").waitFor();
				assert.equal((await live())[0].time_zone, "Asia/Kathmandu");
				// An old name is saved under its present one. After that, a theme keeps the choice.
				await field.fill("Asia/Calcutta");
				await field.blur();
				await expect.poll(async () => [...(await live())]).toEqual([{ time_zone: "Asia/Kolkata", zone_chosen: true, theme: "dark" }]);
				await expect(field).toHaveValue("Asia/Kolkata");
				await theme("Light");
				await expect.poll(async () => [...(await live())]).toEqual([{ time_zone: "Asia/Kolkata", zone_chosen: true, theme: "light" }]);
			} finally {
				await tab.close();
				await rows`delete from user_preferences where user_id = ${user.id} and deleted_at is null`;
				for (const { id } of old) await rows`update user_preferences set deleted_at = null where id = ${id}`;
				await opens(walk, "today");
			}
		},
	},
];
