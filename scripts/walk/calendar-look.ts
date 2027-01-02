// The calendar in the new look, over the real pages, the real server and a real database. Invented content only.
// It takes the place of the steps in calendar.ts when the new look is on, because the screen has other buttons then.
import { fixtureBlock } from "./today";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { signOutButton } from "./part-looks";
import type { AreaStep } from "../tempo-walk";

const folder = process.env.TEMPO_CALENDAR_PICTURES || "/tmp/tempo-calendar";
const seen = expect.configure({ timeout: 15000 });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, ...(typeof name === "string" && { exact: true }) });
const view = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const event = (page: Page, name: string) => page.locator(".cal-hours .cal-event").filter({ hasText: name }).first();
const told = (page: Page) => page.locator(".look-notice").first();
const say = (page: Page) => page.getByLabel("Tell Tempo what is on");
type Walk = Parameters<AreaStep["run"]>[0];

async function zoneOf({ rows, user, page }: Walk) {
	const [pref] = await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
	if (pref?.time_zone) return pref.time_zone as string;
	const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
	await rows`insert into user_preferences(user_id,time_zone) values(${user.id},${zone})`;
	return zone;
}
async function put({ rows, user }: Walk, title: string, from: number, to: number) {
	// Two at one time need the yes of the person, here too.
	const id = await fixtureBlock(rows, user.id, from, to, undefined, "event");
	const [row] = await rows`insert into calendar_events(id,user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${id},${user.id},${title},${from},${to},1,1) returning id`;
	return row.id as string;
}
async function times({ rows, user }: Walk, title: string) {
	const found = await rows`select starts_at_ms,ends_at_ms from calendar_events where user_id=${user.id} and title=${title} and deleted_at is null`;
	return found.map((row: { starts_at_ms: string; ends_at_ms: string }) => [Number(row.starts_at_ms), Number(row.ends_at_ms)]);
}
/** Steps forward until the day is on the screen. */
async function goTo(page: Page, from: string, to: string) {
	for (let day = from; day < to; day = shift(day, 1)) await button(page, "Day after").click();
}
const quarter = 15 * 60000;

