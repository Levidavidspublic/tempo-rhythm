// Browser steps of the updates area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=updates bun scripts/tempo-walk.ts
// The clock of the tick moves, the clock of the screen does not. So the updates here lie ahead of today.
import assert from "node:assert/strict";
import { expect, type Locator } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const START = 1800100000000;
const at = (minutes: number) => START + minutes * 60_000;
const SERVER = "00000000-0000-0000-0000-000000000000";
const goal = (width: number) => `Pack for the trip with the long name that has to fit on one small screen ${width}`;
const plan = '[{"action":"options","text":"List options and trade-offs"},{"action":"actions","text":"Draft two small actions"}]';

const row = ({ page }: AreaWalk, text: string) => page.locator(".updates-row").filter({ hasText: text });
const said = ({ page }: AreaWalk, text: string) => page.locator(".updates-said li").filter({ hasText: text });
/** The list that says how often, and the choice it shows: its value and its words. */
const every = ({ page }: AreaWalk) => page.locator(".updates-every").getByRole("combobox", { name: "How often should they tell you how it is going?", exact: true });
async function shows(walk: AreaWalk, minutes: string, words: string) {
	await expect(every(walk)).toHaveAttribute("data-value", minutes);
	await expect(every(walk)).toHaveText(words);
}
const savedEvery = async ({ rows, user }: AreaWalk) =>
	(await rows`select every_minutes::int as every from update_settings where user_id = ${user.id}`)[0].every;
const theJob = async ({ rows, user, width }: AreaWalk) =>
	(await rows`select id, version, status, completed, lease from harness_runs where user_id = ${user.id} and goal = ${goal(width)}`)[0];
const saved = ({ rows, user }: AreaWalk, id: string) =>
	rows`select id, kind, body, at::float8 as at from agent_updates where user_id = ${user.id} and who_id = ${id} order by seq`;

/** Two ticks at the same moment, then a third one. Gives back what they saved for this job or room: once. */
async function tick(walk: AreaWalk, id: string, minutes: number) {
	const known = (await saved(walk, id)).length;
	for (const answer of await Promise.all([walk.tick(at(minutes)), walk.tick(at(minutes))])) {
		assert.equal(answer.status, 200);
		assert.equal(answer.data.updates, "ok");
	}
	const after = [...(await saved(walk, id))];
	assert.equal((await walk.tick(at(minutes))).status, 200);
	assert.deepEqual([...(await saved(walk, id))], after);
	return after.slice(known) as { id: string; kind: string; body: string; at: number }[];
}
/** The jobs worker has this job in its hands, so the walk decides when a step is done. No model is asked. */
async function hold({ rows }: AreaWalk, id: string) {
	await rows`select flow_jobs(${SERVER}, '_claim', jsonb_build_object('now', (select max(last_tick) + 1 from harness_runs)))`;
	const [{ lease }] = await rows`select lease from harness_runs where id = ${id}`;
	assert(lease);
	return lease as string;
}
async function work({ rows, user }: AreaWalk, id: string, op: "_save" | "_pause" | "_finish", lease: string) {
	const input = JSON.stringify({ id, lease, result: "Take the small bag.", reason: "Which day do you leave?", body: "Take the small bag." });
	const [{ answer }] = await rows`select flow_jobs(${user.id}, ${op}, ${input}::text::jsonb) as answer`;
	assert(answer.run);
}
/** A job's own button, without the screen. */
async function job({ rows, user }: AreaWalk, op: string, input: Record<string, unknown>) {
	const [{ answer }] = await rows`select flow_jobs(${user.id}, ${op}, ${JSON.stringify(input)}::text::jsonb) as answer`;
	assert(answer.run);
	return answer.run as { id: string; version: number };
}
const inRoom = async ({ rows, user }: AreaWalk, op: string, input: Record<string, unknown>) =>
	(await rows`select room(${user.id}, ${op}, ${JSON.stringify(input)}::text::jsonb) as answer`)[0].answer;
