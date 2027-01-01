import { signOutButton } from "./part-looks";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page, type Route } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { words } from "../../apps/web/lib/time/words";
import type { AreaStep } from "../tempo-walk";
import { steps as newLook } from "./calendar-look";

const folder = process.env.TEMPO_CALENDAR_PICTURES || "/tmp/tempo-calendar";
const seen = expect.configure({ timeout: 15000 });
/** "15:05" as the walk's browser, which is in American English, writes it. */
const said = words("UTC", 0, "en-US").wall;
const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
function fetchPlain(route: Route) {
	return route.fetch({
		headers: { ...route.request().headers(), "accept-encoding": "identity" },
	});
}

let walking = "";

async function hold(
	page: Page,
	url: string,
	handler: (route: Route) => unknown,
	options?: { times?: number },
) {
	// Removing the last page route makes Playwright continue in-flight requests,
	// including range reads already passed to the walk's context handler.
	// Keep that handler in the chain and scope this override to its own tab.
	const context = page.context();
	let remaining = options?.times ?? Infinity;
	let active = 0;
	const wrapped = async (route: Route) => {
		if (!remaining || route.request().frame().page() !== page)
			return route.fallback();
		remaining--;
		active++;
		try {
			await handler(route);
		} finally {
			active--;
		}
	};
	await context.route(url, wrapped);
	return async () => {
		remaining = 0;
		try {
			const until = Date.now() + 15000;
			while (active) {
				if (Date.now() >= until)
					throw new Error(
						walking +
							": hold cleanup waited 15 seconds with " +
							active +
							" handler(s) still running",
					);
				await new Promise((resolve) => setTimeout(resolve, 25));
			}
		} finally {
			await context.unroute(url, wrapped);
		}
	};
}