export const steps: AreaStep[] = [
	{
		name: "new look: the four views, each fits, and the last one comes back",
		async run(walk) {
			const { page, width, flow } = walk;
			mkdirSync(folder, { recursive: true });
			const cal = calendar(await zoneOf(walk));
			const day = cal.date();
			await put(walk, "Sketch the garden", cal.at(day, "10:00"), cal.at(day, "11:00"));
			await flow("calendar");
			await seen(view(page, "Day")).toBeChecked();
			for (const name of ["Day", "3 days", "Week", "Month"]) {
				await view(page, name).click();
				await seen(view(page, name)).toBeChecked();
				await seen(page.locator(name === "Month" ? ".cal-monthgrid" : name === "Week" && width === 390 ? ".cal-days" : ".cal-dayhours").first()).toBeVisible();
				assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " is wider than the screen");
				await page.screenshot({ path: `${folder}/new-${name.replace(" ", "-")}-${width}.png` });
			}
			await page.reload();
			await seen(view(page, "Month")).toBeChecked({ timeout: 30000 });
			await view(page, "Day").click();
		},
	},
	{
		name: "new look: one sentence, shown first, written once, and taken back",
		async run(walk) {
			const { page, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = shift(cal.date(), 1);
			await flow("calendar");
			await say(page).fill("paint the fence tomorrow at 3pm for 45 minutes");
			await seen(page.locator(".cal-says")).toContainText("Paint the fence");
			assert.deepEqual(await times(walk, "Paint the fence"), []);
			// The words stay through a reload, before anything was sent.
			await page.reload();
			await seen(say(page)).toHaveValue("paint the fence tomorrow at 3pm for 45 minutes", { timeout: 30000 });
			await say(page).press("Enter");
			await seen(button(page, "Yes, put it in")).toBeFocused();
			await page.keyboard.press("Enter");
			await seen(told(page)).toContainText("Paint the fence is in");
			assert.deepEqual(await times(walk, "Paint the fence"), [[cal.at(day, "15:00"), cal.at(day, "15:45")]]);
			await seen(say(page)).toHaveValue("");
			await told(page).getByRole("button", { name: "Undo" }).click();
			await expect.poll(() => times(walk, "Paint the fence"), { timeout: 15000 }).toEqual([]);
		},
	},
	{
		name: "new look: moved by key, by button and by hand, and back",
		async run(walk) {
			const { page, width, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = shift(cal.date(), 3);
			const [from, to] = [cal.at(day, "10:00"), cal.at(day, "11:30")];
			await put(walk, "Mend the bike", from, to);
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await event(page, "Mend the bike").focus();
			await page.keyboard.press("Shift+ArrowDown");
			await expect.poll(() => times(walk, "Mend the bike"), { timeout: 15000 }).toEqual([[from + quarter, to + quarter]]);
			await told(page).getByRole("button", { name: "Undo" }).click();
			await expect.poll(() => times(walk, "Mend the bike"), { timeout: 15000 }).toEqual([[from, to]]);
			await event(page, "Mend the bike").click();
			await button(page, "15 min longer").click();
			await expect.poll(() => times(walk, "Mend the bike"), { timeout: 15000 }).toEqual([[from, to + quarter]]);
			await button(page, "Close").click();
			if (width === 1280) {
				await event(page, "Mend the bike").scrollIntoViewIfNeeded();
				const box = await event(page, "Mend the bike").boundingBox();
				assert(box);
				await page.mouse.move(box.x + 40, box.y + 20);
				await page.mouse.down();
				await page.mouse.move(box.x + 44, box.y + 20 + 72, { steps: 8 });
				await seen(page.locator(".cal-ghost")).toBeVisible();
				await page.screenshot({ path: `${folder}/new-drag-${width}.png` });
				await page.mouse.up();
				await expect.poll(() => times(walk, "Mend the bike"), { timeout: 15000 }).toEqual([[from + 4 * quarter, to + 5 * quarter]]);
			}
		},
	},
	{
		name: "new look: an event is changed in its form, with our own pickers, and both can be undone",
		async run(walk) {
			const { page, width, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = shift(cal.date(), 2);
			await put(walk, "Bake bread", cal.at(day, "09:00"), cal.at(day, "10:00"));
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await event(page, "Bake bread").click();
			await page.screenshot({ path: `${folder}/new-event-${width}.png` });
			await button(page, "Change").click();
			assert.equal(await page.getByRole("dialog").locator("input[type=date], input[type=time]").count(), 0);
			await page.getByLabel("Place, if there is one").fill("Kitchen");
			await button(page, /^Until/).click();
			await page.getByPlaceholder("Or type 9:40").fill("11:20");
			await page.getByPlaceholder("Or type 9:40").press("Enter");
			await button(page, "Save").click();
			await seen(told(page)).toContainText("Bake bread is changed.");
			assert.deepEqual(await times(walk, "Bake bread @ Kitchen"), [[cal.at(day, "09:00"), cal.at(day, "11:20")]]);
			await told(page).getByRole("button", { name: "Undo" }).click();
			await expect.poll(() => times(walk, "Bake bread"), { timeout: 15000 }).toEqual([[cal.at(day, "09:00"), cal.at(day, "10:00")]]);
			await event(page, "Bake bread").click();
			await button(page, "Remove").click();
			await seen(told(page)).toContainText("Bake bread is removed.");
			assert.deepEqual(await times(walk, "Bake bread"), []);
			await told(page).getByRole("button", { name: "Undo" }).click();
			await expect.poll(async () => (await times(walk, "Bake bread")).length, { timeout: 15000 }).toBe(1);
		},
	},
	{
		name: "new look: time for yourself has our fields and can be undone",
		async run(walk) {
			const { page, rows, user, flow } = walk;
			await flow("calendar");
			await button(page, "More for the calendar").click();
			await page.getByRole("menuitem", { name: "Keep time for yourself" }).click();
			await page.getByLabel("What is it", { exact: true }).fill("Read by the window");
			await button(page, "30 min").click();
			await button(page, "Save").click();
			const kept = () => rows`select duration_minutes from time_blocks where user_id=${user.id} and title='Read by the window' and deleted_at is null`;
			await expect.poll(async () => {
				// Something else can be there already. Then the calendar asks, and both may stay.
				const both = page.locator("dialog.calendar-check").getByText("Keep both");
				if (await both.isVisible()) await both.click();
				return (await kept()).map((row: { duration_minutes: number }) => row.duration_minutes);
			}, { timeout: 20000 }).toEqual([30]);
			await told(page).getByRole("button", { name: "Undo" }).click();
			await expect.poll(async () => (await kept()).length, { timeout: 15000 }).toBe(0);
		},
	},
	{
		name: "new look: a sentence is the same event after a reload, slowly, without a network, and for one person only",
		async run(walk) {
			const { page, width, flow, rows, user, button: press, signBackIn } = walk;
			const cal = calendar(await zoneOf(walk));
			// A day of its own: where something else stands at the same hour, the calendar asks first.
			const day = shift(cal.date(), 9);
			const box = page.getByLabel("Tell Tempo what is on");
			const tell = async (words: string) => { await box.fill(words); await press("Yes, put it in").click(); };
			await flow("calendar");
			const slow = "Slow tea " + width;
			// A slow answer: one event, also when somebody presses again.
			await page.route("**/api/**", async (route) => { await new Promise((done) => setTimeout(done, 900)); await route.continue().catch(() => { /* The step is over and its slow line with it. */ }); });
			try {
				await tell(slow + " in 9 days at 15:00 at the corner");
				await expect.poll(() => times(walk, slow + " @ the corner"), { timeout: 20000 }).toEqual([[cal.at(day, "15:00"), cal.at(day, "16:00")]]);
			} finally { await page.unroute("**/api/**"); }
			await page.reload();
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await expect(event(page, slow)).toContainText("3:00 PM");
			// No network: the words stay, and nothing is there twice afterwards.
			const lost = "Lost tea " + width;
			await page.context().setOffline(true);
			try {
				await tell(lost + " in 9 days at 17:00");
				await page.waitForTimeout(1500);
				await expect(box).toHaveValue(new RegExp(lost));
			} finally { await page.context().setOffline(false); }
			await press("Yes, put it in").click();
			await expect.poll(() => times(walk, lost), { timeout: 15000 }).toEqual([[cal.at(day, "17:00"), cal.at(day, "18:00")]]);
			// Words that wait are still there after a reload, and only for the person who wrote them.
			const waiting = "Waiting tea " + width + " on Friday";
			await box.fill(waiting);
			await page.waitForTimeout(600);
			page.once("dialog", (dialog) => void dialog.accept());
			await page.reload();
			await expect(box).toHaveValue(waiting);
			page.once("dialog", (dialog) => void dialog.accept());
			await (await signOutButton(page)).click();
			await page.waitForURL(/\/sign-in/);
			await signBackIn(true);
			await page.goto(walk.beta + "/calendar");
			await page.waitForTimeout(1500);
			assert(!/tea /.test(await page.locator("body").innerText()));
			assert.equal(await page.locator("textarea").evaluateAll((all) => all.some((one) => /tea /.test((one as HTMLTextAreaElement).value))), false);
			await (await signOutButton(page)).click();
			await page.waitForURL(/\/sign-in/);
			await signBackIn();
			await rows`update calendar_events set deleted_at = 1 where user_id = ${user.id} and title like '%tea %'`;
			await flow("calendar");
		},
	},
	{
		name: "new look: words of danger bring the numbers and no appointment",
		async run({ page, flow }) {
			await flow("calendar");
			await say(page).fill("I want to kill myself tomorrow at 3");
			await seen(page.locator('a[href="tel:1201"]').first()).toBeVisible();
			await seen(button(page, "Yes, put it in")).toHaveCount(0);
			for (const number of ["101", "1201"])
				assert(await page.evaluate((to) => [...document.querySelectorAll<HTMLElement>(`a[href="tel:${to}"]`)].some((link) => {
					const box = link.getBoundingClientRect();
					return box.width > 0 && link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
				}), number), number + " cannot be pressed");
			await say(page).fill("");
		},
	},
];

/* ---- What the steps of the calendar before this one proved, with the buttons of now ---- */
const form = (page: Page) => page.getByRole("dialog");
const name = (page: Page) => form(page).getByLabel("What is it", { exact: true });
/** A time in the form, typed. `which`: From or Until. */
async function setTime(page: Page, which: "From" | "Until", time: string) {
	await form(page).getByRole("button", { name: new RegExp("^" + which + ": ") }).click();
	await page.getByLabel(which + ", type a time").fill(time);
	await page.keyboard.press("Enter");
}
async function newEvent(page: Page, title: string, from: string, until: string) {
	await button(page, "New event").first().click();
	await name(page).fill(title);
	await setTime(page, "From", from);
	await setTime(page, "Until", until);
}
const save = (page: Page) => form(page).getByRole("button", { name: "Save", exact: true }).click();
/** The night is quiet time: Tempo asks first, and the person keeps both. */
async function keepBoth(page: Page) {
	const both = page.getByRole("button", { name: "Keep both", exact: true });
	await expect(both).toBeVisible({ timeout: 15000 });
	await both.click();
}
/** Another window of the same person, opened from this one: the browser gives it a copy of what is not saved yet. */
async function copyOf(walk: Walk, day: string) {
	const popup = walk.page.waitForEvent("popup");
	await walk.page.evaluate(() => { window.open(location.href, "_blank"); });
	const second = await popup;
	await second.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
	await button(second, "Day after").waitFor();
	await goTo(second, calendar(await zoneOf(walk)).date(), day);
	return second;
}
/** The names of the calendar's drafts that this window still holds. */
const eventDrafts = (page: Page) => page.evaluate(() => {
	const raw = sessionStorage.getItem("tempo:flow:tab:v1");
	const pages: [string, unknown][] = raw ? JSON.parse(JSON.parse(raw).data).pages : [];
	return pages.map(([key]) => key).filter((key) => /^(?:form:event:|calendar:)/.test(key));
});
const writes = "**/api/**";
const isWrite = (route: import("@playwright/test").Route) => route.request().method() === "POST" && /calendar_events|flow\/today/.test(route.request().url()) &&
	!/"op":"(?:range|open_day|check_time|check_days)"/.test(route.request().postData() ?? "");

steps.push(
	{
		name: "new look: a lost answer, Save again and a second Save make one event",
		async run(walk) {
			const { page, width, flow, rows, user } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = cal.date();
			const title = "Lost answer " + width;
			await flow("calendar");
			await newEvent(page, title, "20:15", "20:45");
			let lost = 0;
			await page.route(writes, async (route) => {
				if (!isWrite(route) || lost) return route.fallback();
				lost++;
				await route.fetch({ ignoreHTTPSErrors: true });
				await route.abort("failed");
			});
			await save(page);
			await expect.poll(() => lost, { timeout: 15000 }).toBe(1);
			await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(day, "20:15"), cal.at(day, "20:45")]]);
			await page.unroute(writes);
			// Tempo may ask again by itself and close the form. If it stays open, the person saves again.
			const closed = await form(page).waitFor({ state: "hidden", timeout: 8000 }).then(() => true, () => false);
			if (!closed) await save(page);
			await expect(form(page)).toHaveCount(0, { timeout: 15000 });
			assert.equal((await times(walk, title)).length, 1);
			// Changed twice, still the same event.
			const [first] = await rows`select id from calendar_events where user_id=${user.id} and title=${title} and deleted_at is null`;
			for (const until of ["21:00", "21:30"]) {
				await event(page, title).click();
				await button(page, "Change").click();
				await setTime(page, "Until", until);
				await save(page);
				await expect(form(page)).toHaveCount(0, { timeout: 15000 });
				await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(day, "20:15"), cal.at(day, until)]]);
			}
			const [last] = await rows`select id from calendar_events where user_id=${user.id} and title=${title} and deleted_at is null`;
			assert.equal(last.id, first.id);
		},
	},
	{
		name: "new look: a failed save keeps the form, its words survive a reload, and one event comes of it",
		async run(walk) {
			const { page, width, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			const title = "Failed first " + width;
			await flow("calendar");
			await newEvent(page, title, "19:15", "19:45");
			await page.route(writes, (route) => isWrite(route) ? route.fulfill({ status: 503, json: { error: "unavailable" } }) : route.fallback());
			await save(page);
			await expect(form(page).getByRole("alert").first()).toBeVisible({ timeout: 15000 });
			await expect(name(page)).toHaveValue(title);
			assert.deepEqual(await times(walk, title), []);
			await page.unroute(writes);
			page.once("dialog", (dialog) => void dialog.accept());
			await page.reload();
			await page.locator(".cal-sheet").waitFor();
			if (!await form(page).count()) await button(page, "New event").first().click();
			await expect(name(page)).toHaveValue(title);
			await save(page);
			await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(cal.date(), "19:15"), cal.at(cal.date(), "19:45")]]);
		},
	},
	{
		name: "new look: another tab changed it, or took it away: nothing is overwritten and no word is lost",
		async run(walk) {
			const { page, width, flow, rows, user } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = cal.date();
			const title = "Two tabs " + width;
			const id = await put(walk, title, cal.at(day, "18:00"), cal.at(day, "18:30"));
			await flow("calendar");
			await event(page, title).click();
			await button(page, "Change").click();
			await name(page).fill(title + " mine");
			await rows`update calendar_events set title=${title + " theirs"}, updated_at=updated_at+5 where id=${id}`;
			await save(page);
			await expect(form(page)).toContainText("The saved text changed", { timeout: 15000 });
			await expect(form(page)).toContainText(title + " theirs");
			assert.equal((await rows`select title from calendar_events where id=${id}`)[0].title, title + " theirs");
			await button(page, "Keep my draft").click();
			await expect(name(page)).toHaveValue(title + " mine");
			await save(page);
			await expect.poll(async () => (await rows`select title from calendar_events where id=${id}`)[0].title, { timeout: 15000 }).toBe(title + " mine");
			await expect(form(page)).toHaveCount(0, { timeout: 15000 });
			// Taken away in the other tab while it is being changed here.
			await event(page, title + " mine").click();
			await button(page, "Change").click();
			await name(page).fill(title + " kept");
			await rows`update calendar_events set deleted_at=${Date.now()}, updated_at=updated_at+5 where id=${id}`;
			await save(page);
			await expect(form(page).getByRole("alert").first()).toBeVisible({ timeout: 15000 });
			await expect(name(page)).toHaveValue(title + " kept");
			assert.equal((await times(walk, title + " kept")).length, 0);
			await save(page);
			await expect.poll(() => times(walk, title + " kept"), { timeout: 15000 }).toEqual([[cal.at(day, "18:00"), cal.at(day, "18:30")]]);
			assert((await rows`select deleted_at from calendar_events where id=${id}`)[0].deleted_at);
			await rows`update calendar_events set deleted_at=1 where user_id=${user.id} and title=${title + " kept"}`;
		},
	},
	{
		name: "new look: over midnight on both days, and an end day that stays",
		async run(walk) {
			const { page, width, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = shift(cal.date(), 4);
			const title = "Night train " + width;
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await newEvent(page, title, "23:00", "01:00");
			await save(page);
			await keepBoth(page);
			await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(day, "23:00"), cal.at(shift(day, 1), "01:00")]]);
			await expect(event(page, title)).toBeVisible();
			await button(page, "Day after").click();
			await expect(event(page, title)).toBeVisible();
			await event(page, title).click();
			await button(page, "Change").click();
			await setTime(page, "From", "22:30");
			await save(page);
			await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(day, "22:30"), cal.at(shift(day, 1), "01:00")]]);
		},
	},
	{
		name: "new look: crowded hours, the borders of a month and an empty list",
		async run(walk) {
			const { page, width, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = shift(cal.date(), 6);
			for (let i = 1; i <= 6; i++) await put(walk, `Crowd ${i} ${width}`, cal.at(day, "10:00"), cal.at(day, "11:00"));
			await flow("calendar");
			await goTo(page, cal.date(), day);
			const more = page.locator(".cal-plus").first();
			await expect(more).toBeVisible();
			const shown = await page.locator(".cal-hours .cal-event").filter({ hasText: "Crowd" }).count();
			await expect(more).toHaveText("+" + (6 - shown));
			assert(await page.locator(".cal-hours .cal-event").filter({ hasText: "Crowd" }).evaluateAll((all) => all.every((one, i) => all.slice(i + 1).every((other) => {
				const [a, b] = [one.getBoundingClientRect(), other.getBoundingClientRect()];
				return a.right <= b.left + 1 || b.right <= a.left + 1;
			}))), "two events lie on each other");
			await more.click();
			for (let i = 1; i <= 6; i++) await expect(page.locator(".cal-new").getByText(`Crowd ${i} ${width}`).first()).toBeVisible();
			await view(page, "Month").click();
			const cells = page.locator(".cal-monthgrid [data-drop], .cal-monthgrid button[aria-label*='Open the day']");
			assert((await cells.count()) >= 28);
			await view(page, "Day").click();
			await goTo(page, day, shift(day, 20));
			await expect(page.getByRole("heading", { name: "An open day" })).toHaveCount(1);
			assert.deepEqual(await page.locator(".cal-hours .cal-event").count(), 0);
		},
	},
	{
		name: "new look: a refresh that fails keeps what is known and the words, and Try again works",
		async run(walk) {
			const { page, width, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			await put(walk, "Known " + width, cal.at(cal.date(), "17:00"), cal.at(cal.date(), "17:30"));
			await flow("calendar");
			await expect(event(page, "Known " + width)).toBeVisible();
			await say(page).fill("Kept words " + width);
			let fail = true;
			await page.route("**/api/flow/today", (route) => fail && /"op":"range"/.test(route.request().postData() ?? "") ? route.fulfill({ status: 503, json: { error: "unavailable" } }) : route.fallback());
			await button(page, "Day after").click();
			await button(page, "Day before").click();
			await page.evaluate(() => window.dispatchEvent(new Event("focus")));
			const again = page.locator(".cal-trouble").getByRole("button", { name: "Try again" });
			await expect(again).toBeVisible({ timeout: 20000 });
			await expect(event(page, "Known " + width)).toBeVisible();
			await expect(say(page)).toHaveValue("Kept words " + width);
			fail = false;
			await again.click();
			await expect(page.locator(".cal-trouble")).toHaveCount(0, { timeout: 15000 });
			await page.unroute("**/api/flow/today");
			await say(page).fill("");
		},
	},
	{
		name: "new look: two quick moves and both answers late",
		async run(walk) {
			const { page, width, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = cal.date();
			const title = "Quick steps " + width;
			await put(walk, title, cal.at(day, "13:00"), cal.at(day, "14:00"));
			await flow("calendar");
			await event(page, title).focus();
			await page.route("**/api/flow/today", async (route) => {
				if (/"op":"move"/.test(route.request().postData() ?? "")) await new Promise((done) => setTimeout(done, 700));
				await route.fallback();
			});
			await page.keyboard.press("Shift+ArrowDown");
			await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(day, "13:15"), cal.at(day, "14:15")]]);
			await event(page, title).focus();
			await page.keyboard.press("Shift+ArrowDown");
			await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(day, "13:30"), cal.at(day, "14:30")]]);
			await told(page).getByRole("button", { name: "Undo" }).click();
			await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(day, "13:15"), cal.at(day, "14:15")]]);
			await page.unroute("**/api/flow/today");
		},
	},
	{
		name: "new look: the hour is the hour of the person's own clock, not of the device",
		async run(walk) {
			const { page, width, flow, rows, user } = walk;
			const before = await zoneOf(walk);
			const far = before === "Asia/Tokyo" ? "America/Lima" : "Asia/Tokyo";
			const cal = calendar(far);
			const title = "Far away " + width;
			try {
				await rows`update user_preferences set time_zone=${far} where user_id=${user.id}`;
				await flow("calendar");
				await say(page).fill(title + " tomorrow at 15:00");
				await expect(page.locator(".cal-says")).toContainText("3:00 PM");
				await button(page, "Yes, put it in").click();
				await expect.poll(() => times(walk, title), { timeout: 15000 }).toEqual([[cal.at(shift(cal.date(), 1), "15:00"), cal.at(shift(cal.date(), 1), "16:00")]]);
			} finally {
				await rows`update user_preferences set time_zone=${before} where user_id=${user.id}`;
			}
		},
	},
	{
		name: "new look: a finger that scrolls changes nothing in any view",
		async run(walk) {
			const { page, width, flow, rows, user } = walk;
			if (width !== 390) return;
			const all = async () => JSON.stringify(await rows`select id,title,starts_at_ms,ends_at_ms,deleted_at from calendar_events where user_id=${user.id} order by id`);
			await flow("calendar");
			const before = await all();
			const cdp = await page.context().newCDPSession(page);
			for (const mode of ["Day", "3 days", "Week", "Month"]) {
				await view(page, mode).click();
				const box = (await page.locator(".cal-body").boundingBox())!;
				const [x, y] = [box.x + box.width / 2, Math.min(box.y + 260, 700)];
				await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
				for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 22 }] });
				await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
				await page.waitForTimeout(250);
				await expect(form(page)).toHaveCount(0);
				await expect(view(page, mode)).toBeChecked();
			}
			await cdp.detach();
			assert.equal(await all(), before);
			await view(page, "Day").click();
		},
	},
	{
		name: "new look: words typed over those of an event taken away elsewhere stay when the form is closed",
		async run(walk) {
			const { page, width, flow, rows } = walk;
			const cal = calendar(await zoneOf(walk));
			const title = "Taken away " + width;
			// A day of its own: the words of another event that was taken away would come back first.
			const day = shift(cal.date(), 11);
			const id = await put(walk, title, cal.at(day, "15:00"), cal.at(day, "15:30"));
			const asked: string[] = [];
			// The browser's own question before a reload is not one of Tempo's.
			const question = (dialog: import("@playwright/test").Dialog) => { if (dialog.type() !== "beforeunload") asked.push(dialog.message()); void dialog.accept(); };
			page.on("dialog", question);
			try {
				await flow("calendar");
				await goTo(page, cal.date(), day);
				await event(page, title).click();
				await button(page, "Change").click();
				await name(page).fill(title + " changed");
				await rows`update calendar_events set deleted_at=${Date.now()}, updated_at=updated_at+5 where id=${id}`;
				await flow("calendar");
				await seen(page.getByText(/An event was removed/).first()).toBeVisible();
				await goTo(page, cal.date(), day);
				await button(page, "New event").first().click();
				await expect(name(page)).toHaveValue(title + " changed");
				await name(page).fill("New words " + width);
				await button(page, "Close").click();
				await expect(form(page)).toHaveCount(0);
				await button(page, "New event").first().click();
				await expect(name(page)).toHaveValue("New words " + width);
				await name(page).fill("");
				await button(page, "Close").click();
				assert.deepEqual(asked, []);
				assert.equal((await times(walk, title + " changed")).length, 0);
			} finally {
				page.off("dialog", question);
			}
		},
	},
	// A second window takes a copy of the words that are not saved yet. Both can save: that is one event, or two on purpose.
	{
		name: "new look: a copied draft and simultaneous submits save one event",
		async run(walk) {
			const { page, width, flow } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = shift(cal.date(), 14);
			const title = "Paired event " + width;
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await newEvent(page, title, "09:00", "09:30");
			const second = await copyOf(walk, day);
			try {
				await button(second, "New event").first().click();
				await expect(name(second)).toHaveValue(title);
				await Promise.all([page, second].map((tab) => form(tab).locator("form").evaluate((one) => {
					(one as HTMLFormElement).requestSubmit();
					(one as HTMLFormElement).requestSubmit();
				})));
				for (const tab of [page, second]) {
					await expect(form(tab)).toHaveCount(0, { timeout: 20000 });
					await expect.poll(() => eventDrafts(tab)).toEqual([]);
				}
				assert.deepEqual(await times(walk, title), [[cal.at(day, "09:00"), cal.at(day, "09:30")]]);
			} finally {
				await second.close();
			}
		},
	},
	{
		name: "new look: a copied draft can be saved as an event of its own",
		async run(walk) {
			const { page, width, flow, rows, user } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = shift(cal.date(), 15);
			const [first, other] = ["Dentist appointment " + width, "Grocery run " + width];
			const read = async () => (await rows`select id,title,starts_at_ms,updated_at from calendar_events where user_id=${user.id} and title in (${first},${other}) and deleted_at is null order by title`).map((row: object) => ({ ...row }));
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await newEvent(page, first, "09:00", "09:30");
			const second = await copyOf(walk, day);
			try {
				await button(second, "New event").first().click();
				await expect(name(second)).toHaveValue(first);
				await name(second).fill(other);
				await save(page);
				await expect(form(page)).toHaveCount(0, { timeout: 15000 });
				await save(second);
				await expect(form(second)).toContainText("Save again to apply your changes to that event", { timeout: 15000 });
				const before = await read();
				assert.equal(before.length, 1);
				await button(second, "Save as a new one").click();
				await keepBoth(second);
				await expect(form(second)).toHaveCount(0, { timeout: 15000 });
				const after = await read();
				assert.equal(after.length, 2);
				assert.deepEqual(after[0], before[0]);
				assert.equal(after[1].title, other);
				assert.equal(Number(after[1].starts_at_ms), cal.at(day, "09:00"));
				assert.notEqual(after[0].id, after[1].id);
			} finally {
				await second.close();
			}
		},
	},
	{
		name: "new look: time kept for yourself keeps its words, and a copy of it can be saved by itself",
		async run(walk) {
			const { page, width, flow, rows, user } = walk;
			const cal = calendar(await zoneOf(walk));
			const day = shift(cal.date(), 16);
			const [first, other] = ["First hour " + width, "Second hour " + width];
			const keep = async (tab: Page) => {
				await button(tab, "More for the calendar").click();
				await tab.getByRole("menuitem", { name: "Keep time for yourself" }).click();
			};
			const read = async () => (await rows`select id,title,updated_at from time_blocks where user_id=${user.id} and local_date=${day} and deleted_at is null order by title`).map((row: object) => ({ ...row }));
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await keep(page);
			await name(page).fill(first);
			// Closed and opened again, and after a reload: nothing is lost and nothing was saved.
			await button(page, "Close").click();
			await expect(form(page)).toHaveCount(0);
			await keep(page);
			await expect(name(page)).toHaveValue(first);
			await button(page, "Close").click();
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await keep(page);
			await expect(name(page)).toHaveValue(first);
			assert.deepEqual(await read(), []);
			const second = await copyOf(walk, day);
			try {
				await keep(second);
				await expect(name(second)).toHaveValue(first);
				await name(second).fill(other);
				await save(page);
				await expect(form(page)).toHaveCount(0, { timeout: 15000 });
				const before = await read();
				assert.equal(before.length, 1);
				await save(second);
				await expect(form(second)).toContainText("Save again to apply your changes to that block", { timeout: 15000 });
				await button(second, "Save as a new one").click();
				await keepBoth(second);
				await expect(form(second)).toHaveCount(0, { timeout: 15000 });
				const after = await read();
				assert.equal(after.length, 2);
				assert.deepEqual(after[0], before[0]);
				assert.equal(after[1].title, other);
				assert.notEqual(after[0].id, after[1].id);
				await expect.poll(() => eventDrafts(second)).toEqual([]);
			} finally {
				await second.close();
			}
		},
	},
	{
		name: "new look: a closed form asks nothing, keeps its words, and lets the person leave",
		async run(walk) {
			const { page, width, flow } = walk;
			const title = "Half written " + width;
			await flow("calendar");
			await button(page, "New event").first().click();
			await name(page).fill(title);
			let asked = false;
			const question = (dialog: import("@playwright/test").Dialog) => { asked = true; void dialog.accept(); };
			page.on("dialog", question);
			await button(page, "Close").click();
			await expect(form(page)).toHaveCount(0);
			assert.equal(asked, false);
			await button(page, "New event").first().click();
			await expect(name(page)).toHaveValue(title);
			await button(page, "Close").click();
			await walk.navigate("tasks");
			await walk.navigate("calendar");
			await button(page, "New event").first().click();
			await expect(name(page)).toHaveValue(title);
			await name(page).fill("");
			await button(page, "Close").click();
			assert.equal(asked, false);
			page.off("dialog", question);
			assert.deepEqual(await times(walk, title), []);
		},
	},
);

for (const step of steps) {
	const run = step.run;
	step.run = async (walk) => {
		try { await run(walk); } finally {
			await walk.page.unrouteAll({ behavior: "ignoreErrors" });
			await walk.page.context().setOffline(false);
		}
	};
}