const one = [{ action: "options", text: "List options and trade-offs" }];
/** This part of the page has the focus, says so visibly, and starts inside the window. */
async function chosen({ page }: AreaWalk, region: Locator) {
	await expect(region).toBeFocused();
	const { top, height, outline } = await region.evaluate((el) => {
		const bar = document.querySelector(".tf .topbar")!.getBoundingClientRect();
		const { outlineStyle, outlineWidth } = getComputedStyle(el);
		return { top: el.getBoundingClientRect().top - bar.bottom, height: innerHeight, outline: outlineStyle !== "none" && parseFloat(outlineWidth) >= 2 };
	});
	assert(top >= 0 && top < height / 2, `the chosen job starts ${top} px below the bar`);
	assert(outline);
	assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}
/** The screen, loaded, with nothing cut off and nothing that scrolls sideways. */
async function opens(walk: AreaWalk) {
	const { page } = walk;
	await walk.flow("agents");
	await every(walk).waitFor();
	await fits(walk);
}
async function fits({ page }: AreaWalk) {
	const wide = await page.evaluate(() => {
		if (document.documentElement.scrollWidth > innerWidth) return "page";
		const parts = [...document.querySelectorAll<HTMLElement>(".updates-now *, .updates-every *, .updates-said *")];
		return parts.find((el) => el.tagName !== "OPTION" && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)?.className;
	});
	if (wide !== undefined) throw Error("overflow agents " + wide);
}