async function closeTab(page: Page) {
	if (page.isClosed()) return;
	// Capture the caller now. A stack created inside the timer loses the step.
	const timeout = new Error("Calendar tab close timed out after 15 seconds");
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		await Promise.race([
			(async () => {
				await page.waitForLoadState("load");
				await page.unrouteAll({ behavior: "wait" });
				await page.close();
			})(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(timeout), 15000);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}

async function pickDay(p: Page, date: string) {
	await p.locator(".cal-heading").click();
	const picker = p.locator("[data-slot=calendar]");
	await picker.waitFor();
	const target = await p.evaluate(
		(day) => new Date(day + "T12:00:00").toLocaleDateString(),
		date,
	);
	const choice = picker.locator('button[data-day="' + target + '"]');
	// A press right after a page change can get lost, so each one is seen to turn the page before the next.
	const somewhere = picker.locator("button[data-day]").nth(10);
	for (let i = 0; i < 6 && !(await choice.count()); i++) {
		const before = await somewhere.getAttribute("data-day");
		await picker.getByRole("button", { name: /next month/i }).click();
		for (let n = 0; n < 20; n++) {
			if ((await somewhere.getAttribute("data-day")) !== before) break;
			await p.waitForTimeout(50);
		}
	}
	await choice.click();
}
async function newBlock(page: Page) {
	await button(page, "New").click();
	await button(page, "Block").click();
}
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
async function checkPicker(page: Page, width: number, theme: string) {
	await page.locator(".cal-heading").click();
	const picker = page.locator("[data-slot=calendar]");
	await picker.waitFor();
	await picker.evaluate(async (el) => {
		await document.fonts.ready;
		await Promise.all(
			el
				.closest("[data-slot=popover-content]")
				?.getAnimations()
				.map((a) => a.finished) ?? [],
		);
	});
	// The workspace can briefly hide during a session refresh. Check visibility
	// and measure in one browser frame so a hidden frame cannot supply zeroes.
	const measured = await page.waitForFunction(() => {
		const el = document.querySelector("[data-slot=calendar]");
		if (!el?.getClientRects().length) return;
		const rect = (node: Element) => node.getBoundingClientRect().toJSON();
		return {
			arrows: Array.from(el.querySelectorAll("nav button"), rect),
			title: rect(el.querySelector(".rdp-caption_label")!),
			dates: rect(el.querySelector("table")!),
		};
	});
	const bounds = await measured.jsonValue();
	await measured.dispose();
	assert(bounds);
	await page.screenshot({
		path: folder + "/fix2-picker-" + width + "-" + theme + ".png",
	});
	await page.keyboard.press("Escape");
	assert.equal(bounds.arrows.length, 2);
	const [prev, next] = bounds.arrows;
	const { title, dates } = bounds;
	console.log(
		"Calendar picker",
		width,
		theme,
		prev.right,
		title.left,
		title.right,
		next.left,
		Math.max(prev.bottom, next.bottom, title.bottom),
		dates.top,
	);
	assert(prev.width && next.width && title.width && dates.height);
	assert(
		prev.right <= title.left &&
			title.right <= next.left &&
			Math.max(prev.bottom, next.bottom, title.bottom) <= dates.top,
		JSON.stringify({ width, theme, prev, title, next, dates }),
	);
}

const steps: AreaStep[] = [
	{
		name: "five views, persisted moves and placement",
		async run({ page, rows, user, other, width, flow }) {
			mkdirSync(folder, { recursive: true });
			const [pref] =
				await rows`select theme,time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
			const zone =
				pref?.time_zone ??
				(await page.evaluate(
					() => Intl.DateTimeFormat().resolvedOptions().timeZone,
				));
			// As the app does it: a first row takes the zone of the browser. Without it the database writes UTC.
			if (!pref)
				await rows`insert into user_preferences(user_id,time_zone) values(${user.id},${zone})`;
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
				await pickDay(p, date);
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
				await checkPicker(page, width, theme);
				await button(page, "New").click();
				await button(page, "Add event").click();
				await input(page, "startTime").waitFor();
				await page.keyboard.press("Escape");
				await editor(page).waitFor({ state: "hidden" });
				await seen(button(page, "New")).toBeFocused();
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
					await page.evaluate(async () => {
						await document.fonts.ready;
					});
					if (width === 390) {
						assert(
							await page.locator(".cal-tools").evaluate(
								(el) =>
									el.clientHeight <= 110 &&
									Array.from(el.querySelectorAll("button")).every((button) => {
										const rect = button.getBoundingClientRect();
										return rect.left >= 0 && rect.right <= innerWidth;
									}),
							),
							"phone toolbar must fit in two rows",
						);
					}
					if (mode === "Month" && width === 390) {
						const contrast = await page
							.locator(".cal-date [data-kind=event]")
							.first()
							.evaluate((el) => {
								const probe = document.createElement("span");
								probe.style.backgroundColor = "var(--tp-paper)";
								el.append(probe);
								const luminance = (element: Element) => {
									const [r, g, b] = getComputedStyle(element)
										.backgroundColor.match(/\d+/g)!
										.map((n) => {
											const c = Number(n) / 255;
											return c <= 0.04045
												? c / 12.92
												: ((c + 0.055) / 1.055) ** 2.4;
										});
									return 0.2126 * r + 0.7152 * g + 0.0722 * b;
								};
								const dot = luminance(el),
									paper = luminance(probe);
								probe.remove();
								return (
									(Math.max(dot, paper) + 0.05) / (Math.min(dot, paper) + 0.05)
								);
							});
						assert(contrast >= 3, theme + " event contrast " + contrast);
					}
					if (mode !== "Day")
						await seen(page.locator(".cal-free")).toHaveCount(0);
					await page.screenshot({
						path:
							folder +
							"/fix2-" +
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
						said(cal.time(at)),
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
			await seen(move(page, title).locator("..")).toContainText(said(cal.time(at)));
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
			await seen(button(page, "Undo")).toHaveCount(0);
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
				await closeTab(tab);
			}
		},
	},
];

// A deliberately crowded fixture goes through the same review as a person.
async function crowdedId(w: CalendarWalk, kind: string, start: number, end: number) {
	const id = crypto.randomUUID();
	const key = kind + ":" + id;
	const checked = await w.api("today", "check_time", { key, start, end });
	assert.equal(checked.status, 200);
	if (checked.data.overlap) {
		const kept = await w.api("today", "check_time", { key, start, end, keep: checked.data.overlap.hits });
		assert.deepEqual(kept, { status: 200, data: {} });
	}
	return id;
}

const openDay = async (w: import("../tempo-walk").AreaWalk, offset: number) => {
	const { page, rows, user, flow } = w;
	const [pref] =
		await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
	const cal = calendar(
		pref?.time_zone ??
			(await page.evaluate(
				() => Intl.DateTimeFormat().resolvedOptions().timeZone,
			)),
	);
	const day = shift(cal.date(), offset);
	const open = async (date = day) => {
		await flow("calendar");
		await button(page, "Day").click();
		await pickDay(page, date);
		await page.locator('.cal-column[data-drop="' + date + '"]').waitFor();
	};
	const seed = async (title: string, time = "10:00", length = 60) => {
		const at = cal.at(day, time);
		const id = await crowdedId(w, "block", at, at + length * 60000);
		await rows`insert into time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
  values(${id},${user.id},${title},${day},${Number(time.slice(0, 2)) * 60},${length},${at},${at + length * 60000},'focus','planned','user',1,1)`;
		return at;
	};
	const saved = async (title: string) =>
		(
			await rows`select starts_at_ms from time_blocks where user_id=${user.id} and title=${title}`
		).map((r) => Number(r.starts_at_ms));
	return { day, cal, open, seed, saved };
};
steps.push(
	{
		name: "M1 fresh event and versioned edit",
		async run(w) {
			const { page, rows, user } = w;
			const { day, cal, open } = await openDay(w, 41);
			const at = cal.at(day, "10:00");
			const [event] =
				await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},'Dentist',${at},${at + 3600000},1,1) returning id`;
			await open();
			await drag(page, "Edit Dentist", 96);
			await seen(move(page, "Dentist").locator("..")).toContainText(/11:00/);
			await button(page, "Edit Dentist").click();
			const shown = await input(page, "startTime").inputValue();
			await input(page, "title").fill("Visit");
			await input(page, "title").press("Enter");
			await editor(page).waitFor({ state: "hidden" });
			const [first] =
				await rows`select title,starts_at_ms from calendar_events where id=${event.id}`;
			assert.deepEqual(
				[shown, first.title, Number(first.starts_at_ms)],
				["11:00", "Visit", at + 3600000],
			);
			assert.deepEqual(await pageDrafts(page), []);
			await move(page, "Visit").click();
			await button(page, "Edit event").click();
			await rows`update calendar_events set starts_at_ms=starts_at_ms+900000,updated_at=updated_at+1 where id=${event.id}`;
			await input(page, "title").fill("Stale");
			await input(page, "title").press("Enter");
			await page
				.getByText("This changed in another tab", { exact: true })
				.waitFor();
			await seen(input(page, "title")).toHaveValue("Stale");
			const [last] =
				await rows`select title,starts_at_ms from calendar_events where id=${event.id}`;
			assert.deepEqual(
				[last.title, Number(last.starts_at_ms)],
				["Visit", at + 4500000],
			);
			await seen(editor(page)).toContainText("Close and reopen");
			if (w.width === 390)
				await seen(button(page, "Save")).toBeInViewport({ ratio: 1 });
			await seen(page.locator(".cal")).toHaveAttribute("aria-busy", "false");
			await page.keyboard.press("Escape");
			await button(page, "Edit Visit").click();
			await button(page, "Keep my draft").click();
			await seen(input(page, "title")).toHaveValue("Stale");
			const path = "**/calendar_events*";
			const drop = await hold(page, path, async (route) => {
				if (route.request().method() !== "PATCH") return route.fallback();
				const response = await fetchPlain(route);
				assert(response.ok());
				await route.fulfill({ response, body: "null" });
			});
			try {
				await input(page, "title").press("Enter");
				await seen(editor(page)).toContainText("confirm the save");
			} finally {
				await drop();
			}
			const [written] =
				await rows`select title,updated_at from calendar_events where id=${event.id}`;
			assert.equal(written.title, "Stale");
			await input(page, "title").press("Enter");
			await editor(page).waitFor({ state: "hidden" });
			const [retried] =
				await rows`select title,updated_at from calendar_events where id=${event.id}`;
			assert.deepEqual(retried, written);
			assert.deepEqual(await pageDrafts(page), []);
		},
	},
	{
		name: "M2 plan zone never changes a proposed instant",
		async run(w) {
			const { page, rows, user, width } = w;
			const [old] =
				await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
			await rows`update user_preferences set time_zone='America/New_York' where user_id=${user.id} and deleted_at is null`;
			try {
				const { day, open, saved, cal } = await openDay(w, 44);
				await rows`insert into day_plans(user_id,local_date,timezone,status,created_at,updated_at) values(${user.id},${day},'Asia/Tokyo','draft',1,1)`;
				await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at) values(${user.id},'Travel notes','todo','medium',1,1)`;
				await open();
				if (width === 390) await button(page, "Not planned yet").click();
				await page.getByRole("button", { name: /Travel notes/ }).click();
				await input(page, "time").fill("14:00");
				await button(page, "Yes, schedule it").click();
				await page
					.locator(
						'dialog :text("Asia/Tokyo"), [role=dialog] :text("Asia/Tokyo"), .cal output',
					)
					.first()
					.waitFor();
				assert.deepEqual(await saved("Travel notes"), []);
				await seen(editor(page)).toContainText("Asia/Tokyo");
				await input(page, "time").fill("08:00");
				await seen(editor(page).locator("form p").first()).toContainText(
					"8:00",
				);
				await button(page, "Yes, schedule it").click();
				await move(page, "Travel notes").waitFor();
				assert.deepEqual(await saved("Travel notes"), [cal.at(day, "08:00")]);
				await newBlock(page);
				await input(page, "title").fill("Zone conflict");
				await input(page, "time").fill("14:00");
				await input(page, "title").press("Enter");
				await seen(editor(page)).toContainText("Asia/Tokyo");
				assert.deepEqual(await saved("Zone conflict"), []);
				await button(page, "Close").click();
				const before = shift(day, -1);
				const from = cal.at(before, "10:00");
				await rows`insert into time_blocks(user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
     values(${user.id},'Move across zones',${before},600,30,${from},${from + 1800000},'focus','planned','user',1,1)`;
				await open(before);
				await move(page, "Move across zones").click();
				await input(page, "date").fill(day);
				await input(page, "length").press("Enter");
				await seen(editor(page)).toContainText("Asia/Tokyo");
				assert.deepEqual(await saved("Move across zones"), [from]);
				await button(page, "Close").click();
			} finally {
				await rows`update user_preferences set time_zone=${old.time_zone} where user_id=${user.id} and deleted_at is null`;
			}
		},
	},
	{
		name: "M3 both halves of a midnight crossing",
		async run(w) {
			const { page } = w;
			const { day, open, seed, saved } = await openDay(w, 46);
			const at = await seed("Night train", "23:00", 180);
			for (const [i, date] of [day, shift(day, 1)].entries()) {
				await open(date);
				await drag(page, "Open Night train in Plan", 24);
				await seen(page.locator(".cal output")).toHaveText("Saved");
				assert.deepEqual(await saved("Night train"), [at + (i + 1) * 900000]);
			}
		},
	},
	{
		name: "M4 thumb scrolling leaves every view unchanged",
		async run(w) {
			const { page, width } = w;
			const { open, seed, saved } = await openDay(w, 49);
			const at = await seed("Scroll here", "15:00");
			await open();
			const cdp = await page.context().newCDPSession(page);
			try {
				for (const mode of width === 390
					? ["Day", "3 days", "List", "Month"]
					: ["Day", "3 days", "Week", "List", "Month"]) {
					await button(page, mode).click();
					const title = button(page, "Open Scroll here in Plan");
					if (mode === "3 days")
						await seen(
							title.locator("..").locator(".cal-grip,.cal-pull"),
						).toHaveCount(1);
					await title.evaluate((e) => e.scrollIntoView({ block: "center" }));
					const box = await title.boundingBox();
					assert(box);
					const x = box.x + box.width / 2,
						y = box.y + box.height / 2;
					for (let i = 0; i < 7; i++)
						await cdp.send("Input.dispatchTouchEvent", {
							type: i ? "touchMove" : "touchStart",
							touchPoints: [{ x, y: y - i * 20 }],
						});
					await cdp.send("Input.dispatchTouchEvent", {
						type: "touchEnd",
						touchPoints: [],
					});
					await page.waitForTimeout(500);
					assert.deepEqual(await saved("Scroll here"), [at], mode);
				}
			} finally {
				await cdp.detach();
			}
		},
	},
	{
		name: "M5 failed refresh keeps a working retry and draft",
		async run(w) {
			const { page } = w;
			const { open, seed, saved } = await openDay(w, 52);
			const at = await seed("Refresh me");
			await open();
			const drop = await hold(page, "**/api/flow/today", async (r) =>
				r.request().postDataJSON().op === "range"
					? r.fulfill({ status: 200, body: "null" })
					: r.fallback(),
			);
			try {
				await drag(page, "Open Refresh me in Plan", 24);
				await button(page, "Try again").waitFor();
				assert.deepEqual(await saved("Refresh me"), [at + 900000]);
				await newBlock(page);
				await input(page, "title").fill("Keep this");
				await seen(
					editor(page).getByRole("button", { name: "Try again" }),
				).toBeVisible({ timeout: 2000 });
			} finally {
				await drop();
			}
			await button(page, "Try again").click();
			await seen(button(page, "Try again")).toHaveCount(0);
			await seen(input(page, "title")).toHaveValue("Keep this");
			await seen(button(page, "Save")).toBeEnabled();
			assert((await pageDrafts(page)).some((k) => k.startsWith("calendar:")));
			await button(page, "Close").click();
			assert.deepEqual(await pageDrafts(page), [], "refresh draft");
		},
	},
	{
		name: "M6 lost answer and repeated save create one row",
		async run(w) {
			const { page } = w;
			const { open, saved, day, cal } = await openDay(w, 54);
			await open();
			await newBlock(page);
			await input(page, "title").fill("Lost answer");
			const drop = await hold(
				page,
				"**/rpc/flow_write_time_block*",
				async (r) => {
					const response = await fetchPlain(r);
					assert(response.ok());
					await r.fulfill({ response, body: "null" });
				},
				{ times: 1 },
			);
			try {
				await input(page, "title").press("Enter");
				await editor(page).locator("[role=alert]").waitFor();
				const message = await editor(page).innerText();
				await input(page, "title").fill("Changed after retry");
				await input(page, "title").press("Enter");
				await seen(editor(page)).toContainText("already saved");
				assert.deepEqual(await saved("Changed after retry"), []);
				await input(page, "title").fill("Lost answer");
				assert.deepEqual(await saved("Lost answer"), [cal.at(day, "09:00")]);
				await input(page, "title").press("Enter");
				await editor(page).waitFor({ state: "hidden" });
				assert.deepEqual(await saved("Lost answer"), [cal.at(day, "09:00")]);
				assert.match(message, /confirm/i);
				assert.doesNotMatch(message, /unchanged/i);
			} finally {
				await drop();
			}
		},
	},
);
steps.push(
	{
		name: "Two consecutive drags and Undo",
		async run(w) {
			const { page } = w;
			const { open, seed, saved } = await openDay(w, 56);
			const at = await seed("Quick moves");
			await open();
			const title = "Open Quick moves in Plan";
			let release!: () => void;
			const held = new Promise<void>((resolve) => {
				release = resolve;
			});
			const drop = await hold(
				page,
				"**/api/flow/today",
				async (route) => {
					await held;
					await route.continue();
				},
				{ times: 1 },
			);
			try {
				try {
					await drag(page, title, 24);
					await drag(page, title, 24);
					await seen(page.locator(".cal output")).toHaveText("Saving…");
				} finally {
					release();
				}
				await seen(move(page, "Quick moves").locator("..")).toContainText(
					"10:30",
				);
				assert.deepEqual(await saved("Quick moves"), [at + 1800000]);
				await button(page, "Undo").click();
				await seen(move(page, "Quick moves").locator("..")).toContainText(
					"10:15",
				);
				assert.deepEqual(await saved("Quick moves"), [at + 900000]);
			} finally {
				await drop();
			}
		},
	},
	{
		name: "Crowded hours, month borders and a single empty list",
		async run(w) {
			const { page } = w;
			const { open, seed } = await openDay(w, 59);
			for (let i = 0; i < 10; i++) await seed("Group " + i);
			await open();
			await seen(page.locator(".cal-piece")).toHaveCount(2);
			await button(page, "+8 more").click();
			await seen(page.locator(".cal-list .cal-item")).toHaveCount(10);
			await page.reload();
			await seen(button(page, "Day")).toHaveAttribute("aria-pressed", "true");
			await open();
			await button(page, "Month").click();
			await seen(page.locator(".cal-date")).toHaveCount(42);
			assert.equal(
				await page
					.locator(".cal-date")
					.evaluateAll((els) => new Set(els.map((e) => e.clientHeight)).size),
				1,
			);
			await button(page, "List").click();
			await button(page, "Next").click();
			await seen(page.getByText("No plans yet.", { exact: true })).toHaveCount(
				1,
			);
			await seen(button(page, "Add block")).toHaveCount(1);
			const long = await openDay(w, 73);
			await long.seed("First", "08:00", 480);
			await long.seed("Second", "08:00", 480);
			await long.seed("Noon", "12:00");
			await long.seed("Later", "15:00");
			await long.open();
			const marks = page.locator(".cal-more");
			await seen(marks).toHaveCount(2);
			assert.deepEqual(
				await marks.evaluateAll((els) =>
					els.map((el) => (el as HTMLElement).offsetTop),
				),
				[12 * 96, 15 * 96],
			);
			const badge = await marks.first().boundingBox();
			assert(badge);
			assert(
				await page
					.locator(".cal-piece")
					.evaluateAll(
						(els, x) =>
							els.every((el) => el.getBoundingClientRect().right <= x + 0.1),
						badge.x,
					),
			);
		},
	},
);

for (const [i, kind] of [
	"block",
	"event",
	"length",
	"undo",
	"failed",
	"stale",
].entries()) {
	steps.push({
		name: "pending move preserves " + kind + " form",
		async run(w) {
			const { page, rows, user } = w;
			const { seed, open, saved, cal, day } = await openDay(w, 75 + i);
			const title = "Moving " + kind,
				text = "Buy paint " + kind;
			const at = await seed(title);
			if (kind === "length") await seed(text, "12:00");
			await open();
			const dragIt = () => drag(page, "Open " + title + " in Plan", 24);
			if (kind === "undo") {
				await dragIt();
				await button(page, "Undo").waitFor();
				await seen(page.locator(".cal")).toHaveAttribute("aria-busy", "false");
			}
			let release!: () => void;
			const held = new Promise<void>((resolve) => {
				release = resolve;
			});
			await seen(page.locator(".cal")).toHaveAttribute("aria-busy", "false");
			const answer = page.waitForResponse(
				(r) =>
					r.url().endsWith("/api/flow/today") &&
					r.request().postDataJSON().op === "move",
			);
			const drop = await hold(
				page,
				"**/api/flow/today",
				async (route) => {
					if (route.request().postDataJSON().op !== "move")
						return route.fallback();
					await Promise.all([held, page.waitForTimeout(4000)]);
					if (kind === "failed")
						return route.fulfill({ status: 503, body: "null" });
					await route.continue();
				},
				{ times: 1 },
			);
			const field = input(page, kind === "length" ? "length" : "title");
			try {
				if (kind === "undo") await button(page, "Undo").click();
				else await dragIt();
				if (kind === "stale")
					await rows`update time_blocks set updated_at=updated_at+1 where user_id=${user.id} and title=${title}`;
				if (kind === "event") {
					await button(page, "New").click();
					await button(page, "Add event").click();
				} else if (kind === "length") await move(page, text).click();
				else await newBlock(page);
				await field.fill(kind === "length" ? "75" : text, { timeout: 3500 });
				if (kind !== "length") await field.press("ArrowLeft");
			} finally {
				release();
				try {
					await answer;
				} finally {
					await drop();
				}
			}
			await seen(page.locator(".cal")).toHaveAttribute("aria-busy", "false");
			assert.deepEqual(await saved(title), [at + (i < 3 ? 900000 : 0)]);
			assert.equal(await field.count(), 1);
			await seen(field).toBeFocused();
			await seen(field).toHaveValue(kind === "length" ? "75" : text);
			if (kind !== "length")
				assert.equal(
					await field.evaluate((e) => (e as HTMLInputElement).selectionStart),
					text.length - 1,
				);
			await seen(editor(page).locator("[role=alert]")).toHaveCount(0);
			await field.press("Enter");
			await editor(page).waitFor({ state: "hidden" });
			if (kind === "event") {
				const events =
					await rows`select starts_at_ms from calendar_events where user_id=${user.id} and title=${text}`;
				assert.deepEqual(
					events.map((e) => Number(e.starts_at_ms)),
					[cal.at(day, "09:00")],
				);
			} else if (kind === "length") {
				const blocks =
					await rows`select duration_minutes from time_blocks where user_id=${user.id} and title=${text}`;
				assert.deepEqual(
					blocks.map((b) => b.duration_minutes),
					[75],
				);
			} else assert.deepEqual(await saved(text), [cal.at(day, "09:00")]);
			if (kind !== "length") await seen(button(page, "New")).toBeFocused();
			assert.deepEqual(await pageDrafts(page), []);
		},
	});
}

steps.push({
	name: "New keeps text across navigation and close marks stay apart",
	async run(w) {
		const { page, rows, user } = w;
		const { open, seed, cal, day } = await openDay(w, 81);
		for (let i = 0; i < 3; i++) await seed("Nearby " + i, "15:00");
		const at = cal.at(day, "15:05");
		const id = await crowdedId(w, "event", at, at + 900000);
		await rows`insert into calendar_events(id,user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${id},${user.id},'Five after',${at},${at + 900000},1,1)`;
		await open();
		const marks = page.locator(".cal-more");
		await seen(marks).toHaveCount(2);
		await seen(marks.last()).toContainText(said("15:05"), { useInnerText: true });
		assert(
			await marks.evaluateAll(
				(els) =>
					els[0].getBoundingClientRect().bottom <=
					els[1].getBoundingClientRect().top,
			),
		);
		await newBlock(page);
		await input(page, "title").fill("Take the train");
		await editor(page).getByRole("button", { name: "Plan my day" }).click();
		await page.waitForURL("**/plan");
		await page.locator('.tf[data-screen="plan"] input[name="aim"]').waitFor();
		await page.goBack();
		await page.waitForURL("**/calendar");
		await editor(page).waitFor({ state: "hidden" });
		await pickDay(page, day);
		await newBlock(page);
		await seen(input(page, "title")).toHaveValue("Take the train");
		await editor(page).getByRole("button", { name: "Plan my day" }).click();
		await page.waitForURL("**/plan");
		await page.goBack();
		await page.waitForURL("**/calendar");
		await page.locator('.tf[data-screen="calendar"] .cal-heading').waitFor();
		if (!(await input(page, "title").isVisible())) {
			await pickDay(page, day);
			await newBlock(page);
		}
		await seen(input(page, "title")).toHaveValue("Take the train");
		await page.keyboard.press("Escape");
		await seen(button(page, "New")).toBeFocused();
	},
});

async function pageDrafts(page: Page) {
	return page.evaluate(() => {
		const raw = sessionStorage.getItem("tempo:flow:tab:v1");
		if (!raw) return [];
		const entries: [string, unknown][] = JSON.parse(JSON.parse(raw).data).pages;
		return entries
			.map(([key]) => key)
			.filter((key) => !key.startsWith("tempo:coach:"));
	});
}

steps.push(
	{
		name: "cancelled calendar forms release their drafts",
		async run(w) {
			const { page, rows, user } = w;
			const { open, day, cal } = await openDay(w, 82);
			const at = cal.at(day, "11:00");
			const [event] =
				await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},'Removed elsewhere',${at},${at + 900000},1,1) returning id`;
			await open();
			await newBlock(page);
			await input(page, "title").fill("Revert");
			await input(page, "title").fill("");
			assert.deepEqual(await pageDrafts(page), []);
			await page.keyboard.press("Escape");
			for (const path of ["Close", "Escape", "removed"]) {
				if (path === "removed")
					await button(page, "Edit Removed elsewhere").click();
				else {
					await button(page, "New").click();
					await button(page, "Add event").click();
				}
				await input(page, "title").fill("Unsaved event");
				assert(
					(await pageDrafts(page)).some((k) => k.startsWith("form:event:")),
				);
				if (path === "removed") {
					await rows`update calendar_events set deleted_at=updated_at+1 where id=${event.id}`;
					await input(page, "title").press("Enter");
					await seen(editor(page)).toContainText("This changed in another tab");
					await seen(input(page, "title")).toHaveValue("Unsaved event");
				}
				const discard = async (dialog: import("@playwright/test").Dialog) => {
					assert.match(dialog.message(), /Discard your changes/);
					await dialog.accept();
				};
				page.once("dialog", discard);
				if (path === "Escape") await page.keyboard.press("Escape");
				else await button(page, "Close").click();
				await editor(page).waitFor({ state: "hidden" });
				page.off("dialog", discard);
				assert.deepEqual(await pageDrafts(page), [], path);
			}
		},
	},
	{
		name: "Today sign out has no unsaved changes question",
		async run({ page, flow }) {
			await flow("today");
			await noQuestion(page);
		},
	},
);

async function noQuestion(page: Page) {
	const remaining = await pageDrafts(page);
	// A same-origin popup inherits a copy of the tab's drafts. Stop before revocation.
	const popup = page.waitForEvent("popup");
	await page.evaluate(() => {
		window.open(location.href, "_blank");
	});
	const probe = await popup;
	try {
		const exit = await signOutButton(probe);
		await seen(exit).toBeVisible();
		assert.deepEqual(await pageDrafts(probe), remaining);
		let question: string | undefined;
		probe.once("dialog", async (d) => {
			question = d.message();
			await d.dismiss();
		});
		await probe.route("**/api/auth/insforge/sign-out", async (route) => {
			question = "";
			await route.fulfill({ status: 204 });
		});
		await exit.click();
		await expect.poll(() => question).toBeDefined();

		assert.equal(question, "");
		assert.deepEqual(remaining, []);
		// The intercepted 204 leaves the session intact. Closing while the
		// popup navigates to the signed-in welcome screen can stall Chromium.
		await Promise.all([
			probe.waitForURL("**/sign-in"),
			probe.getByRole("heading", { name: "Welcome back", exact: true }).waitFor(),
		]);
	} finally {
		await closeTab(probe);
	}
}

for (const [i, kind] of [
	"event",
	"block",
	"edit",
	"length",
	"escape",
	"switch",
	"elsewhere",
].entries()) {
	steps.push({
		name: "leave during " + kind + " save",
		async run(w) {
			const page = await w.page.context().newPage();
			try {
				const { rows, user } = w;
				const { day, cal, seed, saved } = await openDay(w, 20 + i);
				const title = "Leave " + kind;
				const at = cal.at(day, "10:00");
				const event = ["event", "escape", "edit", "switch"].includes(kind);
				if (kind === "edit" || kind === "switch")
					await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},${title},${at},${at + 3600000},1,1)`;
				if (kind === "length" || kind === "elsewhere") await seed(title);
				await page.goto(new URL("/today", w.page.url()).href);
				await (await signOutButton(page)).waitFor();
				if (await page.locator('.topbar .avatar[aria-expanded="true"]').isVisible()) await page.keyboard.press("Escape");
				const calendarPage = async () => {
					await page.evaluate(() => history.pushState(null, "", "/calendar"));
					await button(page, "Day").click();
					await pickDay(page, day);
					await page.locator('.cal-column[data-drop="' + day + '"]').waitFor();
				};
				await calendarPage();
				if (kind === "length" || kind === "switch" || kind === "elsewhere") {
					await move(page, title).click();
					await input(page, "length").fill("75");
					if (kind === "switch") {
						await button(page, "Edit event").click();
						await input(page, "startTime").fill("13:00");
						await input(page, "endTime").fill("14:00");
					} else if (kind === "elsewhere") {
						await button(page, "Open in Plan").click();
						await page.waitForURL("**/plan");
						await page
							.locator('.tf[data-screen="plan"] input[name="aim"]')
							.waitFor();
						await rows`update time_blocks set starts_at_ms=starts_at_ms+14400000,ends_at_ms=ends_at_ms+14400000,start_minute=840,updated_at=updated_at+1 where user_id=${user.id} and title=${title}`;
						await calendarPage();
					}
				} else {
					if (kind === "edit") await button(page, "Edit " + title).click();
					else if (event) {
						await button(page, "New").click();
						await button(page, "Add event").click();
					} else await newBlock(page);
					await input(page, "title").fill(
						title + (kind === "edit" ? " revised" : ""),
					);
				}
				if (kind !== "elsewhere") {
					const path = event
						? "**/calendar_events*"
						: kind === "length"
							? "**/api/flow/today"
							: "**/rpc/flow_write_time_block*";
					let sending = false,
						returned = false;
					const drop = await hold(page, path, async (route) => {
						const req = route.request();
						if (
							!["POST", "PATCH"].includes(req.method()) ||
							(kind === "length" && req.postDataJSON().op !== "move")
						)
							return route.fallback();
						const response = await fetchPlain(route);
						assert(response.ok());
						sending = true;
						await page.waitForTimeout(4000);
						await route.fulfill({ response });
						returned = true;
					});
					try {
						await button(page, "Save").click();
						await seen.poll(() => sending).toBe(true);
						if (kind === "escape") {
							await page.keyboard.press("Escape");
							await editor(page).waitFor({ state: "hidden" });
						} else if (kind !== "switch") {
							await page.goBack();
							await page.waitForURL("**/today");
							await page
								.locator(
									'.tf[data-screen="today"] .content > fieldset[aria-busy=false]',
								)
								.waitFor();
						}
						await seen.poll(() => returned).toBe(true);
					} finally {
						await drop();
					}
					await editor(page).waitFor({ state: "hidden" });
				}
				const expected =
					kind === "switch"
						? 13
						: kind === "elsewhere"
							? 14
							: kind === "edit" || kind === "length"
								? 10
								: 9;
				const start = cal.at(day, String(expected).padStart(2, "0") + ":00");
				const check = async () => {
					if (event) {
						const entries =
							await rows`select starts_at_ms from calendar_events where user_id=${user.id} and title=${title + (kind === "edit" ? " revised" : "")}`;
						assert.deepEqual(
							entries.map((row) => Number(row.starts_at_ms)),
							[start],
						);
					} else assert.deepEqual(await saved(title), [start]);
				};
				await check();
				if (kind === "switch" || kind === "elsewhere") {
					await move(page, title).click();
					const time = await input(page, "time").inputValue(),
						length = await input(page, "length").inputValue();
					await button(page, "Save").click();
					await editor(page).waitFor({ state: "hidden" });
					await check();
					assert.deepEqual([time, length], [cal.time(start), "60"]);
				}
				if (kind === "length" || kind === "elsewhere") {
					const [row] =
						await rows`select duration_minutes from time_blocks where user_id=${user.id} and title=${title}`;
					assert.equal(row.duration_minutes, kind === "length" ? 75 : 60);
				}
				// The backend verifies the account after the HTTP write returns.
				// Check confirmation in the original tab before copying it for Sign out.
				await seen.poll(() => pageDrafts(page)).toEqual([]);
				await noQuestion(page);
			} finally {
				await closeTab(page);
			}
		},
	});
}

steps.push(
	{
		name: "new event keeps its id across a failed save and reload",
		async run(w) {
			const { page, rows, user } = w;
			const { open, day, cal } = await openDay(w, 29);
			await open();
			const start = async () => {
				await button(page, "New").click();
				await button(page, "Add event").click();
			};
			await start();
			await input(page, "title").fill("Retry one event");
			const path = "**/calendar_events*";
			let checking = true;
			const ids: string[] = [];
			const drop = await hold(page, path, async (route) => {
				const req = route.request();
				// A refused create keeps its ID only when verification also fails.
				// The SDK retries 503 reads. Hold the failure through all attempts.
				if (req.method() === "GET" && ids.length === 1 && checking) {
					return route.fulfill({ status: 503, body: "null" });
				}
				if (req.method() !== "POST") return route.fallback();
				const payload = req.postDataJSON();
				ids.push((Array.isArray(payload) ? payload[0] : payload).id);
				if (ids.length === 1)
					return route.fulfill({ status: 400, body: "null" });
				return route.fallback();
			});
			try {
				await button(page, "Save").click();
				await editor(page).locator("[role=alert]").waitFor();
				await seen(editor(page)).toContainText("Couldn’t check");
				checking = false;
				await page.reload();
				await pickDay(page, day);
				await page.locator('.cal-column[data-drop="' + day + '"]').waitFor();
				assert.deepEqual(await pageDrafts(page), ["form:event:" + day]);
				await start();
				await seen(input(page, "title")).toHaveValue("Retry one event");
				await button(page, "Save").click();
				await editor(page).waitFor({ state: "hidden" });
				const entries =
					await rows`select id,starts_at_ms from calendar_events where user_id=${user.id} and title='Retry one event'`;
				assert.equal(entries.length, 1);
				assert.equal(Number(entries[0].starts_at_ms), cal.at(day, "09:00"));
				assert.deepEqual(ids, [entries[0].id, entries[0].id]);
				await noQuestion(page);
			} finally {
				await drop();
			}
		},
	},
	{
		name: "lost length and placement acknowledgements",
		async run(w) {
			const { page, rows, user, width } = w;
			const { seed, open, day } = await openDay(w, 30);
			const at = await seed("Length retry");
			const [task] =
				await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at) values(${user.id},'Place retry','todo','medium',1,1) returning id`;
			await open();
			for (const op of ["move", "block_from_task"]) {
				if (op === "move") {
					await move(page, "Length retry").click();
					await input(page, "length").fill("75");
				} else {
					if (width === 390) await button(page, "Not planned yet").click();
					await page.getByRole("button", { name: /Place retry/ }).click();
				}
				const path = "**/api/flow/today";
				const drop = await hold(page, path, async (route) => {
					if (route.request().postDataJSON().op !== op) return route.fallback();
					const response = await fetchPlain(route);
					assert(response.ok());
					await route.fulfill({ response, body: "null" });
				});
				try {
					await input(page, "length").press("Enter");
					await seen(editor(page)).toContainText("confirm the save");
				} finally {
					await drop();
				}
				await input(page, "length").press("Enter");
				await seen(page.locator(".cal-feedback output")).toHaveText("Saved");
				await editor(page).waitFor({ state: "hidden" });
				const blocks =
					await rows`select starts_at_ms,duration_minutes from time_blocks where user_id=${user.id} and (title='Length retry' or task_id=${task.id}) order by starts_at_ms`;
				assert.equal(blocks.length, op === "move" ? 1 : 2);
				assert(
					blocks.some(
						(b) => Number(b.starts_at_ms) === at && b.duration_minutes === 75,
					),
				);
			}
			await noQuestion(page);
		},
	},
);

steps.push({
	name: "matching words and removed events clear on a full read",
	async run(w) {
		const { page, rows, user } = w;
		const { open, cal, day } = await openDay(w, 31);
		const at = cal.at(day, "10:00");
		const [event] =
			await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},'Original words',${at},${at + 3600000},1,1) returning id`;
		await open();
		await button(page, "Edit Original words").click();
		await input(page, "title").fill("Same words");
		await page.keyboard.press("Escape");
		await rows`update calendar_events set title='Same words',updated_at=2 where id=${event.id}`;
		await page.reload();
		await seen(page.locator(".cal-feedback output")).toHaveText("Saved");
		await pickDay(page, day);
		await button(page, "Edit Same words").click();
		await seen(input(page, "title")).toHaveValue("Same words");
		assert.deepEqual(await pageDrafts(page), []);
		await input(page, "title").fill("Words left behind");
		await page.keyboard.press("Escape");
		await rows`update calendar_events set deleted_at=3 where id=${event.id}`;
		// Force the tab fallback for this removed edit only. The next one uses
		// normal device storage, so Save and Discard have independent drafts.
		await page.evaluate(() => sessionStorage.setItem("refuse-event-copy", "once"));
		await page.addInitScript(() => {
			if (!sessionStorage.getItem("refuse-event-copy")) return;
			sessionStorage.removeItem("refuse-event-copy");
			const store = Storage.prototype.setItem;
			Storage.prototype.setItem = function (key, value) {
				if (this === localStorage && key.startsWith("tempo:removed-event:")) {
					Storage.prototype.setItem = store;
					throw new DOMException("Full", "QuotaExceededError");
				}
				store.call(this, key, value);
			};
		});
		await page.reload();
		await seen(page.locator(".cal-feedback output")).toContainText(
			"An event was removed",
		);
		// A full read must release the old editor without discarding the
		// person's unsent title. Recover it before expecting a clean sign-out.
		assert.deepEqual(await pageDrafts(page), ["removed:event:" + event.id]);
		await pickDay(page, day);
		await startDraft(page, false);
		await seen(input(page, "title")).toHaveValue("Words left behind");
		await seen(input(page, "startTime")).toHaveValue("10:00");
		await button(page, "Save").click();
		await editor(page).waitFor({ state: "hidden" });
		await seen(page.locator(".cal-feedback output")).toHaveText("Saved");
		const recovered = await rows`select id from calendar_events where user_id=${user.id}
			and title='Words left behind' and starts_at_ms=${at} and deleted_at is null`;
		assert.equal(recovered.length, 1);
		assert.notEqual(recovered[0].id, event.id);
		// Saving must not offer the same words twice. Remove a separate edit
		// and prove its device copy survives reload without a sign-out warning.
		await button(page, "New").click();
		await button(page, "Add event").click();
		await seen(input(page, "title")).toHaveValue("");
		await button(page, "Close").click();
		await editor(page).waitFor({ state: "hidden" });
		// The popup broadcasts sign-out to the original tab. Reopen before editing.
		await noQuestion(page);
		await rows`update calendar_events set title='Another event',updated_at=updated_at+1 where id=${recovered[0].id}`;
		await open();
		await button(page, "Edit Another event").click();
		await input(page, "title").fill("Words left behind");
		await page.keyboard.press("Escape");
		await rows`update calendar_events set deleted_at=updated_at+1 where id=${recovered[0].id}`;
		await page.reload();
		await seen(page.locator(".cal-feedback output")).toContainText("An event was removed");
		await noQuestion(page);
		await page.reload();
		await button(page, "Day").waitFor();
		await seen(page.getByText(/An event was removed/)).toHaveCount(0);
		await pickDay(page, day);
		await button(page, "New").click();
		await button(page, "Add event").click();
		await seen(input(page, "title")).toHaveValue("Words left behind");
		page.once("dialog", dialog => dialog.accept());
		await button(page, "Close").click();
		await editor(page).waitFor({ state: "hidden" });
		assert.deepEqual(await pageDrafts(page), []);
	},
});

steps.push({
	name: "a late confirmation leaves newer words in the event editor",
	async run(w) {
		const { page, rows, user } = w;
		const { open, cal, day } = await openDay(w, 32);
		const at = cal.at(day, "10:00");
		const [event] =
			await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},'First title',${at},${at + 3600000},1,1) returning id`;
		await open();
		await button(page, "Edit First title").click();
		await input(page, "title").fill("Submitted words");
		const path = "**/calendar_events*";
		let sent = false;
		const drop = await hold(page, path, async (route) => {
			if (route.request().method() !== "PATCH") return route.fallback();
			const response = await fetchPlain(route);
			assert(response.ok());
			sent = true;
			await page.waitForTimeout(4000);
			await route.fulfill({ response });
		});
		try {
			await button(page, "Save").click();
			await seen.poll(() => sent).toBe(true);
			await input(page, "title").fill("Newer words");
			await seen(editor(page)).toContainText("Your newer words are still here");
			await seen(input(page, "title")).toHaveValue("Newer words");
			assert.deepEqual(await pageDrafts(page), ["form:event:" + event.id]);
			const [saved] =
				await rows`select title from calendar_events where id=${event.id}`;
			assert.equal(saved.title, "Submitted words");
			page.once("dialog", (dialog) => dialog.accept());
			await page.keyboard.press("Escape");
			await editor(page).waitFor({ state: "hidden" });
			await noQuestion(page);
		} finally {
			await drop();
		}
	},
});

for (const [i, kind] of [
	"event",
	"block",
	"edit",
	"event time",
	"block length",
].entries()) {
	steps.push({
		name: "second Save updates the same " + kind,
		async run(w) {
			const { page, rows, user } = w;
			const { open, cal, day } = await openDay(w, 33 + i);
			const block = kind.startsWith("block"),
				edit = kind === "edit",
				timeOnly = kind.includes(" ");
			const first = "Sent " + kind,
				next = timeOnly ? first : "Revised " + kind;
			const at = cal.at(day, "09:00");
			if (edit)
				await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},'Edit twice',${at},${at + 3600000},1,1)`;
			await open();
			if (edit) await button(page, "Edit Edit twice").click();
			else if (block) await newBlock(page);
			else {
				await button(page, "New").click();
				await button(page, "Add event").click();
			}
			await input(page, "title").fill(first);
			const path = block
				? "**/rpc/flow_write_time_block*"
				: "**/calendar_events*";
			let sent = false;
			const drop = await hold(page, path, async (route) => {
				if (route.request().method() !== (edit ? "PATCH" : "POST"))
					return route.fallback();
				const response = await fetchPlain(route);
				assert(response.ok());
				sent = true;
				await page.waitForTimeout(4000);
				await route.fulfill({ response });
			});
			const read = async () =>
				block
					? rows`select id,title,starts_at_ms,ends_at_ms from time_blocks where user_id=${user.id} and (title=${first} or title=${next})`
					: rows`select id,title,starts_at_ms,ends_at_ms from calendar_events where user_id=${user.id} and (title=${first} or title=${next})`;
			try {
				await button(page, "Save").click();
				await seen.poll(() => sent).toBe(true);
				if (timeOnly)
					await input(page, block ? "length" : "startTime").fill(
						block ? "75" : "13:00",
					);
				else await input(page, "title").fill(next);
				await seen(editor(page)).toContainText(
					timeOnly ? "newer time" : "Your newer words are still here",
				);
			} finally {
				await drop();
			}
			const before = await read();
			assert.equal(before.length, 1);
			assert.equal(before[0].title, first);
			assert.equal(Number(before[0].starts_at_ms), at);
			await button(page, "Save").click();
			await editor(page).waitFor({ state: "hidden" });
			await seen(page.locator(".cal-feedback output")).toHaveText("Saved");
			const after = await read();
			assert.equal(after.length, 1);
			assert.equal(after[0].id, before[0].id);
			assert.equal(after[0].title, next);
			assert.equal(
				Number(after[0].starts_at_ms),
				kind === "event time" ? cal.at(day, "13:00") : at,
			);
			if (kind === "block length")
				assert.equal(Number(after[0].ends_at_ms), at + 75 * 60000);
			assert.deepEqual(await pageDrafts(page), []);
		},
	});
}

steps.push({
	name: "a copied draft and simultaneous submits save one event",
	async run(w) {
		const { page, rows, user } = w;
		const { open, day, cal } = await openDay(w, 38);
		const start = async (p: Page) => {
			await button(p, "New").click();
			await button(p, "Add event").click();
		};
		await open();
		await start(page);
		await input(page, "title").fill("Paired event");
		const popup = page.waitForEvent("popup");
		await page.evaluate(() => {
			window.open(location.href, "_blank");
		});
		const second = await popup;
		try {
			await pickDay(second, day);
			await start(second);
			await seen(input(second, "title")).toHaveValue("Paired event");
			await Promise.all(
				[page, second].map((tab) =>
					editor(tab)
						.locator("form")
						.evaluate((form) => {
							(form as HTMLFormElement).requestSubmit();
							(form as HTMLFormElement).requestSubmit();
						}),
				),
			);
			for (const tab of [page, second]) {
				await editor(tab).waitFor({ state: "hidden" });
				await seen(tab.locator(".cal")).toHaveAttribute("aria-busy", "false");
				await seen(tab.locator(".cal-feedback output")).toHaveText("Saved");
				await seen(tab.getByText(/Earlier change:/)).toHaveCount(0);
				assert.deepEqual(await pageDrafts(tab), []);
			}
			const saved =
				await rows`select starts_at_ms from calendar_events where user_id=${user.id} and title='Paired event'`;
			assert.deepEqual(
				saved.map((r) => Number(r.starts_at_ms)),
				[cal.at(day, "09:00")],
			);
		} finally {
			await closeTab(second);
		}
	},
});

// Isolate dirty forms so a failed assertion cannot affect another scenario.
type CalendarWalk = import("../tempo-walk").AreaWalk;
async function withDraft(
	w: CalendarWalk,
	offset: number,
	test: (
		p: Page,
		day: string,
		cal: ReturnType<typeof calendar>,
	) => Promise<void>,
) {
	const page = await w.page.context().newPage();
	try {
		const { day, cal } = await openDay(w, offset);
		await page.goto(new URL("/calendar", w.page.url()).href);
		await button(page, "Day").click();
		await pickDay(page, day);
		await page.locator('.cal-column[data-drop="' + day + '"]').waitFor();
		await test(page, day, cal);
	} finally {
		await closeTab(page);
	}
}

async function startDraft(page: Page, block: boolean) {
	if (block) return newBlock(page);
	await button(page, "New").click();
	await button(page, "Add event").click();
}

async function leaveNewer(page: Page, block: boolean, title: string) {
	await startDraft(page, block);
	await input(page, "title").fill(title);
	const path = block ? "**/rpc/flow_write_time_block*" : "**/calendar_events*";
	let written = false;
	const drop = await hold(page, path, async (route) => {
		if (route.request().method() !== "POST") return route.fallback();
		const response = await fetchPlain(route);
		assert(response.ok());
		written = true;
		await page.waitForTimeout(3000);
		await route.fulfill({ response });
	});
	try {
		await button(page, "Save").click();
		await seen.poll(() => written).toBe(true);
		await input(page, "title").fill(title + " newer");
		await seen(editor(page)).toContainText("Your newer words are still here");
	} finally {
		await drop();
	}
}

async function compareDraft(page: Page, saved: string, mine: string) {
	await seen(editor(page)).toContainText("The saved text changed");
	await seen(editor(page)).toContainText(saved);
	await seen(editor(page)).toContainText(mine);
	await seen(button(page, "Use saved text")).toBeVisible();
	await seen(button(page, "Keep my draft")).toBeVisible();
}
/** The two lines of times of a comparison, each as a whole: the saved one first. The hours are written here by hand. */
async function compareTimes(page: Page, saved: RegExp, mine: RegExp) {
	const lines = editor(page).locator("p").filter({ hasText: / · \d{1,2}:\d\d [AP]M · / });
	await seen(lines).toHaveText([saved, mine]);
}

for (const [i, mode] of ["restore", "drag", "open"].entries())
	steps.push({
		name: "K1 block conflict " + mode,
		async run(w) {
			const { rows, user } = w;
			await withDraft(w, 61 + i, async (page, day, cal) => {
				const title = "Compare " + mode;
				await leaveNewer(page, true, title);
				const read = async () =>
					rows`select id,title,starts_at_ms,duration_minutes,updated_at from time_blocks where user_id=${user.id} and local_date=${day} and deleted_at is null`;
				const [old] = await read();
				assert.equal(Number(old.starts_at_ms), cal.at(day, "09:00"));
				if (mode !== "open") {
					await editor(page)
						.getByRole("button", { name: "Plan my day" })
						.click();
					await page
						.locator('.tf[data-screen="plan"] input[name="aim"]')
						.waitFor();
				}
				if (mode !== "drag")
					await rows`update time_blocks set title=${mode === "open" ? "Renamed" : title},starts_at_ms=starts_at_ms+21600000,ends_at_ms=ends_at_ms+21600000,start_minute=900,updated_at=updated_at+1 where id=${old.id}`;
				if (mode !== "open") {
					await page.goBack();
					await page.waitForURL("**/calendar");
					await pickDay(page, day);
					if (mode === "drag") {
						await drag(page, "Open " + title + " in Plan", 96);
						await button(page, "Undo").waitFor();
					}
				}
				const changed = await read();
				const when = mode === "drag" ? "10:00" : "15:00";
				assert.equal(Number(changed[0].starts_at_ms), cal.at(day, when));
				if (mode === "open") await button(page, "Save").click();
				else await newBlock(page);
				await compareDraft(page, changed[0].title, title + " newer");
				const shown = when === "10:00" ? "10:00 AM" : "3:00 PM";
				const line = (hour: string) => new RegExp("^" + day + " · " + hour + " · \\d+$");
				await compareTimes(page, line(shown), line("9:00 AM"));
				await seen(editor(page)).toContainText(changed[0].title);
				assert.deepEqual(await read(), changed);
				if (mode === "drag") {
					let asked = false;
					page.once("dialog", async (dialog) => {
						asked = /Discard your changes/.test(dialog.message());
						await dialog.dismiss();
					});
					await page.keyboard.press("Escape");
					await editor(page).waitFor({ state: "hidden" });
					assert(asked);
					await newBlock(page);
					await compareDraft(page, changed[0].title, title + " newer");
					await compareTimes(page, line(shown), line("9:00 AM"));
					await button(page, "Use saved text").click();
					assert.deepEqual(await read(), changed);
					assert.deepEqual(await pageDrafts(page), []);
				} else {
					await button(page, "Keep my draft").click();
					assert.deepEqual(await read(), changed);
					await button(page, "Save").click();
					await editor(page).waitFor({ state: "hidden" });
					const saved = await read();
					assert.equal(saved.length, 1);
					assert.equal(saved[0].id, old.id);
					assert.equal(saved[0].title, title + " newer");
					assert.equal(Number(saved[0].starts_at_ms), cal.at(day, "09:00"));
					assert.equal(saved[0].duration_minutes, old.duration_minutes);
				}
			});
		},
	});

steps.push({
	name: "K2 lost edit never confirms a different time",
	async run(w) {
		const { rows, user } = w;
		await withDraft(w, 64, async (page, day, cal) => {
			const at = cal.at(day, "10:00");
			const [event] =
				await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},'Old time',${at},${at + 3600000},1,1) returning id`;
			await page.reload();
			await pickDay(page, day);
			await button(page, "Edit Old time").click();
			await input(page, "title").fill("New time");
			const setTime = async (a: string, b: string) => {
				await input(page, "startTime").fill(a);
				await input(page, "endTime").fill(b);
			};
			await setTime("13:00", "14:00");
			const path = "**/calendar_events*";
			const drop = await hold(page, path, async (route) => {
				if (route.request().method() !== "PATCH") return route.fallback();
				assert((await fetchPlain(route)).ok());
				await route.fulfill({ status: 503, body: "null" });
			});
			try {
				await button(page, "Save").click();
				await seen(editor(page)).toContainText("confirm the save");
			} finally {
				await drop();
			}
			const read = async () =>
				rows`select title,starts_at_ms,ends_at_ms,updated_at from calendar_events where id=${event.id}`;
			const before = await read();
			assert.equal(before[0].title, "New time");
			assert.equal(Number(before[0].starts_at_ms), cal.at(day, "13:00"));
			await setTime("10:00", "11:00");
			await button(page, "Save").click();
			await compareDraft(page, "New time", "Your draft");
			const range = (from: string, to: string) =>
				new RegExp("^Timed · " + day + " · " + from + " · " + day + " · " + to + "$");
			await compareTimes(page, range("1:00 PM", "2:00 PM"), range("10:00 AM", "11:00 AM"));
			assert.deepEqual(await read(), before);
			await button(page, "Keep my draft").click();
			await button(page, "Save").click();
			await editor(page).waitFor({ state: "hidden" });
			const [after] = await read();
			assert.equal(Number(after.starts_at_ms), at);
			assert.equal(Number(after.ends_at_ms), at + 3600000);
			assert.equal(after.title, "New time");
		});
	},
});

