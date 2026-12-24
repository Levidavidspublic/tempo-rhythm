// Browser steps of the reach area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=reach bun scripts/tempo-walk.ts
// The clock of the tick moves, the clock of the screen does not. So the days here lie ahead of today.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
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
	for (let i = 0; i < 2; i++) assert.deepEqual((await walk.tick(now)).data, { ok: true, reach: "ok", jobs: "ok" });
	return walk.rows`select id, kind, body, state from coach_outreach where user_id = ${walk.user.id} and sent_at = ${now}`;
}
const card = ({ page }: AreaWalk) => page.locator(".reach-card");
const tap = (walk: AreaWalk, name: string) => card(walk).getByRole("button", { name, exact: true }).click();
const state = async ({ rows }: AreaWalk, id: string) => (await rows`select state from coach_outreach where id = ${id}`)[0].state;
async function sees(walk: AreaWalk, body: string) {
	await walk.flow("today");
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
		needs: ["morning"],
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
			await sees(walk, sent[0].body);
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
			await tap(walk, "Skip this one");
			await expect(card(walk)).toHaveCount(0);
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
			await walk.flow("notifications");
			await walk.page.getByText("You get fewer messages for now.").waitFor();
			await fits(walk);
		},
	},
	{
		name: "answer one",
		needs: ["skip two"],
		run: async (walk) => {
			await walk.flow("today");
			await tap(walk, "Start");
			await expect(walk.page).toHaveURL(walk.beta + "/tracking");
			assert.equal((await twice(walk, 3, "20:30")).length, 1);
			await walk.flow("notifications");
			await walk.page.locator(".reach-times").waitFor();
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
			await walk.flow("today");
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
			assert.equal((await twice(walk, 0, "14:00")).length, 1);
		},
	},
	{
		name: "own words",
		needs: ["resume"],
		run: async (walk) => {
			const { page } = walk;
			await walk.flow("settings/nags");
			await page.locator("input[name=label]").fill("laundry");
			await page.locator("input[name=phrase]").fill("Socks do not wash themselves");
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
			await walk.flow("notifications");
			const form = page.locator(".reach-times");
			await form.getByLabel("Evening wrap-up").fill("19:15");
			await form.getByLabel("At most in a day").selectOption("3");
			await form.getByRole("button", { name: "Save", exact: true }).click();
			await expect
				.poll(async () => [...(await walk.rows`select to_char(evening_at,'HH24:MI') as evening, max_per_day::int as most from outreach_settings where user_id = ${walk.user.id}`)])
				.toEqual([{ evening: "19:15", most: 3 }]);
			await page.reload();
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
					await walk.flow(path);
					await expect(walk.page.getByText(body)).toHaveCount(0);
				}
				assert.equal(await state(walk, theirs.id), "sent");
			} finally {
				// Out of the way of the other tester's own walk.
				await walk.rows`update coach_outreach set state = 'opened' where id = ${theirs.id}`;
			}
		},
	},
];