export const steps: AreaStep[] = [
	{
		name: "nobody works yet",
		async run(walk) {
			await opens(walk);
			if (process.env.NEXT_PUBLIC_TEMPO_CREW === "1") {
				await expect(walk.page.getByText("Agents draft work for your approval, and built-in agents use practice replies. When work is active or scheduled, choose “Stop all jobs and repeats” below.", { exact: true })).toBeVisible();
				await expect(walk.page.getByText("Connections and permissions", { exact: true })).toBeVisible();
			} else {
				await expect(walk.page.locator(".crew")).toHaveCount(0);
				const { request } = walk.page;
				const origin = new URL(walk.page.url()).origin;
				const path = origin + "/api/a2a/tasks/" + crypto.randomUUID();
				const headers = { "accept-encoding": "identity", "x-tempo-session": "1" };
				const data = { op: "crew", command: { op: "list" } };
				const control = origin + "/api/connect/agents";
				const responses = await Promise.all([
					request.get(path, { headers }),
					request.post(path + ":cancel", { headers }),
					request.post(control, { headers, data }),
					request.post(control, { headers: { ...headers, "x-tempo-journal": "1" }, data }),
				]);
				assert.deepEqual(responses.map(r => r.status()), [404, 404, 404, 404]);
			}
			const { data } = await walk.api("updates", "map");
			const empty = walk.page.getByText(/^No agents are working/);
			if (data.agents.length) await expect(empty).toBeHidden();
			else await expect(empty).toBeVisible();
			await shows(walk, "15", "Every 15 minutes");
		},
	},
	{
		name: "needs a yes, then starts",
		async run(walk) {
			const { page, flow, width } = walk;
			await flow("jobs");
			await page.getByLabel("What can I work on?").click();
			await page.keyboard.type(goal(width), { delay: 15 });
			await page.getByRole("button", { name: "Plan this job" }).click();
			const region = page.getByRole("region", { name: goal(width) });
			const yes = region.getByRole("button", { name: "Approve plan" });
			await yes.waitFor();
			const { id } = await theJob(walk);
			const asks = await tick(walk, id, -1);
			assert.deepEqual(asks.map((u) => u.kind), ["needs_yes"]);
			await opens(walk);
			await expect(row(walk, goal(width)).locator(".updates-state")).toHaveText("Needs your yes");
			await expect(row(walk, goal(width))).toContainText(asks[0].body);

			await flow("jobs");
			await yes.click();
			await region.getByRole("button", { name: "Stop", exact: true }).waitFor();
			await hold(walk, id);
			const [start, ...more] = await tick(walk, id, 0);
			assert.equal(more.length, 0);
			assert.equal(start.kind, "start");
			assert.equal(start.at, at(0));
			assert.match(start.body, /^I started “Pack for the trip/);
			await opens(walk);
			await expect(row(walk, goal(width)).locator(".updates-state")).toHaveText("Working");
			await expect(row(walk, goal(width))).toContainText("Working since 1");
			await expect(row(walk, goal(width))).toContainText(start.body);
		},
	},
	{
		name: "at 15 and at 30 minutes",
		needs: ["needs a yes, then starts"],
		async run(walk) {
			const { width } = walk;
			const { id, lease } = await theJob(walk);
			assert.equal((await tick(walk, id, 14)).length, 0);
			const [first, ...none] = await tick(walk, id, 15);
			assert.equal(none.length, 0);
			assert.equal(first.kind, "working");
			assert(first.body.endsWith("No step is finished yet and 2 are left."));
			await opens(walk);
			await expect(said(walk, first.body)).toHaveCount(1);
			await work(walk, id, "_save", lease);
			await hold(walk, id);
			const [second] = await tick(walk, id, 30);
			assert(second.body.endsWith("So far 1 step is finished and 1 is left."));
			await opens(walk);
			await expect(row(walk, goal(width))).toContainText(second.body);
			for (const { body } of [first, second]) await expect(said(walk, body)).toHaveCount(1);
		},
	},
	{
		name: "every 30 minutes",
		needs: ["at 15 and at 30 minutes"],
		async run(walk) {
			const { page } = walk;
			const { id } = await theJob(walk);
			await every(walk).click();
			await page.getByRole("option", { name: "Every 30 minutes", exact: true }).click();
			await expect.poll(() => savedEvery(walk)).toBe(30);
			await page.reload();
			await shows(walk, "30", "Every 30 minutes");
			assert.equal((await tick(walk, id, 45)).length, 0);
			const [next, ...none] = await tick(walk, id, 60);
			assert.equal(none.length, 0);
			assert.equal(next.at, at(60));
			// A screen that saw the older choice cannot overwrite the newer one.
			const { data } = await walk.api("updates", "settings");
			assert.deepEqual(
				await walk.api("updates", "settings", { change: { everyMinutes: 0 }, version: data.settings.version - 1 }),
				{ status: 409, data: { error: "stale" } },
			);
		},
	},
	{
		name: "asks for a yes and finishes",
		needs: ["every 30 minutes"],
		async run(walk) {
			const { page, flow, width, rows, user } = walk;
			const { id } = await theJob(walk);
			await work(walk, id, "_pause", (await theJob(walk)).lease);
			const [asks] = await tick(walk, id, 61);
			assert.equal(asks.kind, "needs_yes");
			assert(asks.body.includes("with 1 of 2 steps finished"));
			await opens(walk);
			await expect(row(walk, goal(width)).locator(".updates-state")).toHaveText("Needs your yes");
			await expect(row(walk, goal(width))).toContainText(asks.body);

			await flow("jobs");
			const region = page.getByRole("region", { name: goal(width) });
			await region.getByRole("button", { name: "Resume" }).click();
			await region.getByRole("button", { name: "Stop", exact: true }).waitFor();
			const lease = await hold(walk, id);
			const [again] = await tick(walk, id, 62);
			assert.match(again.body, /^I picked up “Pack for the trip/);
			await work(walk, id, "_save", lease);
			await work(walk, id, "_finish", lease);
			const [done] = await tick(walk, id, 63);
			assert.equal(done.kind, "done");
			assert.match(done.body, /^I finished “Pack for the trip/);
			assert.equal((await tick(walk, id, 200)).length, 0);

			await opens(walk);
			await page.reload();
			await every(walk).waitFor();
			for (const { body } of [asks, again, done]) await expect(said(walk, body)).toHaveCount(1);
			await fits(walk);
			// A second query, on its own: each moment is there once, in order.
			const kinds = await rows`select kind, count(*)::int as n from agent_updates where user_id = ${user.id} and who_id = ${id} group by kind order by kind`;
			assert.deepEqual([...kinds], [
				{ kind: "done", n: 1 },
				{ kind: "needs_yes", n: 2 },
				{ kind: "start", n: 2 },
				{ kind: "working", n: 3 },
			]);
			// The coach says nothing about it, so nothing counts to its five and no browser message goes out.
			assert.equal((await rows`select id from coach_outreach where user_id = ${user.id} and (kind = 'job' or target_id = ${id})`).length, 0);
		},
	},
	{
		name: "keyboard",
		needs: ["asks for a yes and finishes"],
		async run(walk) {
			const { page, beta, width } = walk;
			await opens(walk);
			// The list, by keys only: Tab to it, open it, move one choice, take it. Then back to the choice it had.
			for (const [key, words, minutes] of [["ArrowDown", "Every hour", 60], ["ArrowUp", "Every 30 minutes", 30]] as const) {
				await page.locator(".page-head h1").click();
				const there = () => every(walk).evaluate((el) => el === document.activeElement);
				for (let i = 0; i < 40 && !(await there()); i++) await page.keyboard.press("Tab");
				await expect(every(walk)).toBeFocused();
				await page.keyboard.press("Enter");
				await expect(page.getByRole("option", { selected: true })).toBeFocused();
				await page.keyboard.press(key);
				await expect(page.getByRole("option", { name: words, exact: true })).toBeFocused();
				await page.keyboard.press("Enter");
				await shows(walk, String(minutes), words);
				await expect.poll(() => savedEvery(walk)).toBe(minutes);
				await expect(page.locator(".tf .content > fieldset[aria-busy=false]")).toHaveCount(1);
			}
			await page.locator(".page-head h1").click();
			const here = () => page.evaluate((text) => {
				const el = document.activeElement as HTMLElement;
				const { outlineStyle, outlineWidth } = getComputedStyle(el);
				return { row: el.matches(".updates-row") && el.textContent!.includes(text), seen: outlineStyle !== "none" && parseFloat(outlineWidth) >= 2 };
			}, goal(width));
			let now = await here();
			for (let i = 0; i < 40 && !now.row; i++) {
				await page.keyboard.press("Tab");
				now = await here();
			}
			assert.deepEqual(now, { row: true, seen: true });
			await page.keyboard.press("Enter");
			await expect(page).toHaveURL(beta + "/jobs");
			// The card of its draft, inside the job, has the same name.
			await chosen(walk, page.getByRole("region", { name: goal(width) }).and(page.locator(".job")));
		},
	},
	{
		name: "opens the chosen job",
		async run(walk) {
			const { page, beta, width, rows } = walk;
			const name = `Earliest plan ${width}`;
			const { id } = await job(walk, "start", { goal: name, plan: one });
			for (let n = 1; n <= 4; n++) await job(walk, "start", { goal: `Newer plan ${n} ${width}`, plan: one });
			await tick(walk, id, 210);
			const region = page.getByRole("region", { name });
			const back = async () => {
				await page.goBack();
				await expect(page).toHaveURL(beta + "/agents");
				await row(walk, name).waitFor();
			};
			await opens(walk);
			await row(walk, name).click();
			await expect(page).toHaveURL(beta + "/jobs");
			await chosen(walk, region);
			await back();

			// The list that Jobs loads does not have it any more: only the newest one comes back.
			const jobs = "**/api/flow/jobs";
			let asked = 0;
			await page.route(jobs, async (route) => {
				const { op } = route.request().postDataJSON();
				if (op === "get") asked++;
				if (op !== "list") return route.continue();
				const response = await route.fetch({
					headers: { ...route.request().headers(), "accept-encoding": "identity" },
				});
				const { runs } = await response.json();
				await route.fulfill({ response, json: { runs: runs.slice(0, 1) } });
			});
			try {
				await row(walk, name).click();
				await chosen(walk, region);
				assert(asked > 0);
				await expect(page.locator("section.job")).toHaveCount(2);
				await back();
			} finally {
				await page.unroute(jobs);
			}

			// It goes away while the map is still on the screen.
			await rows`delete from agent_updates where who_id = ${id}`;
			await rows`delete from harness_runs where id = ${id}`;
			await row(walk, name).click();
			const gone = page.getByRole("region", { name: "The job you chose" });
			await expect(gone).toHaveText("This job no longer exists..");
			await chosen(walk, gone);
			await expect(region).toHaveCount(0);
			await page.goBack();
			await expect(page).toHaveURL(beta + "/agents");
			assert.equal((await rows`select id from harness_runs where id = ${id}`).length, 0);
		},
	},
	{
		name: "no job disappears",
		async run(walk) {
			const { page, width, rows, user } = walk;
			const name = (n: number) => `Resting plan ${String(n).padStart(2, "0")} ${width}`;
			for (let n = 1; n <= 23; n++) {
				const { id, version } = await job(walk, "start", { goal: name(n), plan: one });
				await job(walk, "stop", { id, version });
				// Jobs that stop in the same millisecond have no newest: let the clock move on before the next one.
				const stopped = Date.now();
				while (Date.now() <= stopped);
			}
			assert.equal((await walk.tick(at(220))).status, 200);
			await opens(walk);
			await expect(row(walk, name(23))).toBeVisible();
			await expect(row(walk, name(1))).toHaveCount(0);
			const older = page.getByRole("button", { name: "Show older jobs and agents" });
			while (await older.count()) {
				const shown = await page.locator(".updates-row").count();
				await older.click();
				await expect.poll(() => page.locator(".updates-row").count()).toBeGreaterThan(shown);
			}
			await fits(walk);
			const texts = await page.locator(".updates-row").allTextContents();
			const seen = texts.flatMap((text) => text.match(/Resting plan \d\d \d+/)?.[0] ?? []).filter((text) => text.endsWith(` ${width}`));
			assert.deepEqual([...new Set(seen)], Array.from({ length: 23 }, (_, i) => name(23 - i)));
			// Every saved job of this person has its row.
			const all = await rows`select goal from harness_runs where user_id = ${user.id}`;
			assert.equal(texts.filter((text) => text.includes("Open jobs")).length, all.length);
			await row(walk, name(1)).click();
			await chosen(walk, page.getByRole("region", { name: name(1) }));
		},
	},
	{
		name: "a draft answered before the tick",
		async run(walk) {
			const { page, api, rows, user, width } = walk;
			const { data } = await api("updates", "settings");
			assert.equal((await api("updates", "settings", { change: { everyMinutes: 0 }, version: data.settings.version })).status, 200);
			let minute = 230;
			for (const [op, status, words] of [["reject", "rejected", "You said not now."], ["accept", "accepted", "You saved it."]] as const) {
				const name = `Draft to ${op} ${width}`;
				const { id, version } = await job(walk, "start", { goal: name, plan: one });
				await job(walk, "approve", { id, version });
				const lease = await hold(walk, id);
				await tick(walk, id, minute++);
				await work(walk, id, "_save", lease);
				await work(walk, id, "_finish", lease);
				const [draft] = await rows`select id from flow_proposals where user_id = ${user.id} and from_id = ${id}::text`;
				assert.equal((await api("jobs", `proposals.${op}`, { id: draft.id })).status, 200);
				assert.deepEqual((await tick(walk, id, minute++)).map((u) => u.body), [`I finished “${name}”. ${words}`]);
				assert.equal((await rows`select status from flow_proposals where id = ${draft.id}`)[0].status, status);
				await opens(walk);
				await expect(row(walk, name)).toContainText(words);
				await expect(row(walk, name)).toContainText("Resting since");
				await expect(row(walk, name)).not.toContainText("draft for you to check");
			}
			await shows(walk, "0", "Not while they work");
		},
	},
	{
		name: "a short turn in a room",
		needs: ["a draft answered before the tick"],
		async run(walk) {
			const { rows, user, width } = walk;
			const title = `Brief ${width}`;
			const { id } = (await inRoom(walk, "create", { title })).room;
			const scout = { room: id, handle: "scout" };
			const answers = async () => {
				await inRoom(walk, "set_status", { ...scout, status: "working" });
				await inRoom(walk, "post", { room: id, sender_kind: "agent", sender_handle: "scout", verb: "report", body: "Here it is" });
				await inRoom(walk, "set_status", { ...scout, status: "idle" });
			};
			try {
				await inRoom(walk, "add_agent", { ...scout, display_name: "Scout", kind: "webhook" });
				assert.equal((await rows`select every_minutes::int as every from update_settings where user_id = ${user.id}`)[0].every, 0);
				assert.equal((await tick(walk, id, 240)).length, 0);
				await answers();
				const [one, ...more] = await tick(walk, id, 241);
				assert.equal(more.length, 0);
				assert.equal(one.kind, "done");
				assert.equal(one.body, `Scout answered in “${title}”. It is resting now.`);
				assert.equal((await tick(walk, id, 242)).length, 0);
				await opens(walk);
				await expect(row(walk, title)).toContainText(one.body);
				await expect(row(walk, title)).toContainText("Resting since");
				await answers();
				await answers();
				assert.deepEqual((await tick(walk, id, 243)).map((u) => u.body), [`Scout answered 2 times in “${title}”. It is resting now.`]);
				assert.equal((await saved(walk, id)).length, 2);
			} finally {
				await inRoom(walk, "archive", { id });
			}
		},
	},
	{
		name: "an agent in a room",
		async run(walk) {
			const { page, beta, rows, user, width } = walk;
			const title = `Trip room ${width}`;
			const room = async (op: string, a: Record<string, unknown>) =>
				(await rows`select room(${user.id}, ${op}, ${JSON.stringify(a)}::text::jsonb) as answer`)[0].answer;
			const { id } = (await room("create", { title })).room;
			try {
				await room("add_agent", { room: id, handle: "scout", display_name: "Scout", kind: "webhook" });
				await room("set_status", { room: id, handle: "scout", status: "working" });
				assert.deepEqual((await tick(walk, id, 300)).map((u) => u.body), [`Scout started in “${title}”. There is no answer yet.`]);
				await room("set_status", { room: id, handle: "scout", status: "waiting" });
				await room("approval_add", { room: id, reason: "send", payload: { from: "scout", message: "May I send it?" } });
				const [asks] = await tick(walk, id, 301);
				assert.equal(asks.body, `Scout needs your yes in “${title}”. Until then it waits.`);
				await opens(walk);
				await expect(row(walk, title).locator(".updates-state")).toHaveText("Needs your yes");
				await row(walk, title).click();
				await expect(page).toHaveURL(`${beta}/rooms/${id}`);
				await page.locator("[data-component=RoomView] h1").filter({ hasText: title }).waitFor();
			} finally {
				await rows`update room_approvals set status = 'declined', decided_at = clock_timestamp() where user_id = ${user.id} and room_id = ${id}`;
				await room("archive", { id });
			}
			assert.equal((await tick(walk, id, 302))[0].body, `Scout is no longer in “${title}”. Its updates end here.`);
		},
	},
	{
		name: "other account",
		async run(walk) {
			const { page, rows, other, api, width } = walk;
			const hidden = `Private job ${width}`;
			const [{ answer }] = await rows`select flow_jobs(${other.id}, 'start', jsonb_build_object('goal', ${hidden}::text, 'plan', ${plan}::text::jsonb)) as answer`;
			try {
				assert.equal((await walk.tick(at(400))).status, 200);
				const [theirs] = await rows`select id, body from agent_updates where user_id = ${other.id} and who_id = ${answer.run.id}`;
				assert(theirs.body.includes(hidden));
				const spoof = { u: other.id, userId: other.id };
				for (const op of ["list", "map"]) {
					const { status, data } = await api("updates", op, spoof);
					assert.equal(status, 200);
					assert(!JSON.stringify(data).includes(hidden));
					if (width === 390) assert(!JSON.stringify(data).includes(goal(1280)));
				}
				assert.deepEqual(await api("updates", "list", { before: theirs.id }), { status: 404, data: { error: "missing" } });
				const [before] = await rows`select every_minutes::int as every, version from update_settings where user_id = ${other.id}`;
				const { data } = await api("updates", "settings");
				assert.equal((await api("updates", "settings", { ...spoof, change: { everyMinutes: 60 }, version: data.settings.version })).status, 200);
				assert.deepEqual((await rows`select every_minutes::int as every, version from update_settings where user_id = ${other.id}`)[0], before);
				assert.equal((await api("updates", "_tick", { now: at(500) })).status, 400);
				await opens(walk);
				const older = page.locator(".updates-said").getByRole("button", { name: "Show older", exact: true });
				while (await older.count()) {
					const shown = await page.locator(".updates-said li").count();
					await older.click();
					// The last page can be empty. Then only the button goes.
					await expect.poll(async () => (await page.locator(".updates-said li").count()) > shown || !(await older.count())).toBe(true);
				}
				const [{ all }] = await rows`select count(*)::int as all from agent_updates where user_id = ${walk.user.id} and deleted_at is null`;
				await expect(page.locator(".updates-said li")).toHaveCount(all);
				await fits(walk);
				await expect(page.getByText(hidden)).toHaveCount(0);
				if (width === 390) await expect(page.getByText(goal(1280))).toHaveCount(0);
			} finally {
				// Out of the way of the other tester's own walk, also when a check failed.
				await rows`delete from agent_updates where user_id = ${other.id} and who_id = ${answer.run.id}`;
				await rows`delete from harness_runs where user_id = ${other.id} and id = ${answer.run.id}`;
			}
		},
	},
];
