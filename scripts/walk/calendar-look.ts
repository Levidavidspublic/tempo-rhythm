// The calendar in the new look, over the real pages, the real server and a real database. Invented content only.
// It takes the place of the steps in calendar.ts when the new look is on, because the screen has other buttons then.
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
	const [row] = await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},${title},${from},${to},1,1) returning id`;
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
			const day = shift(cal.date(), 1);
			const box = page.getByLabel("Tell Tempo what is on");
			const tell = async (words: string) => { await box.fill(words); await press("Yes, put it in").click(); };
			await flow("calendar");
			const slow = "Slow tea " + width;
			// A slow answer: one event, also when somebody presses again.
			await page.route("**/api/**", async (route) => { await new Promise((done) => setTimeout(done, 900)); await route.continue(); });
			await tell(slow + " tomorrow at 15:00 at the corner");
			await expect.poll(() => times(walk, slow + " @ the corner"), { timeout: 15000 }).toEqual([[cal.at(day, "15:00"), cal.at(day, "16:00")]]);
			await page.unroute("**/api/**");
			await page.reload();
			await flow("calendar");
			await goTo(page, cal.date(), day);
			await expect(event(page, slow)).toContainText("3:00 PM");
			// No network: the words stay, and nothing is there twice afterwards.
			const lost = "Lost tea " + width;
			await page.context().setOffline(true);
			await tell(lost + " tomorrow at 17:00");
			await page.waitForTimeout(1500);
			await expect(box).toHaveValue(new RegExp(lost));
			await page.context().setOffline(false);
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