for (const [i, kind] of [
	"event",
	"block",
	"event reopened",
	"block reopened",
].entries())
	steps.push({
		name: "K3 replace removed " + kind,
		async run(w) {
			const { rows, user } = w;
			await withDraft(w, 65 + i, async (page, day, cal) => {
				const title = "Replace " + kind,
					block = kind.startsWith("block");
				await leaveNewer(page, block, title);
				const read = async () =>
					block
						? rows`select id,title,starts_at_ms,deleted_at from time_blocks where user_id=${user.id} and title in (${title},${title + " newer"})`
						: rows`select id,title,starts_at_ms,deleted_at from calendar_events where user_id=${user.id} and title in (${title},${title + " newer"})`;
				const [old] = await read();
				assert.equal(old.title, title);
				if (block)
					await rows`update time_blocks set deleted_at=updated_at+1 where id=${old.id}`;
				else
					await rows`update calendar_events set deleted_at=updated_at+1 where id=${old.id}`;
				if (kind.includes("reopened")) {
					await page.reload();
					await pickDay(page, day);
					await startDraft(page, block);
					await seen(input(page, "title")).toHaveValue(title + " newer");
				}
				const notice =
					"This was removed in the meantime. Save again to add it as a new one.";
				// Reopening reads the list before showing the form. A live form
				// only learns about the removal when its first Save is refused.
				if (!kind.includes("reopened")) await button(page, "Save").click();
				await seen(editor(page)).toContainText(notice);
				await seen(input(page, "title")).toHaveValue(title + " newer");
				const gone = await read();
				assert.equal(gone.length, 1);
				assert(gone[0].deleted_at);
				await button(page, "Save").click();
				await editor(page).waitFor({ state: "hidden" });
				const result = await read();
				assert.equal(result.length, 2);
				const live = result.filter((row) => !row.deleted_at);
				assert.equal(live.length, 1);
				assert.notEqual(live[0].id, old.id);
				assert.equal(live[0].title, title + " newer");
				assert.equal(Number(live[0].starts_at_ms), cal.at(day, "09:00"));
				assert.deepEqual(await pageDrafts(page), []);
			});
		},
	});

