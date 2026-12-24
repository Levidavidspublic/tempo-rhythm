import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import type { AreaStep } from "../tempo-walk";

const folder = "/home/user/w/reports/calendar";
const seen = expect.configure({ timeout: 15000 });
const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const dateField = (page: Page) => page.locator(".cal-actions input[type=date]");
const editor = (page: Page) => page.getByRole("dialog");
const input = (page: Page, name: string) =>
	editor(page).locator("input[name=" + name + "]");
const move = (page: Page, title: string) =>
	button(page, "Move or change length of " + title);
async function drag(page: Page, name: string, dy: number) {
	const handle = button(page, name);
	await handle.evaluate((e) => e.scrollIntoView({ block: "center" }));
	const box = await handle.boundingBox();
	assert(box);
	const x = box.x + box.width / 2,
		y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x, y + dy, { steps: 8 });
	await page.mouse.up();
}
export const steps: AreaStep[] = [
	{
		name: "five views, persisted moves and placement",
		async run({ page, rows, user, other, width, flow }) {
			mkdirSync(folder, { recursive: true });
			const [pref] =
				await rows`select theme,time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
			if (!pref)
				await rows`insert into user_preferences(user_id) values(${user.id})`;
			const zone =
				pref?.time_zone ??
				(await page.evaluate(
					() => Intl.DateTimeFormat().resolvedOptions().timeZone,
				));
			const cal = calendar(zone);
			const date = shift(cal.date(), 10);
			const title = "Make a sketch";
			const start = cal.at(date, "10:00");
			const [block] =
				await rows`insert into time_blocks(user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
   values(${user.id},${title},${date},600,45,${start},${start + 2700000},'focus','planned','user',1,1) returning id`;
			for (const [i, name] of [
				"Lunch outside",
				"Pick up a book",
				"Write a letter",
				"Water the plants",
				"Make soup",
			].entries()) {
				const at = cal.at(shift(date, i), "13:00");
				await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},${name},${at},${at + 3600000},1,1)`;
			}
			const [task] =
				await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at) values(${user.id},'Collect prints','todo','medium',1,1) returning id`;
			const check = async (at: number, length: number) => {
				const [saved] =
					await rows`select starts_at_ms,ends_at_ms,duration_minutes,updated_at from time_blocks where user_id=${user.id} and id=${block.id}`;
				assert.equal(Number(saved.starts_at_ms), at);
				assert.equal(Number(saved.ends_at_ms), at + length * 60000);
				assert.equal(saved.duration_minutes, length);
				return Number(saved.updated_at);
			};
			const show = async (p: Page) => {
				await dateField(p).fill(date);
				await move(p, title).waitFor();
			};
			const modes =
				width === 390
					? ["Day", "3 days", "Month", "List"]
					: ["Day", "3 days", "Week", "Month", "List"];
			let at = start;
			for (const theme of ["light", "dark"]) {
				await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
				await flow("calendar");
				await seen(page.locator(".tf")).toHaveAttribute(
					"data-zen-theme",
					theme,
				);
				if (width === 390 && theme === "light")
					await seen(button(page, "Day")).toHaveAttribute(
						"aria-pressed",
						"true",
					);
				await show(page);
				for (const mode of modes) {
					await button(page, mode).click();
					await move(page, title).waitFor();
					if (mode === "Month")
						await seen(page.locator(".cal-date")).toHaveCount(42);
					assert(
						await page.evaluate(
							() => document.documentElement.scrollWidth <= innerWidth,
						),
					);
					await page.screenshot({
						path:
							folder +
							"/" +
							mode.replace(" ", "-") +
							"-" +
							width +
							"-" +
							theme +
							".png",
					});
					if (theme === "dark") continue;
					await move(page, title).press("Enter");
					at += 900000;
					await input(page, "time").fill(cal.time(at));
					await input(page, "length").press("Enter");
					await editor(page).waitFor({ state: "hidden" });
					await check(at, 45);
					await page.reload();
					await show(page);
					await seen(button(page, mode)).toHaveAttribute(
						"aria-pressed",
						"true",
					);
					await seen(move(page, title).locator("..")).toContainText(
						cal.time(at).replace(/^0/, ""),
					);
					await check(at, 45);
				}
			}
			await rows`update user_preferences set theme=${pref?.theme ?? "system"} where user_id=${user.id}`;
			await button(page, "Day").click();
			await drag(page, "Open " + title + " in Plan", 24);
			at += 900000;
			await seen(page.locator(".cal output")).toHaveText("Saved");
			await check(at, 45);
			await seen(move(page, title).locator("..")).toContainText(cal.time(at));
			await drag(page, "Move or change length of " + title, 24);
			await seen(
				page.locator(".cal-piece").filter({ hasText: title }),
			).toHaveCSS("height", "96px");
			await check(at, 60);
			await page.locator(".cal-free").first().press("Enter");
			await input(page, "title").fill("Read a chapter");
			await input(page, "time").fill("16:00");
			await input(page, "length").press("Enter");
			await move(page, "Read a chapter").waitFor();
			const [added] =
				await rows`select starts_at_ms from time_blocks where user_id=${user.id} and title='Read a chapter'`;
			assert.equal(Number(added.starts_at_ms), cal.at(date, "16:00"));
			if (width === 390) await button(page, "Not planned yet").click();
			await page.getByRole("button", { name: /Collect prints/ }).click();
			const proposed = await input(page, "time").inputValue();
			const [before] =
				await rows`select count(*)::int as n from time_blocks where task_id=${task.id}`;
			assert.equal(before.n, 0);
			await button(page, "Yes, schedule it").click();
			await move(page, "Collect prints").waitFor();
			const [placed] =
				await rows`select starts_at_ms from time_blocks where user_id=${user.id} and task_id=${task.id}`;
			assert.equal(Number(placed.starts_at_ms), cal.at(date, proposed));
			const tab = await page.context().newPage();
			try {
				await tab.goto(page.url());
				await show(tab);
				await move(tab, title).click();
				await move(page, title).click();
				await input(page, "length").fill("75");
				await input(page, "length").press("Enter");
				await editor(page).waitFor({ state: "hidden" });
				const version = await check(at, 75);
				await input(tab, "length").fill("90");
				await input(tab, "length").press("Enter");
				await tab
					.getByText("This changed in another tab", { exact: true })
					.waitFor();
				await seen(
					tab.locator(".cal-piece").filter({ hasText: title }),
				).toHaveCSS("height", "120px");
				await check(at, 75);
				const [hidden] =
					await rows`select flow_today(${other.id},'range',jsonb_build_object('from',${date}::text,'to',${date}::text)) as data`;
				assert(!JSON.stringify(hidden.data).includes(block.id));
				const [denied] =
					await rows`select flow_today(${other.id},'move',${JSON.stringify({ kind: "block", id: block.id, version, startsAtMs: at, endsAtMs: at + 3600000 })}::text::jsonb) as data`;
				assert.equal(denied.data.error, "missing");
				await check(at, 75);
			} finally {
				await tab.close();
			}
		},
	},
];