steps.push({
	name: "K3 failed verification preserves the edit and its id",
	async run(w) {
		const { rows, user } = w;
		await withDraft(w, 69, async (page, day, cal) => {
			const at = cal.at(day, "10:00");
			const [old] =
				await rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at) values(${user.id},'Check this edit',${at},${at + 3600000},1,1) returning id`;
			await page.reload();
			await pickDay(page, day);
			await button(page, "Edit Check this edit").click();
			await input(page, "title").fill("Check preserved");
			await rows`update calendar_events set updated_at=2,title='Their version' where id=${old.id}`;
			const path = "**/calendar_events*";
			const drop = await hold(page, path, (route) =>
				route.request().method() === "GET"
					? route.fulfill({ status: 503, body: "null" })
					: route.fallback(),
			);
			try {
				await button(page, "Save").click();
				await seen(editor(page)).toContainText("Couldn’t check");
				await seen(input(page, "title")).toHaveValue("Check preserved");
				await seen(editor(page)).not.toContainText("removed");
				assert.deepEqual(await pageDrafts(page), ["form:event:" + old.id]);
			} finally {
				await drop();
			}
			const [current] =
				await rows`select title,updated_at from calendar_events where id=${old.id}`;
			assert.equal(current.title, "Their version");
			assert.equal(Number(current.updated_at), 2);
		});
	},
});

steps.push({
	name: "copied event draft can save as a separate event",
	async run(w) {
		const { rows, user } = w;
		await withDraft(w, 70, async (page, day, cal) => {
			await startDraft(page, false);
			await input(page, "title").fill("Dentist appointment");
			const popup = page.waitForEvent("popup");
			await page.evaluate(() => {
				window.open(location.href, "_blank");
			});
			const second = await popup;
			try {
				await pickDay(second, day);
				await startDraft(second, false);
				await seen(input(second, "title")).toHaveValue("Dentist appointment");
				await input(second, "title").fill("Grocery run");
				await button(page, "Save").click();
				await editor(page).waitFor({ state: "hidden" });
				await button(second, "Save").click();
				await seen(editor(second)).toContainText(
					"Save again to apply your changes to that event",
				);
				const read = async () =>
					rows`select id,title,starts_at_ms from calendar_events where user_id=${user.id} and title in ('Dentist appointment','Grocery run') order by title`;
				const before = await read();
				assert.equal(before.length, 1);
				await button(second, "Save as a new one").click();
				await button(second, "Keep both").click();
				await editor(second).waitFor({ state: "hidden" });
				const after = await read();
				assert.equal(after.length, 2);
				assert.deepEqual(after[0], before[0]);
				assert.equal(after[1].title, "Grocery run");
				assert.equal(Number(after[1].starts_at_ms), cal.at(day, "09:00"));
				assert.notEqual(after[0].id, after[1].id);
			} finally {
				await closeTab(second);
			}
		});
	},
});

for (const block of [false, true]) {
	const kind = block ? "block" : "event";
	const path = block ? "**/rpc/flow_write_time_block*" : "**/calendar_events*";
	for (const [i, mode] of ["slow", "lost", "copied"].entries()) {
		const title = "C1 " + mode + " " + kind;
		steps.push({
			name: title,
			async run(w) {
				const { rows, user } = w;
				await withDraft(w, 84 + Number(block)*3 + i, async (first, day, cal) => {
					const newer = title + " newer";
					const read = async () =>
						block
							? rows`select id,title,deleted_at,starts_at_ms from time_blocks where user_id=${user.id} and title in (${title},${newer})`
							: rows`select id,title,deleted_at,starts_at_ms from calendar_events where user_id=${user.id} and title in (${title},${newer})`;
					await startDraft(first, block);
					await input(first, "title").fill(title);
					let page = first;
					try {
						if (mode === "copied") {
							const popup = first.waitForEvent("popup");
							await first.evaluate(() => {
								window.open(location.href, "_blank");
							});
							page = await popup;
							await pickDay(page, day);
							await startDraft(page, block);
							await seen(input(page, "title")).toHaveValue(title);
							await input(page, "title").fill(newer);
							await button(first, "Save").click();
							await editor(first).waitFor({ state: "hidden" });
						} else {
							let written = false,
								returned = false;
							const drop = await hold(page, path, async (route) => {
								if (route.request().method() !== "POST") {
									if (written && mode === "lost")
										return route.fulfill({ status: 503, body: "null" });
									return route.fallback();
								}
								const response = await fetchPlain(route);
								assert(response.ok());
								written = true;
								if (mode === "slow") await page.waitForTimeout(4000);
								await route.fulfill(
									mode === "slow"
										? { response }
										: { status: 503, body: "null" },
								);
								returned = true;
							});
							try {
								await button(page, "Save").click();
								await seen.poll(() => written).toBe(true);
								if (mode === "lost")
									await seen(editor(page)).toContainText("Couldn’t confirm");
								await input(page, "title").fill(newer);
								if (mode === "slow") {
									await page.evaluate(() => history.pushState(null, "", "/plan"));
									await page
										.locator('.tf[data-screen="plan"] input[name="aim"]')
										.waitFor();
									assert(!returned);
								}
								await seen.poll(() => returned).toBe(true);
							} finally {
								await drop();
							}
						}
						const [old] = await read();
						assert.equal(old.title, title);
						if (block)
							await rows`update time_blocks set deleted_at=updated_at+1 where id=${old.id}`;
						else
							await rows`update calendar_events set deleted_at=updated_at+1 where id=${old.id}`;
						if (mode === "slow") {
							await page.goBack();
							await pickDay(page, day);
							await startDraft(page, block);
						}
						await seen(input(page, "title")).toHaveValue(newer);
						await button(page, "Save").click();
						await seen(editor(page)).toContainText(
							"This was removed in the meantime. Save again to add it as a new one.",
						);
						await seen(input(page, "title")).toHaveValue(newer);
						assert.equal((await read()).length, 1);
						await button(page, "Save").click();
						await editor(page).waitFor({ state: "hidden" });
						const result = await read();
						assert.equal(result.length, 2);
						assert(result.find((r) => r.id === old.id)?.deleted_at);
						const live = result.filter((r) => !r.deleted_at);
						assert.equal(live.length, 1);
						assert.equal(live[0].title, newer);
						assert.equal(Number(live[0].starts_at_ms), cal.at(day, "09:00"));
						assert.deepEqual(await pageDrafts(page), []);
					} finally {
						if (page !== first) await closeTab(page);
					}
				});
			},
		});
	}
	for (const existing of [false, true]) {
		const title = "C2 " + (existing ? "existing " : "new ") + kind;
		steps.push({
			name: title,
			async run(w) {
				const { rows, user } = w;
				await withDraft(w, 90 + Number(block), async (page, day) => {
					if (existing) await leaveNewer(page, block, title);
					else {
						await startDraft(page, block);
						await input(page, "title").fill(title);
					}
					const read = async () =>
						block
							? rows`select id,title,updated_at from time_blocks where user_id=${user.id} and title like ${title + "%"}`
							: rows`select id,title,updated_at from calendar_events where user_id=${user.id} and title like ${title + "%"}`;
					const before = await read();
					assert.equal(before.length, Number(existing));
					let writes = 0;
					await page.route(path, (route) => {
						if (["POST", "PATCH"].includes(route.request().method())) writes++;
						return route.fallback();
					});
					const field = input(page, block ? "length" : "endTime");
					await field.fill(block ? "721" : "08:00");
					await button(page, "Save").click();
					await seen(editor(page)).toContainText("Check the time and length.");
					await seen(editor(page)).not.toContainText("The saved text changed");
					await seen(input(page, "title")).toHaveValue(
						title + (existing ? " newer" : ""),
					);
					await field.fill(block ? "30" : "10:00");
					await input(page, block ? "date" : "end").fill(
						block ? "" : shift(day, -1),
					);
					await button(page, "Save").click();
					await seen(editor(page)).toContainText("Check the time and length.");
					assert.equal(writes, 0);
					if (existing) {
						await input(page, block ? "date" : "end").fill(day);
						await page.route(path, (route) =>
							["POST", "PATCH"].includes(route.request().method())
								? route.fulfill({ status: 400, body: "null" })
								: route.fallback(),
						);
						const refusal = page.waitForResponse((r) => r.status() === 400);
						await button(page, "Save").click();
						await refusal;
						await seen(editor(page)).toContainText(
							"Check the time and length.",
						);
						await seen(editor(page)).not.toContainText(
							"The saved text changed",
						);
					}
					assert.deepEqual(await read(), before);
				});
			},
		});
	}
}

steps.push({
	name: "C3 copied block can save separately",
	async run(w) {
		const { rows, user } = w;
		await withDraft(w, 40, async (first, day) => {
			await newBlock(first);
			await input(first, "title").fill("First appointment");
			const popup = first.waitForEvent("popup");
			await first.evaluate(() => {
				window.open(location.href, "_blank");
			});
			const page = await popup;
			try {
				await pickDay(page, day);
				await newBlock(page);
				await seen(input(page, "title")).toHaveValue("First appointment");
				await input(page, "title").fill("Second appointment");
				await button(first, "Save").click();
				await editor(first).waitFor({ state: "hidden" });
				const read = async () =>
					rows`select id,title,updated_at from time_blocks where user_id=${user.id} and local_date=${day} order by title`;
				const before = await read();
				assert.equal(before.length, 1);
				await button(page, "Save").click();
				await seen(editor(page)).toContainText(
					"Save again to apply your changes to that block",
				);
				await button(page, "Save as a new one").click();
				await button(page, "Keep both").click();
				await editor(page).waitFor({ state: "hidden" });
				const after = await read();
				assert.equal(after.length, 2);
				assert.deepEqual(after[0], before[0]);
				assert.notEqual(after[0].id, after[1].id);
				assert.equal(after[1].title, "Second appointment");
				assert.deepEqual(await pageDrafts(page), []);
			} finally {
				await closeTab(page);
			}
		});
	},
});

steps.push({
	name: "C2 new event with the wrong day and no end time",
	async run(w) {
		const { rows, user } = w;
		await withDraft(w, 74, async (page, day) => {
			await startDraft(page, false);
			await input(page, "title").fill("Wrong end day");
			await input(page, "end").fill(shift(day, -1));
			let writes = 0;
			await page.route("**/calendar_events*", (route) => {
				if (route.request().method() === "POST") writes++;
				return route.fallback();
			});
			await button(page, "Save").click();
			await editor(page)
				.locator("[role=alert]")
				.or(page.getByText("Saved", { exact: true }))
				.first()
				.waitFor();
			const found =
				await rows`select id from calendar_events where user_id=${user.id} and title='Wrong end day'`;
			assert.equal(found.length, 0);
			assert.equal(writes, 0);
			await seen(editor(page)).toContainText("Check the time and length.");
			await seen(input(page, "title")).toHaveValue("Wrong end day");
		});
	},
});

for (const block of [false, true]) {
	const kind = block ? "block" : "event";
	for (const reopen of [false, true]) {
		const name = "E1 separate " + kind + (reopen ? " reopened" : " corrected");
		steps.push({
			name,
			async run(w) {
				const { rows, user } = w;
				await withDraft(w, 92 + Number(block)*2 + Number(reopen), async (first, day) => {
					const original = name + " Dentist",
						copy = name + " Groceries";
					const read = async () =>
						block
							? rows`select * from time_blocks where user_id=${user.id} and title in (${original},${copy}) order by title`
							: rows`select * from calendar_events where user_id=${user.id} and title in (${original},${copy}) order by title`;
					await startDraft(first, block);
					await input(first, "title").fill(original);
					const popup = first.waitForEvent("popup");
					await first.evaluate(() => {
						window.open(location.href, "_blank");
					});
					const page = await popup;
					try {
						await pickDay(page, day);
						await startDraft(page, block);
						await seen(input(page, "title")).toHaveValue(original);
						await input(page, "title").fill(copy);
						await button(first, "Save").click();
						await editor(first).waitFor({ state: "hidden" });
						const before = await read();
						assert.equal(before.length, 1);
						assert.equal(before[0].title, original);
						await button(page, "Save").click();
						const field = input(page, block ? "length" : "endTime");
						await button(page, "Save as a new one").waitFor();
						await field.fill(block ? "3" : "08:00");
						await button(page, "Save as a new one").click();
						await seen(editor(page)).toContainText(
							"Check the time and length.",
						);
						assert.deepEqual(await read(), before);
						if (reopen) {
							page.once("dialog", (d) => d.dismiss());
							await button(page, "Close").click();
							await editor(page).waitFor({ state: "hidden" });
							await page.reload();
							await pickDay(page, day);
							await startDraft(page, block);
							await seen(input(page, "title")).toHaveValue(copy);
						}
						await field.fill(block ? "45" : "10:00");
						await button(page, "Save").click();
						await button(page, "Keep both").click();
						await editor(page).waitFor({ state: "hidden" });
						const after = await read();
						assert.equal(after.length, 2);
						assert.deepEqual(after[0], before[0]);
						assert.notEqual(after[0].id, after[1].id);
						assert.equal(after[1].title, copy);
						assert.equal(
							Number(after[1].ends_at_ms) - Number(after[1].starts_at_ms),
							(block ? 45 : 60) * 60000,
						);
						assert.deepEqual(await pageDrafts(page), []);
					} finally {
						await closeTab(page);
					}
				});
			},
		});
	}
	steps.push({
		name: "E3 refused first " + kind,
		async run(w) {
			await withDraft(w, 43, async (page) => {
				await startDraft(page, block);
				const title = "Refused " + kind;
				await input(page, "title").fill(title);
				const path = block
					? "**/rpc/flow_write_time_block*"
					: "**/calendar_events*";
				await page.route(path, (route) =>
					route.request().method() === "POST"
						? route.fulfill({ status: 400, body: "null" })
						: route.fallback(),
				);
				await button(page, "Save").click();
				await seen(editor(page)).toContainText(
					"Couldn’t save this. Check it and try again.",
				);
				await seen(input(page, "title")).toHaveValue(title);
				await seen(editor(page)).not.toContainText("removed");
			});
		},
	});
}
steps.push({
	name: "E2 Ends follows Starts without an end time",
	async run(w) {
		const { rows, user } = w;
		await withDraft(w, 43, async (page, day, cal) => {
			await startDraft(page, false);
			await input(page, "title").fill("Day moved");
			const next = shift(day, 1);
			await input(page, "start").fill(next);
			await seen(input(page, "end")).toHaveValue(next);
			await button(page, "Save").click();
			await editor(page).waitFor({ state: "hidden" });
			const saved =
				await rows`select starts_at_ms,ends_at_ms from calendar_events where user_id=${user.id} and title='Day moved'`;
			assert.equal(saved.length, 1);
			assert.equal(Number(saved[0].starts_at_ms), cal.at(next, "09:00"));
			assert.equal(saved[0].ends_at_ms, null);
		});
	},
});

for (const [i, order] of ["end first", "correct start", "all day", "reload"].entries()) {
	steps.push({
		name: "L1 keep end day " + order,
		async run(w) {
			const { rows, user } = w;
			await withDraft(w, 100 + 3*i, async (page, day, cal) => {
				const title = "End day " + order;
				await startDraft(page, false);
				await input(page, "title").fill(title);
				const start = shift(day, 1),
					end = shift(day, 2);
				if (order === "correct start")
					await input(page, "start").fill(shift(day, -1));
				const toggle = editor(page).getByRole("checkbox");
				if (order === "all day") await toggle.click();
				await input(page, "end").fill(
					order === "all day" ? shift(end, 1) : end,
				);
				if (order === "all day") await toggle.click();
				if (order === "reload") {
					await page.reload();
					await pickDay(page, day);
					await startDraft(page, false);
				}
				await seen(input(page, "end")).toHaveValue(end);
				await input(page, "start").fill(start);
				const shown = await input(page, "end").inputValue();
				await input(page, "endTime").fill("18:00");
				await button(page, "Save").click();
				await button(page, "Keep both").click();
				await editor(page).waitFor({ state: "hidden" });
				const saved =
					await rows`select starts_at_ms,ends_at_ms from calendar_events where user_id=${user.id} and title=${title}`;
				assert.equal(saved.length, 1);
				assert.equal(Number(saved[0].starts_at_ms), cal.at(start, "09:00"));
				assert.equal(Number(saved[0].ends_at_ms), cal.at(end, "18:00"));
				assert.equal(shown, end);
			});
		},
	});
}

for (const block of [false, true]) {
	for (const [i, mode] of [
		"reload offer",
		"close offer",
		"storage full",
		"evicted",
		"reload sending",
	].entries()) {
		const offer = mode.endsWith("offer");
		const name = (offer ? "L2 " : "L3 ") + (block ? "block " : "event ") + mode;
		steps.push({
			name,
			async run(w) {
				const { rows, user } = w;
				await withDraft(w, 114 + Number(block)*5 + i, async (first, day) => {
					const original = name + " Dentist",
						copy = name + " Groceries";
					const read = async () =>
						block
							? rows`select * from time_blocks where user_id=${user.id} and title in (${original},${copy}) order by title`
							: rows`select * from calendar_events where user_id=${user.id} and title in (${original},${copy}) order by title`;
					await startDraft(first, block);
					await input(first, "title").fill(original);
					let page = first;
					try {
						if (mode === "reload sending") {
							const path = block
								? "**/rpc/flow_write_time_block*"
								: "**/calendar_events*";
							const pending = first.waitForRequest(
								(r) =>
									r.method() === "POST" &&
									r
										.url()
										.includes(
											block ? "flow_write_time_block" : "calendar_events",
										),
							);
							let committed = false;
							const reloaded = Promise.withResolvers<void>();
							const drop = await hold(first, path, async (route) => {
								if (route.request().method() !== "POST")
									return route.fallback();
								const response = await fetchPlain(route);
								assert(response.ok());
								committed = true;
								// Keep the acknowledgement pending until reload cancels
								// the request. Never send the committed POST again.
								await reloaded.promise;
								await route.abort("aborted");
							});
							try {
								await button(first, "Save").click();
								await pending;
								await seen.poll(() => committed).toBe(true);
								await input(first, "title").fill(copy);
								await first.reload();
							} finally {
								reloaded.resolve();
								await drop();
							}
						} else {
							const popup = first.waitForEvent("popup");
							await first.evaluate(() => {
								window.open(location.href, "_blank");
							});
							page = await popup;
							await pickDay(page, day);
							await startDraft(page, block);
							await seen(input(page, "title")).toHaveValue(original);
							await input(page, "title").fill(copy);
							if (mode === "storage full")
								await first.evaluate(() => {
									const set = Storage.prototype.setItem;
									Storage.prototype.setItem = function (key, value) {
										if (this === localStorage)
											throw new DOMException("Full", "QuotaExceededError");
										set.call(this, key, value);
									};
								});
							await button(first, "Save").click();
							await editor(first).waitFor({ state: "hidden" });
						}
						const before = await read();
						assert.equal(before.length, 1);
						assert.equal(before[0].title, original);
						if (offer) {
							await button(page, "Save").click();
							await button(page, "Save as a new one").waitFor();
							if (mode === "close offer") {
								await input(page, "title").fill(copy + "!");
								page.once("dialog", (dialog) => dialog.dismiss());
								await button(page, "Close").click();
								await editor(page).waitFor({ state: "hidden" });
							} else {
								await page.reload();
								await pickDay(page, day);
							}
							await startDraft(page, block);
							await compareDraft(
								page,
								original,
								mode === "close offer" ? copy + "!" : copy,
							);
							assert.deepEqual(await read(), before);
							await button(page, "Use saved text").click();
							assert.deepEqual(await read(), before);
							return;
						}
						// Cancelling a pending request can itself record an uncertain write.
						// Reproduce a reload with no receipt for the interrupted create.
						if (mode === "reload sending")
							await page.evaluate((id) => {
								const get = Storage.prototype.getItem;
								Storage.prototype.getItem = function (key) {
									const value = get.call(this, key);
									return key.startsWith("tempo-calendar-sent:") && value
										? value
												.split(",")
												.filter((entry) => entry !== id)
												.join(",")
										: value;
								};
							}, before[0].id);
						if (mode === "evicted")
							await page.evaluate(() => {
								const get = Storage.prototype.getItem;
								Storage.prototype.getItem = function (key) {
									if (key.startsWith("tempo-calendar-sent:"))
										return Array.from({ length: 128 }, () =>
											crypto.randomUUID(),
										).join(",");
									return get.call(this, key);
								};
							});
						const id = before[0].id;
						if (block)
							await rows`update time_blocks set deleted_at=updated_at+1 where id=${id}`;
						else
							await rows`update calendar_events set deleted_at=updated_at+1 where id=${id}`;
						if (mode === "reload sending") {
							await pickDay(page, day);
							await startDraft(page, block);
						}
						await seen(input(page, "title")).toHaveValue(copy);
						await button(page, "Save").click();
						await seen(editor(page)).toContainText(
							"Couldn’t save this. Check it and try again.",
						);
						await seen(input(page, "title")).toHaveValue(copy);
						await button(page, "Save").click();
						await seen.poll(async () => (await read()).length).toBe(2);
						await editor(page).waitFor({ state: "hidden" });
						const [old, added] = await read();
						assert.equal(old.id, id);
						assert(old.deleted_at);
						assert.notEqual(added.id, id);
						assert.equal(added.title, copy);
						assert.equal(added.deleted_at, null);
						assert.deepEqual(await pageDrafts(page), []);
					} finally {
						if (page !== first) await closeTab(page);
					}
				});
			},
		});
	}
}

async function closeLeftOpen(page: Page) {
	if (page.isClosed()) return;
	const accept = (dialog: { accept: () => Promise<void> }) =>
		void dialog.accept();
	page.on("dialog", accept);
	try {
		for (let i = 0; i < 3; i++) {
			const form = editor(page);
			const picker = page.locator("[data-slot=calendar]");
			const formOpen = await form.isVisible().catch(() => false);
			const pickerOpen = await picker.isVisible().catch(() => false);
			if (!formOpen && !pickerOpen) break;
			await page.keyboard.press("Escape");
			if (formOpen) await form.waitFor({ state: "hidden" }).catch(() => {});
		}
	} finally {
		page.off("dialog", accept);
	}
}

steps.unshift({
	name: "review a break before saving, keep the pair and change shifts",
	async run(w) {
		const { page, rows, user } = w;
		const { day, cal, open, saved } = await openDay(w, 17);
		const start = cal.at(day, "11:40");
		await rows`insert into time_blocks(user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
			values(${user.id},'Counter break',${day},700,20,${start},${start+1200000},'break','planned','user',1,1)`;
		await open();
		await newBlock(page);
		await input(page, "title").fill("Read ten minutes");
		await input(page, "time").fill("11:45");
		await input(page, "length").fill("10");
		await input(page, "length").press("Enter");
		const notice = page.getByRole("dialog", { name: "Check the time" });
		await seen(notice).toContainText("Counter break” by 10 minutes");
		assert.deepEqual(await saved("Read ten minutes"), []);
		await notice.getByRole("button", { name: "Keep both" }).click();
		await move(page, "Read ten minutes").press("Enter");
		await input(page, "time").fill("11:46");
		await input(page, "length").press("Enter");
		await seen.poll(() => saved("Read ten minutes")).toEqual([cal.at(day, "11:46")]);
		await newBlock(page);
		await input(page, "title").fill("Write ten minutes");
		await input(page, "time").fill("13:15");
		await input(page, "length").fill("10");
		await input(page, "length").press("Enter");
		await move(page, "Write ten minutes").press("Enter");
		await input(page, "time").fill("11:40");
		await input(page, "length").press("Enter");
		await seen(notice).toContainText("Counter break” by 10 minutes");
		assert.deepEqual(await saved("Write ten minutes"), [cal.at(day, "13:15")]);
		await notice.getByRole("button", { name: /^Use / }).click();
		await editor(page).waitFor({ state: "hidden" });
		assert.deepEqual(await saved("Write ten minutes"), [cal.at(day, "11:30")]);
		await startDraft(page, false);
		await input(page, "title").fill("Call later");
		await input(page, "startTime").fill("11:45");
		await input(page, "endTime").fill("12:00");
		await button(page, "Save").click();
		await seen(notice).toContainText("Counter break” by 15 minutes");
		await notice.getByRole("button", { name: /^Use / }).click();
		await seen(notice).toHaveCount(0);
		await seen.poll(async () => Number((await rows`select starts_at_ms from calendar_events where user_id=${user.id} and title='Call later'`)[0]?.starts_at_ms)).toBe(cal.at(day, "12:00"));
		await editor(page).waitFor({ state: "hidden" });
		assert.deepEqual(await pageDrafts(page), []);
		// The second occurrence overlaps. No occurrence may commit before review.
		await open(shift(day, -1));
		await startDraft(page, false);
		await input(page, "title").fill("Read each day");
		await input(page, "startTime").fill("11:45");
		await input(page, "endTime").fill("11:55");
		await page.getByRole("combobox", { name: "Repeat" }).click();
		await page.getByRole("option", { name: "Daily for a week" }).click();
		await button(page, "Save").click();
		const hitDay = await page.evaluate(date => new Intl.DateTimeFormat("en-GB", {
			timeZone: "UTC", weekday: "long", day: "numeric", month: "long",
			...(date.slice(0, 4) !== new Date().toISOString().slice(0, 4) && { year: "numeric" }),
		}).format(new Date(date)), day);
		await seen(notice).toContainText(hitDay);
		const occurrences = () => rows`select id from calendar_events where user_id=${user.id} and title='Read each day'`;
		assert.equal((await occurrences()).length, 0);
		await button(page, "Keep both").click();
		await editor(page).waitFor({ state: "hidden" });
		assert.equal((await occurrences()).length, 7);
		await w.flow("settings");
		await page.getByLabel("Search settings").fill("shift");
		await page.getByLabel("Work starts").fill("10:00");
		await button(page, "Save working hours").click();
		await seen(page.getByText("These times are now inside your working hours.")).toBeVisible();
		assert.deepEqual(await saved("Counter break"), [start]);
		await button(page, "Keep").first().click();
		assert.deepEqual(await saved("Counter break"), [start]);
	},
});

steps.unshift({
	name: "finishing a task changes Today, Calendar and the planned total until undo",
	async run(w) {
		const { page, rows, user, flow, api } = w;
		const { cal, day } = await openDay(w, 0);
		const title = "Read for ten minutes";
		const [task] = await rows`insert into tasks(user_id,title,status,priority,do_on,created_at,updated_at)
			values(${user.id},${title},'todo','high',${day},1,1) returning id`;
		const result = await api("today", "block_from_task", {
			date: day, taskId: task.id, startMinute: 840, durationMinutes: 10,
		});
		assert.equal(result.status, 200);
		const id = result.data.block.id;
		const load = async () => (await api("today", "open_day", { date: day })).data.load.minutes;
		const planned = await load();
		assert(planned >= 10);
		await flow("today");
		const tick = page.getByRole("checkbox", { name: title, exact: true });
		await tick.click();
		await seen.poll(load).toBe(0);
		const row = page.locator('[data-move-id="' + id + '"]');
		if (cal.time(Date.now()) < "14:00") await seen(row.first()).toHaveAttribute("data-state", "Done");
		await flow("calendar");
		await button(page, "Day").click();
		await seen(row.first()).toContainText("done");
		await flow("today");
		await tick.click();
		await seen.poll(load).toBe(planned);
		await flow("calendar");
		await seen(row.first()).toContainText("planned");
	},
});

for (const step of steps) {
	const run = step.run;
	step.run = async (w) => {
		walking = step.name;
		await closeLeftOpen(w.page);
		await w.flow("calendar");
		try {
			await run(w);
		} catch (error) {
			// The shared runner omits values. Only show assertion diffs from
			// this walk's synthetic calendar data, never arbitrary errors.
			if (
				error instanceof assert.AssertionError ||
				(error instanceof Error && "matcherResult" in error)
			)
				console.error(walking, error.stack);
			throw error;
		}
	};
}

// The new look has other buttons, so what these steps prove is proven in calendar-look.ts with the buttons of now. The step
// that presses nothing of the calendar runs in both.
const walked = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" ? [...newLook, ...steps.filter((step) => step.name === "Today sign out has no unsaved changes question")] : steps;
export { walked as steps };
