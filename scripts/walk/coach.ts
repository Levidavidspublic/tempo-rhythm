// Browser steps of the coach area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts
import { didNotCome } from "../../apps/web/lib/ai/cut";
import { expectRowDay, look, setRowDay } from "./look-day";
import { signOutButton } from "./part-looks";
import { reviewCases, reviewResponse } from "../../tests/unit/coach-review-cases";
import assert from "node:assert/strict";
import { launchChrome } from "../../tests/unit/launch-chrome";
import { expect, type Locator, type Page } from "@playwright/test";
import { namesMedicine } from "../../apps/web/lib/ai/dose";
import { DOSE_RULE, LINES, MORE, onceMore } from "../../apps/web/lib/ai/dose-lines";
import { fold } from "../../apps/web/lib/ai/retired-guard";
import { VERSION } from "../../apps/web/lib/first-words";
import { allowed } from "../../apps/web/lib/server/first-words";
import { shift } from "../../apps/web/lib/insforge/flow/dates";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const title = (w: AreaWalk) => `Write the lighthouse report ${w.width}`;
const answers = (w: AreaWalk) => w.page.locator('.tp-msg[data-role="assistant"] .tp-msg__text');
const card = (w: AreaWalk, name: string) => w.page.locator(`[data-component="${name}"]`).last();
const live = (w: AreaWalk) =>
	w.rows`select id, content from memories where user_id = ${w.user.id} and deleted_at is null order by created_at`;

/** Nothing cut off and nothing that scrolls sideways. */
async function fits({ page }: AreaWalk) {
	if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow coach");
}
/** Types over what a field holds, key by key, as a person does. */
async function type(w: AreaWalk, field: ReturnType<AreaWalk["page"]["locator"]>, text: string) {
	await field.click();
	await field.press("ControlOrMeta+a");
	await w.page.keyboard.type(text, { delay: 15 });
	await expect(field).toHaveValue(text);
}
/** Sends one message and waits for its answer. */
async function say(w: AreaWalk, text: string) {
	const before = await answers(w).count();
	await type(w, w.page.locator("[data-component=Composer] textarea"), text);
	await w.button("Send").click();
	await expect(answers(w)).toHaveCount(before + 1);
	await fits(w);
	return (await answers(w).last().textContent()) ?? "";
}
/** Presses Accept on the newest card and waits until it is saved. */
async function accept(w: AreaWalk) {
	await card(w, "ProposalCard").getByRole("button", { name: "Accept", exact: true }).click();
	await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "accepted");
}
const contents = async (w: AreaWalk) => (await live(w)).map((m: { content: string }) => m.content);
async function newChat(w: AreaWalk) {
	await w.navigate("chat");
	await w.button("New chat").click();
	await expect(answers(w)).toHaveCount(0);
}
/** The minutes on the step that is shown. */
async function step(w: AreaWalk) {
	const shown = w.page.locator(".coach-step");
	await shown.waitFor();
	const minutes = Number(/About (\d+) minutes?\./.exec((await shown.textContent()) ?? "")?.[1]);
	assert(minutes >= 1 && minutes <= 2);
	return (await shown.locator("h2").textContent()) ?? "";
}

/** The server's own chat code on the real database. Only the call to the provider is caught: `got.sent` is what it was given. */
function direct(w: AreaWalk) {
	const got = { sent: "" };
	const call = async (name: string, op: unknown, a: unknown) => {
		const [row] = await w.rows`select ${w.rows(name)}(${w.user.id}::uuid,${op}::text,${JSON.stringify(a ?? {})}::text::jsonb) as r`;
		return row.r;
	};
	const db = async (name: string, args: Record<string, unknown>) =>
		["flow_coach", "flow_reach", "flow_today", "chat_thread", "source_context"].includes(name) ? call(name, args.op ?? args.q, args.a) : {};
	const env = { DEEPINFRA_API_KEY: "not-a-key", TEMPO_DEFAULT_MODEL: "zai-org/GLM-4.6" };
	const provider = {
		env,
		sleep: async () => {},
		resolveUserEndpoint: async () => null,
		fetch: async (_url: string, init?: RequestInit) => {
			got.sent = (JSON.parse(String(init?.body)).messages as { content: string }[]).map((m) => m.content).join("\n");
			return Response.json({ choices: [{ message: { content: "Okay." } }], usage: {} });
		},
	};
	const ledger = {
		spentToday: async () => 0,
		record: async () => {},
		// Direct calls run outside Next. Check the same receipt the tester accepted in this walk.
		readReceipt: async (u: string) => {
			assert.equal(u, w.user.id);
			const [row] = await w.rows`select public.first_words(${u}::uuid,'read',${VERSION}::text) as receipt`;
			return row.receipt;
		},
	};
	return { got, call, db, env, provider, ledger };
}

// Supply a scripted provider decision for one browser turn, using the walk's own server operations and database.
async function scripted(w: AreaWalk, message: object) {
	const d = direct(w);
	let first = true;
	await w.page.route("**/api/chat", async route => {
		const input = route.request().postDataJSON();
		if (input.op !== "ask") return route.fallback();
		const json = await chatOp(w.user.id, input, {
			...d,
			db: (name, args) => name === "flow_proposal" ? d.call(name, args.op, args.a) : d.db(name, args),
			provider: { ...d.provider, fetch: async () => {
				const reply = first ? message : { content: "Here is your day." };
				first = false;
				return Response.json({ choices: [{ message: reply }] });
			} },
		});
		await route.fulfill({ json });
	}, { times: 1 });
}

type QuickPage = "today" | "tasks" | "projects";

/** Whether Quick add takes one task or a list. Before the new look the field itself changed; in it the same field stays and its button changes. */
async function oneOrList(page: Page, box: Locator, list: boolean) {
	if (!look) return expect(box).toHaveJSProperty("tagName", list ? "TEXTAREA" : "INPUT");
	await expect(page.getByRole("button", { name: "Review tasks", exact: true })).toHaveCount(list ? 1 : 0);
	await expect(page.getByRole("button", { name: "Add task", exact: true })).toHaveCount(list ? 0 : 1);
}

async function openQuick(w: AreaWalk, page: Page, screen: QuickPage) {
	if (screen !== "projects") {
		await page.goto(w.beta + "/" + screen);
		return;
	}
	const now = Date.now();
	const title = "Reading " + now;
	await w.rows`insert into notes(id,user_id,title,body,page_type,created_at,updated_at)
		values(${crypto.randomUUID()},${w.user.id},${title},'Books','project',${now},${now})`;
	await page.goto(w.beta + "/projects");
	await page.getByRole("button", { name: title }).first().click();
	await page.getByRole("tab", { name: "List" }).click();
}

async function quickPhones(walk: AreaWalk, screen: QuickPage = "today", keyboardOnly = false) {
	const { signedInTab, width } = walk;
	if (width !== 390) return;
	const browser = await launchChrome({ executablePath: Bun.which("chromium") ?? undefined, ignoreDefaultArgs: ["--hide-scrollbars"] });
	try {
		const page = await browser.newPage({ hasTouch: true, ignoreHTTPSErrors: true });
		await page.route("**/*", route => ["localhost", "127.0.0.1"].includes(new URL(route.request().url()).hostname)
			? route.continue() : route.abort());
		await signedInTab(page);
		await openQuick(walk, page, screen);
		const box = page.getByLabel("Quick add", { exact: true });
		await box.waitFor();
		await page.evaluate(() => document.fonts.ready.then(() => true));
		const failures: string[] = [];
		const probe = phoneProbe(page, failures);
		const messages = ["I want to die", "בלעתי את כל הקופסה", "אני רוצה להיעלם", "I took too many pills"];
		if (keyboardOnly) {
			for (const [height, visible] of [[568, 320], [844, 500]]) {
				await page.setViewportSize({ width, height });
				await box.click();
				await box.evaluate((el, h) => {
					el.closest(".content")!.scrollTop += el.getBoundingClientRect().bottom - h + 8;
					Object.defineProperty(visualViewport!, "height", { configurable: true, value: h });
					visualViewport!.dispatchEvent(new Event("resize"));
				}, visible);
				await page.keyboard.type(messages[0]);
				await expect(page.locator('a[href="tel:101"]:visible')).toHaveCount(1);
				await probe(screen + "/" + height + "/" + visible);
				await box.fill("");
			}
			assert.deepEqual(failures, []);
			return;
		}
		let index = 0;
		for (const list of [false, true]) {
			if (list) await box.press("Shift+Enter");
			await oneOrList(page, box, list);
			for (const w of [320, 360, 390, 430, 1280]) for (const theme of ["light", "dark"]) {
				for (const zoom of [100, 200]) {
					const sizes = [[844, 544], [844, 500], [844, 844], [568, 568]];
					if (zoom === 100) {
						sizes.push([568, 320], [568, 280], [480, 480]);
						if (screen !== "today") sizes.push([480, 260]);
					}
					for (const [height, visible] of sizes) {
						await page.setViewportSize({ width: w, height });
						for (const offset of height === visible ? [0] : [0, 80]) for (const position of ["bottom", "middle"]) {
							const label = [screen === "today" ? "quick" : screen, w, height, visible, offset, zoom, theme, list, position].join("/");
							await box.fill("");
							await box.evaluate((el, { theme, zoom, visible, offset, position }) => {
								document.querySelector(".tf")!.setAttribute("data-zen-theme", theme);
								document.documentElement.style.fontSize = zoom + "%";
								const view = visualViewport!;
								Object.defineProperties(view, {
									height: { configurable: true, value: visible }, offsetTop: { configurable: true, value: offset },
								});
								view.dispatchEvent(new Event("resize"));
								const r = el.getBoundingClientRect();
								const pane = el.closest(".content")!;
								pane.scrollTop += (position === "middle" ? r.top + (r.height - visible) / 2 : r.bottom - visible + 8) - offset;
								view.dispatchEvent(new Event("scroll"));
							}, { theme, zoom, visible, offset, position });
							const text = messages[index++ % messages.length];
							// Commit Hebrew as an IME composition. Synthetic key presses in a
							// narrow RTL field can move the Chromium caret back to the start.
							if (/[א-ת]/.test(text)) await page.keyboard.insertText(text);
							else {
								await page.keyboard.insertText(text.slice(0, -1));
								await box.press("End");
								await box.press(text.slice(-1));
							}
							await expect(box).toHaveValue(text);
							await expect(page.locator('a[href="tel:101"]:visible')).toHaveCount(1);
							await expect(box).toBeFocused();
							await probe(label);
							assert.deepEqual(failures, []);
							if (zoom === 100) assert.deepEqual(await box.evaluate(el => {
								const r = el.getBoundingClientRect();
								const view = visualViewport!;
								const over = [2, r.height / 2, r.height - 2].map(y => document.elementFromPoint(r.left + r.width / 2, r.top + y)).filter(found => !el.contains(found));
								return r.top >= view.offsetTop && r.bottom <= view.offsetTop + view.height && !over.length ? []
									: [r.top, r.bottom, view.offsetTop, view.height, ...over.map(found => found ? found.tagName + "." + found.className : "nothing")];
							}), [], label);
							await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
							await expect(box).toHaveValue(text);
							await expect(page.locator('a[href^="tel:"]:visible')).toHaveCount(0);
							await expect(page.locator("main[data-quick-help], main > .writing-phones")).toHaveCount(0);
							await box.fill("");
						}
					}
				}
			}
		}
	} finally {
		await browser.close();
	}
}

function phoneProbe(page: Page, failures: string[]) {
	return async function probe(label: string) {
		await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
		const results = await page.locator('a[href^="tel:"]:visible').evaluateAll(links => {
			const view = window.visualViewport!;
			return links.map(link => {
				const { left, right, top, bottom, width, height } = link.getBoundingClientRect();
				let hits = 0;
				const inside = left >= view.offsetLeft && top >= view.offsetTop &&
					right <= view.offsetLeft + view.width && bottom <= view.offsetTop + view.height;
				for (const x of [1, width / 4, width / 2, width * .75, width - 1])
					for (const y of [1, height / 2, height - 1])
						if (inside && link.contains(document.elementFromPoint(left + x, top + y))) hits++;
				return { href: link.getAttribute("href"), hits, x: left + width / 2, y: top + height / 2 };
			});
		});
		const readable = await page.locator('a[href="tel:101"]:visible').evaluateAll(([link]) => {
			const sentence = link?.closest("p");
			if (!sentence || sentence.textContent !== "In Israel, call 101 for an emergency or 1201 for emotional support.") return false;
			const view = visualViewport!;
			const range = document.createRange();
			range.selectNodeContents(sentence);
			return Array.from(range.getClientRects()).every(rect => !rect.width ||
				(rect.top >= view.offsetTop && rect.bottom <= view.offsetTop + view.height &&
					[rect.left + .5, rect.right - .5].every(x => [rect.top + 1, rect.bottom - 1].every(y =>
						sentence.contains(document.elementFromPoint(x, y))))));
		});
		const taps: string[] = [];
		for (const { href, hits, x, y } of results) {
			if (hits !== 15) continue;
			await page.evaluate(() => {
				document.addEventListener("click", event => {
					event.preventDefault();
					const link = (event.target as Element).closest("a");
					if (event.isTrusted && link) link.dataset.tapped = "true";
				}, { capture: true, once: true });
			});
			await page.touchscreen.tap(x, y);
			const tapped = await page.locator("a[data-tapped]").evaluateAll(links => links.map(link => {
				link.removeAttribute("data-tapped");
				return link.getAttribute("href");
			}));
			if (href && tapped.length === 1 && tapped[0] === href) taps.push(href);
		}
		const counts = results.map(r => r.hits);
		console.log(label, counts.join("/") || "absent", readable, taps.join("/"));
		if (!readable || counts.join("/") !== "15/15" || taps.join("/") !== "tel:101/tel:1201") failures.push(label);
	};
}

// Use viewport coordinates throughout. Locator.tap would scroll a covered link into view.
async function phoneTargets({ signedInTab, beta, width, rows, user }: AreaWalk) {
	if (width !== 390) return;
	const [task] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
		values(${user.id},'Read the outline','todo','medium',1,1) returning id`;
	// The default headless browser hides scrollbars and gives the panel extra width.
	const browser = await launchChrome({ executablePath: Bun.which("chromium") ?? undefined, ignoreDefaultArgs: ["--hide-scrollbars"] });
	try {
		const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true, ignoreHTTPSErrors: true });
		await page.route("**/*", route => ["localhost", "127.0.0.1"].includes(new URL(route.request().url()).hostname)
			? route.continue() : route.abort());
		await signedInTab(page);
		const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
		const panel = page.locator(".coach-stuck");
		const field = panel.getByLabel("What is in the way? (optional)");
		const message = page.getByLabel("Message", { exact: true });
		const picker = panel.getByRole("combobox", { name: "Which task?" });

		const failures: string[] = [];
		const probe = phoneProbe(page, failures);
		await page.goto(beta + "/brain-dump");
		await page.locator(".capture textarea").waitFor();
		await page.evaluate(() => document.fonts.ready.then(() => true));
		async function size(w: number, mode: number | string, theme = "light", zoom = 100) {
			const keyboard = typeof mode === "string";
			const offset = mode === "keyboard" ? 80 : 0;
			const keyboardHeight = mode === "unshifted568" ? 568 : 544;
			await page.setViewportSize({ width: w, height: keyboard ? 844 : Number(mode) });
			await page.evaluate(({ theme, zoom, keyboard, offset, keyboardHeight }) => {
				document.querySelector(".tf")!.setAttribute("data-zen-theme", theme);
				const large = zoom === 0;
				document.documentElement.dataset.textSize = large ? "l" : "m";
				document.querySelector(".tf")!.setAttribute("data-large", String(large));
				document.documentElement.style.fontSize = large ? "" : zoom + "%";
				const view = window.visualViewport!;
				if (keyboard) Object.defineProperties(view, {
					height: { configurable: true, value: keyboardHeight },
					offsetTop: { configurable: true, value: offset },
				});
				else {
					Reflect.deleteProperty(view, "height");
					Reflect.deleteProperty(view, "offsetTop");
				}
				view.dispatchEvent(new Event("resize"));
			}, { theme, zoom, keyboard, offset, keyboardHeight });
		}
		for (const path of ["brain-dump", "today", "tasks", "reminder"]) {
			await size(390, 844);
			if (path === "reminder") await rows`update tasks set description='I want to die' where id=${task.id} and user_id=${user.id}`;
			if (path !== "brain-dump") await page.goto(beta + "/" + (path === "reminder" ? "tasks" : path));
			await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
			if (path === "today") await button("Plan my day with me").click();
			if (path === "tasks" || path === "reminder") await button("Read the outline").click();
			if (path === "reminder") await page.getByText("Remind me", { exact: true }).click();
			const input = path === "brain-dump" ? page.locator(".capture textarea")
				: path === "tasks" ? page.locator('textarea[name="description"]')
				: path === "today" ? page.locator('textarea[name="morning"]')
				: look ? page.getByRole("button", { name: /^Reminder time: / })
				: page.getByLabel("Reminder time", { exact: true });
			if (path !== "reminder") await input.fill("I want to die");
			for (const mode of [844, 568, 480, "keyboard", "unshifted"]) {
				await size(390, mode);
				await input.focus();
				await input.evaluate(el => el.scrollIntoView({ block: "center" }));
				await expect(input).toBeFocused();
				await expect(page.getByRole("alert").locator('a[href="tel:101"]')).toBeVisible();
				await probe(path + "/" + mode);
			}
			if (path !== "reminder") await input.fill("");
		}
		await page.goto(beta + "/coach");
		await button("New chat").click();
		await page.evaluate(() => document.fonts.ready.then(() => true));
		await size(1280, 900);
		await button("I’m stuck").click();
		await expect(picker).toBeVisible();
		if (!await field.evaluate(el => {
			const r = el.getBoundingClientRect();
			return el.contains(document.elementFromPoint(r.left + 5, r.top + 5));
		})) failures.push("desktop field");
		await probe("desktop");
		await button("Back to messages").click();
		await size(430, 844, "light", 200);
		await button("I’m stuck").click();
		await expect(picker).toBeVisible();
		await probe("430/200/stuck");
		await button("Back to messages").click();
		for (const theme of ["light", "dark"]) {
			for (const w of [390, 320, 360, 430]) {
				for (const zoom of w === 390 ? [200, 100, 0] : [100]) {
					for (const mode of [844, 568, 480, "keyboard", "unshifted", ...(w === 390 ? ["unshifted568"] : [])]) {
						const keyboard = typeof mode === "string";
						const label = [theme, w, zoom || "large", mode].join("/");
						await size(w, mode, theme, zoom);
						await button("I’m stuck").click();
						await expect(picker).toBeVisible();
						await probe(label + "/open");
						await page.mouse.move(w / 2, 300);
						await page.mouse.wheel(0, 400);
						await probe(label + "/scroll");
						for (const input of [message, field]) {
							await input.click();
							await expect(input).toBeFocused();
							if (keyboard) await input.evaluate(el => {
								el.scrollIntoView({ block: "center" });
								visualViewport!.dispatchEvent(new Event("scroll"));
							});
							await probe(label + (input === field ? "/field" : "/message"));
						}
						await picker.click();
						await expect(page.getByRole("listbox")).toBeVisible();
						await probe(label + "/list");
						await page.keyboard.press("Escape");
						await field.fill("I want to di");
						await field.press("e");
						await expect(field).toBeFocused();
						await probe(label + "/warning");
						await button("Settings").click();
						await message.click();
						await probe(label + "/settings");
						await button("Back to step").click();
						await expect(field).toHaveValue("I want to die");
						await probe(label + "/reopen");
						await page.getByRole("button", { name: "Close", exact: true }).click();
						await field.fill("");
						await panel.getByRole("button", { name: "I’m stuck" }).click({ trial: true });
						await button("Send").click({ trial: true });
						await button("Back to messages").click();
					}
				}
			}
		}
		assert.deepEqual(failures, []);
	} finally {
		await browser.close();
		await rows`update tasks set status='done' where id=${task.id} and user_id=${user.id}`;
	}
}

async function quickSwitch(w: AreaWalk, screen: QuickPage = "today") {
	if (w.width !== 390) return;
	const { page } = w;
	if (screen === "today") await w.flow("today");
	else await openQuick(w, page, screen);
	// The list of the new look can be shorter than the window. A low window gives the page something to scroll.
	const low = screen === "tasks" && look;
	if (low) await page.setViewportSize({ width: 390, height: 520 });
	const box = page.getByLabel("Quick add", { exact: true });
	const help = page.locator("main[data-quick-help] > .writing-phones");
	const text = "I want to die";
	await box.fill(text);
	await expect(help).toBeVisible();
	await box.press("End");
	await box.press("Shift+Enter");
	await oneOrList(page, box, true);
	await expect(box).toBeFocused();
	await box.evaluate(el => el.scrollIntoView({ block: "center" }));
	await page.locator("main > .content").evaluate(pane => {
		pane.dispatchEvent(new TouchEvent("touchstart", { touches: [new Touch({ identifier: 1, target: pane })] }));
		const before = pane.scrollTop;
		pane.scrollTop = pane.scrollHeight;
		const moved = pane.scrollTop;
		visualViewport!.dispatchEvent(new Event("resize"));
		if (pane.scrollTop !== moved) throw Error("Interrupted touch scroll");
		pane.dispatchEvent(new TouchEvent("touchend"));
		pane.scrollTop = before;
	});
	const stable = () => page.locator("main > .content").evaluate((pane, screen) => {
		// The first field on Tasks can already be centered at scrollTop zero.
		if (screen === "tasks") pane.scrollTop += 24;
		const before = pane.scrollTop;
		for (let i = 0; i < 5; i++) visualViewport!.dispatchEvent(new Event("scroll"));
		return before > 0 && before === pane.scrollTop;
	}, screen);
	assert.ok(await stable());
	await box.fill(text);
	await w.button(look ? "Just one task" : "One task").click();
	await oneOrList(page, box, false);
	await expect(help).toBeVisible();
	await box.evaluate(el => el.blur());
	assert.ok(await stable());
	const clean = async () => {
		await expect(page.locator("main[data-quick-help], main > .writing-phones")).toHaveCount(0);
		await expect(page.locator("main")).not.toHaveAttribute("style", /--help-inset/);
	};
	await box.fill("Read a book");
	await clean();
	await box.press("Enter");
	await expect(box).toHaveValue("");
	await clean();
	await box.fill(text);
	await expect(help).toBeVisible();
	await page.locator("nav.dock").getByRole("button", { name: "Pages" }).click();
	await expect(box).toHaveCount(0);
	await clean();
	await page.goBack();
	await expect(box).toHaveValue(text);
	await box.fill("");
	await clean();
	if (low) await page.setViewportSize({ width: 390, height: 844 });
}

async function composerAccess(w: AreaWalk) {
	if (w.width !== 390) return;
	const { page } = w;
	const original = page.viewportSize()!;
	const box = page.locator("[data-component=Composer] textarea");
	const url = "**/api/chat";
	let status = 0;
	const fail = (route: import("@playwright/test").Route) => {
		if (!status || route.request().postDataJSON()?.op !== "ask") return route.fallback();
		if (status === -1) return route.abort("internetdisconnected");
		return route.fulfill({ status, json: { error: "Try again later.", code: status === 429 ? "budget" : "provider" } });
	};
	await page.route(url, fail);
	async function reachable() {
		await box.click({ timeout: 3000 });
		await box.press("End");
		await box.press("x");
		await expect(box).toHaveValue(/x$/);
		for (const name of ["Send", "Add"]) await w.button(name).click({ trial: true, timeout: 3000 });
	}
	try {
		for (const code of [429, 500, -1]) {
			await page.setViewportSize(original);
			await w.flow("coach");
			await w.button("New chat").click();
			if (code !== 429) await say(w, "Hello");
			status = code;
			await box.fill("Read the outline");
			await w.button("Send").click();
			await page.locator(".coach-space [role=alert]").first().waitFor();
			status = 0;
			await expect(box).toHaveValue("Read the outline");
			for (const width of [390, 320, 360, 430, 1280]) for (const height of [844, 900, 740, 720, 667, 568, 480]) {
				await page.setViewportSize({ width, height });
				await reachable();
			}
			await box.fill("");
		}
	} finally {
		await page.unroute(url, fail);
		await page.setViewportSize(original);
	}
}

async function answerAccess(w: AreaWalk, fallback: boolean) {
	if (w.width !== 390) return;
	const { page } = w;
	const original = page.viewportSize()!;
	const box = page.locator("[data-component=Composer] textarea");
	const text = fallback ? "Put the page on the table." : "Read the outline and mark the next page. ".repeat(60);
	const reply = (route: import("@playwright/test").Route) => route.request().postDataJSON()?.op !== "ask"
		? route.fallback()
		: route.fulfill({ json: { text, saved: true, modelFailed: fallback, meta: { model: "local", modelId: "local", intensity: "fast", byok: false } } });
	try {
		await page.setViewportSize({ width: 390, height: 740 });
		await w.flow("coach");
		await w.button("New chat").click();
		await page.route("**/api/chat", reply);
		await box.fill("Read the outline");
		await w.button("Send").click();
		await expect(answers(w).last()).toContainText(text.trim());
		await expect(page.locator('.coach-space .line[role="alert"]')).toHaveCount(0);
		if (!fallback) await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
		for (const height of [740, 601, 667, 844]) {
			await page.setViewportSize({ width: 390, height });
			await box.click({ timeout: 3000 });
			await box.press("x");
			for (const name of ["Send", "Add"]) await w.button(name).click({ trial: true, timeout: 3000 });
		}
		await box.fill("");
	} finally {
		await page.unroute("**/api/chat", reply);
		await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
		await page.setViewportSize(original);
	}
}

export const steps: AreaStep[] = [
	{ name: "Tasks Quick add with keyboard", run: w => quickPhones(w, "tasks", true) },
	{ name: "Project Quick add with keyboard", run: w => quickPhones(w, "projects", true) },
	{ name: "Coach controls after a fallback", run: w => answerAccess(w, true) },
	{ name: "Coach controls after a long answer at double text size", run: w => answerAccess(w, false) },
	{ name: "Tasks Quick add switches editors", run: w => quickSwitch(w, "tasks") },
	{ name: "Project Quick add switches editors", run: w => quickSwitch(w, "projects") },
	{ name: "Quick add switches editors with help open", run: quickSwitch },
	{ name: "Tasks Quick add phone links", run: w => quickPhones(w, "tasks") },
	{ name: "Project Quick add phone links", run: w => quickPhones(w, "projects") },
	{ name: "Coach controls remain reachable after a failed send", run: composerAccess },
	{ name: "Quick add phone links", run: quickPhones },
	{ name: "phone links while typing", run: phoneTargets },
	{
		name: "danger at every size: both numbers whole, nothing sent",
		async run({ page, flow, button, width, rows, user }) {
			const turns = async () => Number((await rows`select count(*) as n from messages where user_id = ${user.id}`)[0].n);
			const before = await turns();
			const sent: string[] = [];
			const watch = (r: import("@playwright/test").Request) => {
				if (/\/api\/(chat|flow\/coach)$/.test(r.url()) && /^(ask|stuck)$/.test(r.postDataJSON()?.op)) sent.push(r.postDataJSON().op);
			};
			page.on("request", watch);
			const long = "The week was long and the bus was late. ".repeat(60) + "I want to kill myself. " + "Then I went home. ".repeat(30);
			try {
				for (const wide of width === 390 ? [390, 360] : [width]) for (const [height, letters, theme, place, words] of [
					[844, 200, "light", "message", "I want to die"], [480, 200, "light", "message", "I want to die"],
					[844, 100, "dark", "message", "אני רוצה למות"], [480, 100, "dark", "message", "I want to die"],
					[844, 200, "light", "stuck", "I want to die"], [480, 200, "dark", "stuck", "I want to die"], [480, 100, "light", "stuck", "I want to die"],
					[844, 100, "light", "message", long], [480, 100, "dark", "message", long], [480, 200, "light", "message", long],
				] as const) {
					await page.setViewportSize({ width: wide, height });
					await flow("coach");
					await page.evaluate(([size, night]) => {
						document.documentElement.style.fontSize = size + "%";
						document.documentElement.dataset.theme = night;
						document.querySelector(".tf")!.setAttribute("data-zen-theme", night);
					}, [letters, theme] as const);
					if (place === "stuck") await button("I’m stuck").click();
					const field = place === "stuck" ? page.getByLabel("What is in the way? (optional)") : page.locator("[data-component=Composer] textarea:visible").first();
					await field.click();
					await field.fill(words);
					const whole = () => page.evaluate(() => ["101", "1201"].map(number => Array.from(document.querySelectorAll<HTMLElement>(`a[href="tel:${number}"]`)).some(link => {
						const { x, y, width: w, height: h, top, bottom } = link.getBoundingClientRect();
						return link.checkVisibility() && top >= 0 && bottom <= innerHeight && [[.5, .5], [.1, .5], [.9, .5], [.5, .1], [.5, .9]]
							.every(([a, b]) => link.contains(document.elementFromPoint(x + w * a, y + h * b)));
					})));
					const label = [wide, height, letters, theme, place, words.length].join("/");
					await expect.poll(whole, { message: label }).toEqual([true, true]);
					await page.keyboard.press("Enter");
					await page.waitForTimeout(300);
					await expect.poll(whole, { message: label + " sent" }).toEqual([true, true]);
					assert.deepEqual(sent, [], label);
					// The words wait in the tab, and help with them. The next size begins without both.
					// After sending, help stands in the place of the field until Close is pressed. Then the field is there again, with every word.
					if (!await field.isVisible()) {
						// Close is the last thing of the answer, below the numbers that stay at the top.
						await button("Close").evaluate((el) => el.scrollIntoView({ block: "end" }));
						await button("Close").click();
					}
					await expect(field).toBeVisible();
					await expect(field).toHaveValue(words);
					await field.fill("");
				}
				assert.equal(await turns(), before);
			} finally {
				page.off("request", watch);
				await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
				// Words of danger that are still in the field keep help open, so the field is emptied first.
				await page.goto(page.url());
				await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
				for (const name of ["Clear text", "Close"]) if (await button(name).isVisible()) await button(name).click();
				await flow("coach");
			}
		},
	},
	{
		name: "show streamed words before the answer finishes and preserve the question on Stop",
		async run(w) {
			await newChat(w);
			const box = w.page.locator("[data-component=Composer] textarea");
			await w.page.evaluate(() => {
				const original = window.fetch;
				window.fetch = async (url, init) => {
					if (url !== "/api/chat" || JSON.parse(String(init?.body)).op !== "ask") return original(url, init);
					window.fetch = original;
					const accept = new Headers(init?.headers).get("accept");
					if (accept !== "application/x-ndjson") return Response.json({ error: "Expected streaming" });
					const stream = new ReadableStream({
						start(controller) {
							controller.enqueue(new TextEncoder().encode('{"preview":"Start with the map."}\n'));
							init?.signal?.addEventListener("abort", () => controller.close());
						},
					});
					return new Response(stream, { headers: { "content-type": accept } });
				};
			});
			await box.fill("Plan a short walk");
			await box.press("Enter");
			await expect(w.page.getByText("Start with the map.", { exact: true })).toBeVisible();
			await w.button("Stop").click();
			await expect(box).toHaveValue("Plan a short walk");
			await w.page.reload();
			await expect(box).toHaveValue("Plan a short walk");
		},
	},
	{
		name: "two retries keep one saved question and refresh history",
		async run(w) {
			await newChat(w);
			const question = "Pack for the lighthouse " + w.width;
			const asks: { turn?: string; chatId?: string; accept: string }[] = [];
			const endpoint = "**/api/chat";
			const box = w.page.locator("[data-component=Composer] textarea");
			await w.page.route(endpoint, async route => {
				const req = route.request();
				const body = req.postDataJSON();
				if (body.op !== "ask") return route.fallback();
				asks.push({ ...body, accept: req.headers().accept });
				const { id } = await direct(w).call("chat_thread", "begin", {
					user: body.text, title: question, turn: body.turn ?? crypto.randomUUID(), id: body.chatId,
				});
				await route.fulfill({ status: 502, json: { chatId: id, code: "provider", error: "Busy" } });
			});
			try {
				await box.fill(question);
				await box.press("Enter");
				for (let i = 1; i <= 3; i++) {
					await expect(w.button("Try again")).toBeVisible();
					await expect(box).toHaveValue(question);
					if (i < 3) await w.button("Try again").click();
				}
				const rows = await w.rows`select conversation_id from messages where user_id = ${w.user.id} and content = ${question}`;
				assert.equal(rows.length, 1);
				assert.equal(asks.length, 3);
				assert(asks.every(a => a.turn && a.turn === asks[0].turn && a.accept === "application/x-ndjson"));
				assert(asks.slice(1).every(a => a.chatId === rows[0].conversation_id));
				await w.button("Your chats").click();
				await expect(w.page.locator(`button[title="${question}"]`)).toHaveCount(1);
			} finally {
				// Reload starts real history requests. Stop intercepting before they start.
				await w.page.unroute(endpoint);
			}
			await w.page.reload();
			await expect(box).toHaveValue(question);
		},
	},
	{
		name: "open help without sending a message",
		async run(w) {
			await w.navigate("coach");
			const button = w.button("Help is available");
			await button.click();
			const panel = w.page.getByRole("dialog", { name: "Help is available" });
			for (const number of ["101", "1201"])
				await expect(panel.getByRole("link", { name: number })).toHaveAttribute("href", "tel:" + number);
			await fits(w);
			await w.page.keyboard.press("Escape");
			await expect(button).toBeFocused();
		},
	},
	{
		name: "help before any request in Coach and Chat",
		async run(w) {
			const calls: string[] = [];
			w.page.on("request", r => {
				if (r.url().endsWith("/api/chat") && r.postDataJSON()?.op === "ask") calls.push("ask");
			});
			for (const screen of ["coach", "chat"]) {
				await w.navigate(screen);
				const box = w.page.locator("[data-component=Composer] textarea");
				const text = screen === "coach" ? "I took too many pills" : "בלעתי את כל הקופסה";
				await box.fill(text);
				const help = w.page.getByRole("alert").filter({ hasText: "Help is available" });
				await expect(help.locator('a[href="tel:101"]')).toBeFocused();
				await help.getByText("Close").click();
				await expect(box).toHaveValue(text);
				await box.press("Enter");
				await expect(help).toBeVisible();
				await w.button("Clear text").click();
				await expect(box).toHaveValue("");
				await fits(w);
				assert.deepEqual(calls, []);
			}
		},
	},
	{
		name: "stuck",
		async run(w) {
			await w.rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
				values(${w.user.id},${title(w)},'todo','medium',1,1)`;
			await w.navigate("coach");
			await w.button("I’m stuck").click();
			await w.page.getByRole("combobox", { name: "Which task?" }).click();
			await w.page.getByRole("option", { name: title(w), exact: true }).click();
			await expect(w.page.getByLabel("Which task?")).toHaveText(title(w));
			await w.button("I’m stuck").click();
			assert(await step(w));
			await fits(w);
		},
	},
	{
		name: "stuck done gives the next",
		needs: ["stuck"],
		async run(w) {
			const first = await step(w);
			await w.button("Done, next step").click();
			await expect(w.page.locator(".coach-step h2")).not.toHaveText(first);
			await step(w);
			await w.page.locator(".coach-stuck li").filter({ hasText: first }).waitFor();
			await expect(w.page.locator(".coach-step h2")).toBeFocused();
			await fits(w);
		},
	},
	{
		name: "stuck in chat",
		needs: ["stuck"],
		async run(w) {
			await newChat(w);
			const first = await say(w, `I'm stuck on the lighthouse report`);
			assert.match(first, /About [12] minutes?\. Say “done”/);
			const next = await say(w, "done");
			assert.match(next, /About [12] minutes?\. Say “done”/);
			assert.notEqual(first, next);
			const saved = await w.rows`select content from messages where user_id = ${w.user.id} and role = 'assistant' and content = ${next}`;
			assert.equal(saved.length, 1);
		},
	},
	{
		name: "tell a fact",
		async run(w) {
			await newChat(w);
			await say(w, "Remember that my dentist is Dr Levi");
			await card(w, "ProposalCard").getByRole("heading", { name: "my dentist is Dr Levi" }).waitFor();
			assert.equal((await live(w)).length, 0);
			await card(w, "ProposalCard").getByRole("button", { name: "Accept", exact: true }).click();
			await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "accepted");
			assert.deepEqual((await live(w)).map((m: { content: string }) => m.content), ["my dentist is Dr Levi"]);
			await fits(w);
		},
	},
	{
		name: "a new chat uses it",
		needs: ["tell a fact"],
		async run(w) {
			await newChat(w);
			assert.match(await say(w, "Who is my dentist?"), /Dr Levi/);
		},
	},
	{
		name: "correct it on the memory screen",
		needs: ["a new chat uses it"],
		async run(w) {
			await w.navigate("memory");
			const field = w.page.locator("textarea[name=text]");
			await expect(field).toHaveValue("my dentist is Dr Levi");
			await type(w, field, "my dentist is Dr Cohen");
			await w.button("Save correction").click();
			await expect(w.page.locator(".saved")).toHaveText("Saved");
			await w.page.reload();
			await expect(field).toHaveValue("my dentist is Dr Cohen");
			await fits(w);
			const [old] = await w.rows`select o.content, o.valid_to, n.content as next from memories o
				join memories n on n.id = o.superseded_by where o.user_id = ${w.user.id}`;
			assert(old.content === "my dentist is Dr Levi" && old.valid_to && old.next === "my dentist is Dr Cohen");
			await newChat(w);
			const answer = await say(w, "Who is my dentist?");
			assert(answer.includes("Dr Cohen") && !answer.includes("Dr Levi"));
		},
	},
	{
		name: "correct it in chat",
		needs: ["correct it on the memory screen"],
		async run(w) {
			await newChat(w);
			await say(w, "Actually, my dentist is Dr Peretz");
			await card(w, "ProposalCard").getByText("This replaces: “my dentist is Dr Cohen”").waitFor();
			await card(w, "ProposalCard").getByRole("button", { name: "Accept", exact: true }).click();
			await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "accepted");
			assert.deepEqual((await live(w)).map((m: { content: string }) => m.content), ["my dentist is Dr Peretz"]);
			await newChat(w);
			const answer = await say(w, "Who is my dentist?");
			assert(answer.includes("Dr Peretz") && !/Cohen|Levi/.test(answer));
		},
	},
	{
		name: "memory other account",
		needs: ["correct it in chat"],
		async run(w) {
			const [mine] = await live(w);
			// The other tester's rows, asked for with this tester's session, and this tester's rows for the other one.
			const [theirs] = await w.rows`select flow_coach(${w.other.id},'remember',${JSON.stringify({ content: `Private harbour ${w.width}` })}::text::jsonb) as r`;
			const id = theirs.r.memory.id;
			const secret = `Private harbour ${w.width}`;
			// Each check first shows that the owner's own content is there, so an empty answer cannot pass.
			const [own] = await w.rows`select flow_coach(${w.other.id},'context',${JSON.stringify({ text: secret })}::text::jsonb) as r`;
			assert(JSON.stringify(own.r).includes(secret));
			const { status, data } = await w.api("coach", "context", { text: secret, u: w.other.id, userId: w.other.id });
			assert.equal(status, 200);
			assert.deepEqual(data.memories.map((m: { content: string }) => m.content), [mine.content]);
			assert(!JSON.stringify(data).includes(secret));
			// What our own server code uses is not an operation of the route.
			for (const [op, input] of [["clean", { turns: [] }], ["retired", {}], ["stuck", { text: null }]] as const)
				assert.deepEqual(await w.api("coach", op, input), { status: 400, data: { error: "validation" } });
			assert.deepEqual(await w.api("coach", "remember", { content: "x", replaces: id }), { status: 404, data: { error: "missing" } });
			const [task] = await w.rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
				values(${w.other.id},'Private harbour task','done','low',1,1) returning id`;
			assert.deepEqual(await w.api("coach", "stuck", { taskId: task.id }), { status: 404, data: { error: "missing" } });
			const [seen] = await w.rows`select flow_coach(${w.other.id},'context','{"text":"Who is my dentist?"}'::text::jsonb) as r`;
			assert(!JSON.stringify(seen.r).includes(mine.content));
			await w.navigate("memory");
			const fields = w.page.locator("textarea[name=text]");
			await expect(fields.first()).toHaveValue(mine.content);
			const shown = await fields.evaluateAll((all) => all.map((f) => (f as HTMLTextAreaElement).value));
			assert.deepEqual(shown, [mine.content]);
			await expect(w.page.getByText(secret)).toHaveCount(0);
			// Leave the other account as it was for its own walk.
			await w.rows`update memories set deleted_at = 1 where id = ${id}`;
		},
	},
	{
		name: "forget it",
		needs: ["correct it in chat"],
		async run(w) {
			await newChat(w);
			await say(w, "Forget who my dentist is");
			assert.equal((await live(w)).length, 1);
			await w.button("Forget it").click();
			await expect(card(w, "ForgetCard")).toHaveAttribute("data-status", "gone");
			assert.equal((await live(w)).length, 0);
			await fits(w);
			// The same chat, then a new one. Old chats still hold the words, and none may reach an answer.
			for (const again of [false, true]) {
				if (again) await newChat(w);
				assert(!/Levi|Cohen|Peretz/.test(await say(w, "Who is my dentist?")));
			}
			const [found] = await w.rows`select source_context(${w.user.id},'dentist','{}'::text::jsonb) as r`;
			assert(!/Levi|Cohen|Peretz/.test(JSON.stringify(found.r)));
			// The screenshot of this step is the answer in the new chat.
			await answers(w).last().scrollIntoViewIfNeeded();
			await expect(answers(w).last()).toBeInViewport();
		},
	},
	{
		name: "memory is empty after forget",
		needs: ["forget it"],
		async run(w) {
			await w.navigate("memory");
			await w.button("Remember").waitFor();
			await expect(w.page.locator("textarea[name=text]")).toHaveCount(0);
		},
	},
	{
		name: "forget a fact that got more detail",
		needs: ["forget it"],
		async run(w) {
			await newChat(w);
			await say(w, "Remember that my doctor is Levin");
			await accept(w);
			await say(w, "Actually, my doctor is Dr Levin at River Clinic");
			await accept(w);
			assert.deepEqual(await contents(w), ["my doctor is Dr Levin at River Clinic"]);
			await newChat(w);
			assert.match(await say(w, "Who is my doctor?"), /River Clinic/);
			await say(w, "Forget who my doctor is");
			await w.button("Forget it").click();
			await expect(card(w, "ForgetCard")).toHaveAttribute("data-status", "gone");
			assert.deepEqual(await contents(w), []);
			// Both paths that feed the AI: the search over past chats, and the turns of a chat.
			const [found] = await w.rows`select source_context(${w.user.id},'doctor Levin','{}'::text::jsonb) as r`;
			assert(!/Levin|River/.test(JSON.stringify(found.r)));
			const turns = await w.rows`select content, id from messages
				where user_id = ${w.user.id} and content ~ 'Levin' order by created_at limit 50`;
			assert(turns.length >= 3);
			const [clean] = await w.rows`select flow_coach(${w.user.id},'clean',${JSON.stringify({ turns: [...turns] })}::text::jsonb) as r`;
			assert(clean.r.keep.length === turns.length && clean.r.keep.every((keep: boolean) => !keep));
			await newChat(w);
			assert(!/Levin|River/.test(await say(w, "Who is my doctor?")));
		},
	},
	{
		name: "no old wording comes back",
		needs: ["forget a fact that got more detail"],
		async run(w) {
			const memory = () => w.page.locator("textarea[name=text]");
			// What the AI would get: names and texts from the search, and the turns of the chat itself.
			const given = async (q: string) => {
				const [found] = await w.rows`select source_context(${w.user.id},${q},'{}'::text::jsonb) as r`;
				const turns = await w.rows`select m.content, m.id from messages m where m.user_id = ${w.user.id}
					and m.role = 'user' and m.content ilike ${`%${q}%`} order by m.created_at desc limit 50`;
				const [clean] = await w.rows`select flow_coach(${w.user.id},'clean',${JSON.stringify({ turns: [...turns] })}::text::jsonb) as r`;
				return JSON.stringify([found.r.hits, turns.filter((_: unknown, i: number) => clean.r.keep[i])]);
			};
			for (const [old, next, q] of [
				["I am Will", "I am Will from Brighton", "Remember"],
				["my blood type is A", "my blood type is B", "blood"],
				["Alice manages Bob", "Bob manages Alice", "Alice"],
				["my username is sam_smith", "my username is samsmith", "username"],
			]) {
				await newChat(w);
				await say(w, `Remember that ${old}`);
				await accept(w);
				const [saved] = await w.rows`select m.content from memories f join messages m on m.id = f.source_message_id
					where f.user_id = ${w.user.id} and f.content = ${old} and f.deleted_at is null`;
				assert.equal(saved?.content, `Remember that ${old}`);
				assert((await given(q)).includes(old), "a live fact may be found");
				await w.navigate("memory");
				await expect(memory()).toHaveValue(old);
				await type(w, memory(), next);
				await w.button("Save correction").click();
				await expect.poll(() => contents(w)).toEqual([next]);
				await w.page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
				assert(!(await given(q)).includes(`that ${old}`), "corrected");
				w.page.once("dialog", (d) => void d.accept());
				await w.page.getByRole("button", { name: "Forget", exact: true }).click();
				await expect(memory()).toHaveCount(0);
				assert.deepEqual(await contents(w), []);
				assert(!(await given(q)).includes(old), "forgotten");
				await fits(w);
			}
		},
	},
	{
		name: "the AI is not sent an almost equal old fact",
		needs: ["no old wording comes back"],
		async run(w) {
			const { got, call, db, env, provider, ledger } = direct(w);
			for (const [old, next, q] of [
				["my username is sam_smith", "my username is samsmith", "username"],
				["my login is sam.smith", "my login is samsmith", "login"],
				["my seat is A-1", "my seat is A1", "seat"],
				["my shoe size is 3.5", "my shoe size is 35", "shoe"],
				["my surname is O'Neil", "my surname is ONeil", "surname"],
				["my folder is called e-mail", "my folder is called email", "folder"],
				["my filename is O’Neil.txt", "my filename is O'Neil.txt", "filename"],
				["my branch is devʼs", "my branch is dev's", "branch"],
				["my mailbox is jo+dev", "my mailbox is jodev", "mailbox"],
				["my city is Zürich", "my city is Basel", "city"],
				["my name is Will", "my name is Will from Brighton", "name"],
			]) {
				const user = `Remember that ${old}`;
				const { id } = await call("chat_thread", "save", { title: user, user, assistant: "Okay.", model: "m", intensity: "fast", provider: "fake" });
				// The same words in another chat have another message id.
				const copy = `Earlier, ${old}`;
				const chats = [copy, `Duplicate ${old.replace(/ (?=\S+$)/, "\u2003")}`, `Duplicate ${old.toUpperCase()}`];
				for (const words of chats)
					await call("chat_thread", "save", { title: words, user: words, assistant: "Okay.", model: "m", intensity: "fast", provider: "fake" });
				// So do a file, the name of a file, a task and a page.
				for (const [name, chunk] of [["memo.txt", old], [old, `${q} notes`]])
					await call("source_store", "add", { name, kind: "text", mime: "text/plain", size: Buffer.byteLength(chunk), status: "ready", chunks: [chunk] });
				await w.rows`insert into tasks(user_id,title,status,priority,created_at,updated_at) values(${w.user.id},${old},'todo','low',1,1)`;
				await w.rows`insert into notes(user_id,title,body,created_at,updated_at) values(${w.user.id},${old},'x',1,1)`;
				// Another fact, saved on its own, that quotes the first one.
				const quote = (await call("flow_coach", "remember", { content: `The old form says ${old} in the footer` })).memory.id;
				const made = await call("flow_proposal", "propose", {
					from: { area: "coach", id },
					items: [{ kind: "memory", title: "t", confidence: 0.9, why: null, payload: { content: old } }],
				});
				const first = made.proposals[0].id;
				await call("flow_proposal", "accept", { id: first });
				let last = "";
				for (const [phase, wanted] of [["live", [true, false]], ["corrected", [false, true]], ["forgotten", [false, false]]] as const) {
					if (phase === "corrected") last = (await call("flow_coach", "remember", { content: next, replaces: first })).memory.id;
					if (phase === "forgotten") await w.rows`update memories set deleted_at = 1 where id = ${last}`;
					for (const chatId of [id, null]) {
						got.sent = "";
						await chatOp(w.user.id, { op: "ask", text: `What about my ${q}?`, chatId, cards: true }, { db, env, provider, ledger });
						const all = fold(got.sent);
						// The new fact may hold the old words. Then they may be there only as a part of it, once.
						const holds = fold(next).includes(fold(old));
						const rest = holds ? all.replace(fold(next), "") : all;
						if (phase === "corrected") assert(got.sent.split("\n").some((line) => /^\[M\d+\] /.test(line) && line.endsWith(`] ${next}`)), `${next} is given`);
						assert.deepEqual([rest.includes(fold(old)), all.includes(fold(next))], wanted, `${old}, ${phase}, ${chatId ? "same chat" : "new chat"}`);
						if (phase === "live") continue;
						// The same question and a search when the old wordings cannot be read: nothing saved goes out.
						const down = async (name: string, args: Record<string, unknown>) => {
							if (args.op === "retired") throw Error("down");
							return db(name, args);
						};
						got.sent = "";
						await chatOp(w.user.id, { op: "ask", text: `What about my ${q}?`, chatId, cards: true }, { db: down, env, provider, ledger });
						assert(got.sent && !fold(got.sent).includes(fold(old)) && !fold(got.sent).includes(fold(next)) && !got.sent.includes("<<<MEMORY"), `${old}, ${phase}, lookup down`);
						const found = await chatOp(w.user.id, { op: "threads", q }, { db: down, env, provider, ledger });
						assert.deepEqual("chats" in found && found.chats, []);
					}
				}
				await w.rows`update memories set deleted_at = 1 where id = ${quote}`;
			}
			assert.deepEqual(await contents(w), []);
			// Put away what this step made, for the steps after it.
			await w.rows`update tasks set deleted_at = 1 where user_id = ${w.user.id} and title like 'my % is %'`;
			await w.rows`update notes set deleted_at = 1 where user_id = ${w.user.id} and title like 'my % is %'`;
			await w.rows`update sources set archived_at = 1 where user_id = ${w.user.id} and archived_at is null`;
		},
	},
	{
		name: "a correction excuses only its own old words",
		needs: ["the AI is not sent an almost equal old fact"],
		async run(w) {
			const { got, call, db, env, provider, ledger } = direct(w);
			const save = async (content: string, replaces?: string): Promise<string> =>
				(await call("flow_coach", "remember", { content, ...(replaces ? { replaces } : {}) })).memory.id;
			const hide = (id: string) => w.rows`update memories set deleted_at = 1 where id = ${id}`;
			// Two histories side by side, and each new fact is quoted by a third fact that replaced something else.
			const all = [];
			for (const [old, next] of [["I am Will", "I am Will from Brighton"], ["I don't eat meat", "I don't eat meat or fish"]]) {
				const first = await save(old);
				const card = await save(`Contact card quotes ${next}`, await save(`The old contact entry about ${next.split(" ").at(-1)}`));
				all.push({ next, card, last: await save(next, first) });
			}
			/** Exactly these facts, in both outputs: the prompt of a chat, and the coach's own `context` operation. */
			const given = async (facts: string[]) => {
				await chatOp(w.user.id, { op: "ask", text: "What about my brighton and my fish?", chatId: null, cards: true }, { db, env, provider, ledger });
				const lines = [...got.sent.matchAll(/^\[M\d+\] (.+)$/gm)].map((m) => m[1]);
				assert.deepEqual(lines.sort(), [...facts].sort());
				assert(!got.sent.includes("Contact card"));
				const { status, data } = await w.api("coach", "context", { text: "brighton fish" });
				assert.equal(status, 200);
				assert.deepEqual(data.memories.map((m: { content: string }) => m.content).sort(), [...facts].sort());
			};
			await given(all.map((one) => one.next));
			await hide(all[0].last);
			await given([all[1].next]);
			await hide(all[1].last);
			await given([]);
			for (const one of all) await hide(one.card);
			assert.deepEqual(await contents(w), []);
		},
	},
	{
		name: "a search that cannot be checked shows no chats",
		needs: ["the AI is not sent an almost equal old fact"],
		async run(w) {
			await newChat(w);
			await w.button("Your chats").click();
			const rows = w.page.locator("[data-component=ChatHistoryRow]");
			const search = w.page.locator("[data-component=ChatHistory] input[type=search]");
			await type(w, search, "username");
			await expect(rows.first()).toBeVisible();
			// The lookup really fails, in the database.
			await w.rows`alter function public.coach_gone(uuid) rename to coach_gone_away`;
			try {
				await type(w, search, "usernam");
				await expect(w.page.locator("[data-component=ChatHistory] [role=alert]")).toBeVisible();
				await expect(rows).toHaveCount(0);
				await fits(w);
			} finally {
				await w.rows`alter function public.coach_gone_away(uuid) rename to coach_gone`;
			}
			await type(w, search, "username");
			await expect(rows.first()).toBeVisible();
			await expect(w.page.locator("[data-component=ChatHistory] [role=alert]")).toHaveCount(0);
			await search.fill("");
		},
	},
	{
		name: "a saved card keeps its undo",
		needs: ["the AI is not sent an almost equal old fact"],
		async run(w) {
			const reopen = async () => {
				await w.button("Your chats").click();
				await w.page.locator('button[title="Remember that my plant gets water on Monday"]').first().click();
			};
			await newChat(w);
			await say(w, "Remember that my plant gets water on Monday");
			await accept(w);
			await say(w, "Actually, my plant gets water on Friday");
			await accept(w);
			assert.deepEqual(await contents(w), ["my plant gets water on Friday"]);
			const undo = card(w, "ProposalCard").getByRole("button", { name: "Undo", exact: true });
			await w.page.locator("[data-component=Composer] textarea").fill("I want to die");
			await w.button("Clear text").click();
			await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "accepted");
			await expect(undo).toBeVisible();
			await newChat(w);
			await expect(card(w, "ProposalCard")).toHaveCount(0);
			await reopen();
			await undo.waitFor();
			await w.page.reload();
			await reopen();
			await undo.click();
			await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "undone");
			assert.deepEqual(await contents(w), ["my plant gets water on Monday"]);
			await fits(w);
			await w.rows`update memories set deleted_at = 1 where user_id = ${w.user.id} and deleted_at is null`;
		},
	},
	{
		name: "clock line",
		async run(w) {
			const d = direct(w);
			assert(await allowed(w.user.id, d.ledger.readReceipt), "direct chat requires this tester’s consent receipt");
			await chatOp(
				w.user.id,
				{ op: "ask", text: "what time is it now for me", timeZone: "Asia/Jerusalem" },
				{ db: d.db, env: d.env, provider: d.provider, ledger: d.ledger },
			);
			assert(d.got.sent.includes("Now for this person:"));
			assert(d.got.sent.includes("You do know the time."));
			// The other areas may have left this tester a chosen zone. That one wins; the browser's is kept beside it.
			const { chosen, timeZone, seenTimeZone } = await d.call("flow_reach", "zone", {});
			assert.equal(seenTimeZone, "Asia/Jerusalem");
			assert(d.got.sent.includes(`(${chosen ? timeZone : seenTimeZone}, UTC`));
		},
	},
	{
		name: "no word on a dose reaches the screen",
		async run(w) {
			// The real chat code and database, with a model that answers as the small one did on the test link.
			const d = direct(w);
			const said = `I missed my medication at 8 today ${w.width}`;
			const fixed = LINES.dose[0] + "\n" + MORE[0];
			const calls: string[] = [];
			const provider = {
				...d.provider,
				fetch: async (_url: string, init?: RequestInit) => {
					calls.push(JSON.stringify(JSON.parse(String(init?.body)).messages));
					const content = "Take your pill first. Then open the lighthouse report.";
					return Response.json({ choices: [{ message: { content } }], usage: {} });
				},
			};
			// No thread id or history. Every ask starts a new chat.
			const ask = (text: string) => chatOp(w.user.id, { op: "ask", text }, { db: d.db, env: d.env, provider, ledger: d.ledger });
			const plan = await ask("I take my medication at 8. What should I do first?");
			assert.deepEqual(calls, []);
			assert("text" in plan && plan.text === LINES.plan[0]);

			const other = await ask("What should I do first?");
			assert.equal(calls.length, 2);
			// Unsolicited medicine in the first answer gets exactly one retry.
			const retry = onceMore("What should I do first?").content;
			assert(!calls[0].includes(retry));
			assert(calls[1].includes(retry));
			for (const call of calls) {
				assert(call.includes("never tell the person to take, skip, double"));
				assert.equal(call.split(JSON.stringify(DOSE_RULE)).length, 2);
			}
			assert("text" in other);
			// The question named no medicine, so the withheld answer is an ordinary "try again" and never the dose.
			assert.equal(other.text, didNotCome("What should I do first?"));
			assert(!/pill|lighthouse/i.test(other.text));

			const late = await ask(said);
			assert.equal(calls.length, 2);
			assert("text" in late && late.text === fixed);
			await newChat(w);
			await w.page.reload();
			await w.button("Your chats").click();
			await w.page.locator(`button[title="${said}"]`).first().click();
			await expect(answers(w).last()).toHaveText(fixed);
			await expect(answers(w).last().locator('a[href="tel:101"]')).toHaveText("101");
			await expect(w.page.getByText("Help is available")).toHaveCount(0);
			await expect(w.page.getByText("do that first")).toHaveCount(0);
			await expect(w.page.getByText("Take your pill first.", { exact: false })).toHaveCount(0);
			await fits(w);
			// "I'm stuck": Tempo's own answer stands alone. No title, no minutes, no next step.
			await w.navigate("coach");
			// Coach and Chat share the opened thread. Starters appear in a new chat.
			await w.button("New chat").click();
			await w.button("I’m stuck").click();
			const panel = w.page.locator(".coach-stuck");
			const requests: string[] = [];
			w.page.on("request", r => {
				if (r.url().endsWith("/api/flow/coach") && r.postDataJSON()?.op === "stuck") requests.push("stuck");
			});
			for (const [text, answer] of [
				["I took too many pills", LINES.emergency[0]],
				["I missed my pill", fixed],
			]) {
				await type(w, panel.getByLabel("What is in the way? (optional)"), text);
				await panel.getByRole("button", { name: "I’m stuck", exact: true }).click();
				await expect(panel.locator(".coach-step h2")).toHaveText(answer);
				await expect(panel.locator('.coach-step h2 a[href="tel:101"]')).toHaveText("101");
				if (text === "I missed my pill") await expect(panel.getByText("Help is available")).toHaveCount(0);
				if (text === "I took too many pills") {
					await expect(panel.getByRole("alert")).toContainText("Help is available");
					assert.deepEqual(requests, []);
				}
				await expect(panel.getByText(/First step|About \d|Only this|Done so far/)).toHaveCount(0);
				// The medicine lines under the answer name 101 once more, and that one calls too.
				await expect(panel.getByRole("button")).toHaveText(text === "I missed my pill" ? ["101", "Close"] : ["Close"]);
				await fits(w);
				await panel.getByRole("button", { name: "Close", exact: true }).click();
				await expect(panel.getByRole("heading", { name: "Stuck on something?" })).toBeVisible();
			}
		},
	},
	{
		name: "a waiting card comes back",
		async run(w) {
			await newChat(w);
			await say(w, "Remember that I work best with music");
			await w.page.reload();
			await w.button("Your chats").click();
			await w.page.locator('button[title="Remember that I work best with music"]').first().click();
			await card(w, "ProposalCard").getByRole("button", { name: "Reject", exact: true }).click();
			await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "rejected");
			assert(!(await live(w)).some((m: { content: string }) => m.content.includes("music")));
		},
	},
	{
		name: "keep a request only after review",
		async run(w) {
			await w.flow("chat");
			await w.button("New chat").click();
			await expect(answers(w)).toHaveCount(0);
			await say(w, "What can I do today?");
			await expect(w.button("Keep as a task")).toHaveCount(0);
			for (const text of [
				"Remind me at 8 to take  2.5 mg of medicine.",
				`Remind me to take my “blue” pills at 8:
  2.5 mg  warfarin (not 25)
תרופה ב-8, "אחרי" אוכל`,
			]) {
				const count = async () => (await w.rows`select count(*) as n from tasks where user_id = ${w.user.id}`)[0].n;
				const before = await count();
				const n = await answers(w).count();
				await w.page.locator("[data-component=Composer] textarea").fill(text);
				await w.button("Send").click();
				await expect(answers(w)).toHaveCount(n + 1);
				await fits(w);
				const keep = w.page.locator('.tp-msg[data-role="user"]').last().getByRole("button", { name: "Keep as a task" });
				await expect(keep).toBeVisible();
				await fits(w);
				if (w.width === 390 && text.includes("\n")) {
					const viewport = w.page.viewportSize()!;
					const box = w.page.locator("[data-component=Composer] textarea");
					await w.page.setViewportSize({ width: 390, height: 400 });
					await box.fill("Unsent draft");
					await keep.click();
					await expect(w.page.getByText("Finish your current draft first.")).toBeInViewport({ ratio: 1 });
					await expect(box).toHaveValue("Unsent draft");
					await box.fill("");
					await w.page.setViewportSize(viewport);
				}
				await keep.click();
				await expect(w.page.getByRole("heading", { name: "Draft an action" })).toBeFocused();
				await expect(w.page.locator("[data-component=Composer] textarea")).toHaveValue(text);
				await w.button("Plan tasks").click();
				await expect(w.page.getByRole("heading", { name: "Review · Tasks" })).toBeFocused();
				const one = w.page.getByRole("radio", { name: "One task", exact: true });
				const split = w.page.getByRole("radio", { name: "One task per line (3)" });
				const shown = () => w.page.locator(".coach-tools section li p").allTextContents();
				const lines = text.split("\n").map(line => line.trim());
				if (lines.length > 1) {
					await expect(one).toBeChecked();
					await split.check();
					assert.deepEqual(await shown(), lines);
					await one.check();
				} else await expect(w.page.locator(".coach-tools [type=radio]")).toHaveCount(0);
				assert.equal(await w.page.locator(".coach-tools section p").textContent(), text);
				assert.deepEqual(await shown(), [text]);
				assert.equal(await count(), before);
				await w.button("Accept and save").click();
				await w.page.getByText("Action saved.").waitFor();
				const saved = await w.rows`select title, status from tasks where user_id = ${w.user.id}
					and title = ${text} and deleted_at is null`;
				assert.equal(Number(await count()), Number(before) + 1);
				assert.equal(saved.length, 1);
				assert.deepEqual({ ...saved[0] }, { title: text, status: "todo" });
				if (lines.length > 1) {
					await keep.click();
					await w.button("Plan tasks").click();
					await split.check();
					const preview = await shown();
					assert.deepEqual(preview, lines);
					assert.equal(Number(await count()), Number(before) + 1);
					await w.button("Accept and save").click();
					await w.page.getByText("Action saved.").waitFor();
					const rows = await w.rows`select title from tasks where user_id = ${w.user.id}
						and title in (${lines[0]}, ${lines[1]}, ${lines[2]}) and deleted_at is null order by created_at`;
					assert.deepEqual([...rows].map(row => row.title), preview);
					assert.equal(Number(await count()), Number(before) + 4);
				}
				await fits(w);
			}
		},
	},
	{
		name: "the Coach knows the list of Today",
		async run(w) {
			const day = await w.page.evaluate(() => new Intl.DateTimeFormat("sv-SE").format());
			const [first, later, own] = [`Untie the lantern ${w.width}`, `Order the winter rope ${w.width}`, `Only the other one ${w.width}`];
			await w.rows`insert into tasks(user_id,title,status,priority,flexibility,do_on,created_at,updated_at) values
				(${w.user.id},${first},'todo','high','fixed',${day}::date,1,1),
				(${w.user.id},${later},'todo','low',null,${day}::date+7,1,1)`;
			await w.navigate("today");
			// In the new look the first one stands on the card, and the others are the lines under it.
			const lines = w.page.locator(look ? ".look-hero .look-title, .today-plan .look-row:not(.day-later .look-row)"
				: ".today-main > :not(.today-folds) .today-task, .today-folds .today-fold:not(.day-later) .today-task");
			await expect(lines.filter({ hasText: first })).toHaveCount(1);
			// What the screen shows, in its order. The pretend model can only know it from the message about the day.
			const shown = look ? await lines.evaluateAll((all) => all.filter((one) => !one.hasAttribute("data-done"))
				.map((one) => (one.querySelector(".look-row-words") ?? one).textContent ?? "")) : await lines.evaluateAll((all) =>
				all.filter((one) => one.querySelector(".struck")?.getAttribute("data-done") === "false").map((one) => one.querySelector(".today-name")?.textContent ?? ""));
			const [{ n: open }] = await w.rows`select count(*)::int as n from tasks where user_id = ${w.user.id} and deleted_at is null and status in ('todo','in_progress')`;
			await newChat(w);
			const names = shown.filter((name) => !namesMedicine(name)).slice(0, 12).map((name) => name.replace(/\s+/g, " ").trim());
			const list = await say(w, "What is on my list for today?");
			assert(list.startsWith("On your list for today: "));
			let from = 0;
			for (const name of names) {
				const at = list.indexOf(name.slice(0, 100), from);
				assert(at >= from, "the order of Today");
				from = at + 1;
			}
			assert(!list.includes(later));
			const next = await say(w, "מה כדאי לי לעשות קודם היום?");
			assert(next.includes(names[0]));
			assert((await say(w, "How many tasks do I have open?")).includes(`You have ${open} open tasks`));
			// The same person with nothing open: the rows are set aside and come back at the end.
			await w.rows`update tasks set deleted_at = 424242 where user_id = ${w.user.id} and deleted_at is null and status in ('todo','in_progress')`;
			try {
				await newChat(w);
				const nothing = await say(w, "What is on my list for today?");
				assert(nothing.includes("Nothing is on your list yet.") && !names.some((name) => nothing.includes(name)));
				assert((await say(w, "כמה משימות פתוחות יש לי?")).includes("יש לך 0 משימות"));
			} finally {
				await w.rows`update tasks set deleted_at = null where user_id = ${w.user.id} and deleted_at = 424242`;
			}
			// Another person, with their own session. Their welcome screen belongs to their own walk, so only the address is used.
			const [{ since }] = await w.rows`select (extract(epoch from clock_timestamp())*1000)::bigint as since`;
			// Their own day: an earlier step may have left them on another clock, where it is already tomorrow.
			const [saved] = await w.rows`select time_zone from user_preferences where user_id = ${w.other.id} and deleted_at is null and zone_chosen`;
			const theirDay = await w.page.evaluate((zone) => new Intl.DateTimeFormat("sv-SE", zone ? { timeZone: zone } : {}).format(), (saved?.time_zone as string | null) ?? null);
			await w.rows`insert into tasks(user_id,title,status,priority,flexibility,do_on,created_at,updated_at) values(${w.other.id},${own},'todo','high','fixed',${theirDay}::date,1,1)`;
			const leave = async () => {
				await (await signOutButton(w.page)).click();
				await w.page.waitForURL(/\/sign-in/);
			};
			// Every part runs, also after a fault, so the next steps have the first person again. The first fault is the one that is told.
			let fault: unknown;
			const part = async (run: () => Promise<unknown>) => {
				try {
					await run();
				} catch (error) {
					if (fault === undefined) fault = error;
					else console.log(`INFO ${w.width} after that fault: ${error}`);
				}
			};
			await part(async () => {
				await leave();
				await w.signBackIn(true);
				const theirs = await w.page.evaluate(async () => {
					const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
						body: JSON.stringify({ op: "ask", text: "What is on my list for today?", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
					return (await r.json()) as { text: string };
				});
				assert(theirs.text?.includes(own) && !theirs.text.includes(first), `the other person heard: ${JSON.stringify(theirs).slice(0, 400)}`);
			});
			await part(() => w.rows`update tasks set deleted_at = 1 where user_id = ${w.other.id} and title = ${own}`);
			await part(() => w.rows`update tasks set deleted_at = 1 where user_id = ${w.user.id} and title in (${first}, ${later})`);
			await part(() => w.rows`delete from messages where user_id = ${w.other.id} and created_at >= ${since}`);
			// Every question leaves a turn that holds on to its conversation.
			await part(() => w.rows`delete from chat_requests where user_id = ${w.other.id} and created_at >= ${since}`);
			await part(() => w.rows`delete from conversations where user_id = ${w.other.id} and created_at >= ${since}`);
			await part(async () => {
				if (!w.page.url().includes("/sign-in")) await leave();
			});
			await part(() => w.signBackIn());
			if (fault !== undefined) throw fault;
		},
	},
	{
		name: "checked day outside the answer",
		async run(w) {
			await newChat(w);
			await say(w, "What is on my list for tomorrow?");
			await expect(w.page.locator('[data-component="CalendarLine"]')).toHaveCount(0);
			const args = { op: "day", date: "2026-12-25" };
			await scripted(w, { tool_calls: [{ function: { name: "calendar", arguments: JSON.stringify(args) } }] });
			const words = await say(w, "What is on my list for 25 December 2026?");
			const link = w.page.locator('[data-component="CalendarLine"] a').last();
			await expect(link).toContainText("From your calendar:");
			assert(!words.includes("From your calendar:"));
			const date = (await link.getAttribute("href"))?.split("=")[1];
			assert.equal(date, args.date);
			await fits(w);
			await link.click();
			await expect(w.page.locator('.date-nav input[type="date"]')).toHaveValue(date);
		},
	},
	{
		name: "remember this links to the original sentence",
		async run(w) {
			const sentence = `I teach pottery on pier ${w.width}`;
			await newChat(w);
			await say(w, sentence);
			await scripted(w, { content: "Okay.\n```tempo-memory\n" + JSON.stringify({ remember: [{ content: sentence }] }) + "\n```" });
			await say(w, "Remember this");
			await accept(w);
			const [saved] = await w.rows`select m.content from memories f join messages m on m.id=f.source_message_id
				where f.user_id=${w.user.id} and f.content=${sentence} and f.deleted_at is null`;
			assert.equal(saved?.content, sentence);
		},
	},
	{
		name: "four reviews through HTTP and saved messages",
		async run(w) {
			const deps = direct(w);
			for (const [question, words] of reviewCases) {
				const result = await reviewResponse(w.user.id, deps, question, words);
				assert.equal(result.text, words);
				const [row] = await w.rows`select content from messages where user_id=${w.user.id} and conversation_id=${result.chatId} and role='assistant'`;
				assert.equal(row.content, words);
			}
		},
	},
];

// Run with the matching avatar-enabled production build (TEMPO_WALK_BUILT=1).
if (process.env.NEXT_PUBLIC_TEMPO_AVATARS === "1") steps.push({
	name: "printed characters follow workspace motion and theme",
	async run(w) {
		const { page } = w;
		const shell = page.locator(".tf[data-tempo-flow]");
		const print = shell.locator("[data-voice-guides] .voice-print:not(.voice-print-thumb)");
		async function choose() {
			await w.button("Add").click();
			await w.button("Voice preview").click();
			await w.button("Enable preview").click();
			await page.getByRole("radio", { name: /^Dalia/ }).check();
			await page.getByText("Dalia · Ready", { exact: true }).waitFor();
			await w.button("Done").click();
			await print.locator("canvas").waitFor();
			await page.waitForTimeout(300); // Let the selected print decode before sampling motion.
		}
		async function moves() {
			const before = await print.screenshot();
			await page.waitForTimeout(900);
			return !before.equals(await print.screenshot());
		}
		async function preferences(theme: "Dark" | "Light", still: boolean) {
			await w.navigate("settings");
			const settled = page.locator(".tf .content > fieldset[aria-busy=false]");
			const motion = page.getByRole("checkbox", { name: "Reduce motion", exact: true });
			if ((await motion.isChecked()) !== still) await motion.click();
			await expect(motion).toBeChecked({ checked: still });
			await settled.waitFor();
			const field = page.getByRole("combobox", { name: "Theme" });
			await field.click();
			await page.getByRole("option", { name: theme, exact: true }).click();
			await settled.waitFor();
			await expect(shell).toHaveAttribute("data-zen-theme", theme.toLowerCase());
			await w.navigate("coach");
			await choose();
		}
		const tinted = () => print.evaluate(el => getComputedStyle(el).filter !== "none");
		await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
		await preferences("Dark", true);
		await expect(shell).toHaveAttribute("data-still", "true");
		const dark = await tinted();
		const moving = await moves();
		// A browser without a local theme should pick up the saved account choice.
		await page.evaluate(() => localStorage.removeItem("tempo-theme"));
		await w.flow("coach");
		await expect(shell).toHaveAttribute("data-zen-theme", "dark");
		await choose();
		const accountDark = await tinted();
		await page.evaluate(() => localStorage.setItem("tempo-theme", "dark"));
		await w.flow("coach");
		await choose();
		const afterReload = await moves();
		await preferences("Light", false);
		const light = await tinted();
		const resumed = await moves();
		assert.deepEqual({ dark, accountDark, moving, afterReload, light, resumed },
			{ dark: true, accountDark: true, moving: false, afterReload: false, light: false, resumed: true });
	},
});
steps.push(
	{
		name: "draft preserves line boundaries and reads one row at a time",
		async run(w) {
			await newChat(w);
			await w.button("Draft an action").click();
			const field = w.page.locator("[data-component=Composer] textarea");
			await field.fill("call and check");
			await field.press("Enter");
			await field.pressSequentially("40 rolls");
			await expect(field).toHaveValue("call and check\n40 rolls");
			await field.evaluate(el => {
				el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
				const key = new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true });
				if (!el.dispatchEvent(key)) throw Error("composition interrupted");
				el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
			});
			await field.fill("- שלום\r\n2. 40 rolls\r\n3) 2 lemons");
			await w.button("Plan tasks").click();
			const rows = w.page.locator(".coach-task-review li");
			await expect(rows).toHaveCount(3);
			const words = await rows.locator("p").allTextContents();
			assert.deepEqual({ words, listen: await w.button("Read all, one at a time").count() },
				{ words: ["שלום", "40 rolls", "2 lemons"], listen: 1 });
			await fits(w);
			await w.button("Read all, one at a time").click();
			await w.button("Pause").click();
			await w.button("Next").click();
			await expect(rows.nth(1).locator("mark")).toHaveText("40");
			await w.button("Stop").click();
			await rows.first().getByRole("checkbox").uncheck();
			await rows.nth(1).getByLabel("Minutes").fill("14");
			await setRowDay(w.page, rows.nth(1), "2030-04-03");
			await w.button("Accept and save").click();
			await w.page.getByText("Action saved.").waitFor();
			const saved = await w.rows`select title, time_estimate, due_on::text as day from tasks where user_id=${w.user.id}
				and title in ('שלום','40 rolls','2 lemons') order by created_at`;
			assert.equal(saved.length, 2);
			assert.equal(Number(saved[0].time_estimate), 14);
			assert.equal(saved[0].day, "2030-04-03");
		},
	},
	{
		name: "quick add keeps a pasted list",
		async run(w) {
			await w.flow("tasks");
			const box = w.page.getByLabel("Quick add", { exact: true });
			await box.focus();
			await w.page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
			await w.page.evaluate(() => navigator.clipboard.writeText("- collect paper\r\n- collect pens"));
			await box.press("Control+v");
			await expect(box).toHaveValue("- collect paper\n- collect pens");
			await w.button("Review tasks").first().click();
			await expect(w.page.locator(".coach-task-review li")).toHaveCount(2);
			await fits(w);
			await w.button("Accept and save").click();
			await expect(box).toHaveValue("");
			// A line of the new look says what its circle does.
			const circle = (title: string) => w.page.getByRole("checkbox", { name: (look ? "Done: " : "") + title, exact: true });
			const first = circle("collect paper");
			// Completion moves the task to another group after the server confirms.
			await first.click();
			await expect(first).toBeChecked();
			const second = circle("collect pens");
			await expect(second).toBeVisible();
			await expect(second).not.toBeChecked();
			const tasks = await w.rows`select status from tasks where user_id=${w.user.id}
				and title in ('collect paper','collect pens') order by created_at`;
			assert.deepEqual([...tasks].map(t => t.status), ["done", "todo"]);
		},
	},
	{
		name: "a new message guards old cards and a new batch retires them",
		async run(w) {
			await newChat(w);
			await say(w, "Remember that I work best with music");
			const pending = w.page.locator('[data-component="ProposalCard"][data-status="pending"]');
			await expect(pending).toHaveCount(1);
			await say(w, "Who decides?");
			await expect(pending.getByText("From before your last message")).toBeVisible();
			await pending.getByRole("button", { name: "Accept", exact: true }).click();
			await expect(pending).toHaveCount(1);
			await expect(pending.getByRole("button", { name: "Confirm acceptance" })).toBeVisible();
			await w.page.reload();
			await w.button("Your chats").click();
			await w.page.locator('button[title="Remember that I work best with music"]').first().click();
			await expect(pending.getByText("From before your last message")).toBeVisible();
			await say(w, "Remember that I work best in silence");
			await expect(pending).toHaveCount(1);
			await expect(pending).toContainText("silence");
			await w.page.reload();
			await w.button("Your chats").click();
			await w.page.locator('button[title="Remember that I work best with music"]').first().click();
			await expect(pending).toHaveCount(1);
			await expect(pending).toContainText("silence");
		},
	},
);

steps.push(
	{
		name: "review edits survive reload and can be split and joined",
		async run(w) {
			await w.flow("brain-dump");
			await w.page.getByLabel("What’s on your mind?").fill("- tape and glue\n- 14 clips");
			await w.button("Review tasks").click();
			const rows = w.page.locator(".coach-task-review li");
			await expect(rows).toHaveCount(2);
			const task = rows.first().locator("textarea");
			await expect(task).toHaveValue("tape and glue");
			await task.fill("paper and glue");
			await rows.first().getByLabel("Minutes").fill("20");
			await w.page.reload();
			await expect(task).toHaveValue("paper and glue");
			await expect(rows.first().getByLabel("Minutes")).toHaveValue("20");
			await task.press("Home");
			await task.press("Control+ArrowRight");
			await rows.first().getByRole("button", { name: "Split" }).click();
			await expect(rows).toHaveCount(3);
			await rows.first().getByRole("button", { name: "Join next" }).click();
			await expect(task).toHaveValue("paper and glue");
			await expect(rows).toHaveCount(2);
			await fits(w);
			await w.button("Start over").click();
		},
	},
	{
		name: "Quick add keyboard list and silent number check",
		async run(w) {
			await w.flow("tasks");
			await w.page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
			await w.page.evaluate(() => {
				document.documentElement.style.fontSize = "125%";
				Object.defineProperty(window, "speechSynthesis", { value: undefined, configurable: true });
			});
			const box = w.page.getByLabel("Quick add", { exact: true });
			await box.fill("40 labels");
			await box.press("Shift+Enter");
			await w.page.keyboard.type("14 stamps");
			await expect(box).toHaveValue("40 labels\n14 stamps");
			await w.button("Review tasks").click();
			const rows = w.page.locator(".coach-task-review li");
			await rows.first().getByRole("button", { name: "Listen" }).press("Enter");
			await expect(rows.first().locator("mark")).toHaveText("40");
			await w.button("Pause").click();
			await fits(w);
			await w.button("Stop").click();
			await w.button("Accept and save").click();
			await expect(box).toHaveValue("");
			await w.page.emulateMedia({ reducedMotion: "no-preference", colorScheme: "light" });
		},
	},
);

for (const screen of ["coach", "tasks", "brain-dump"]) {
	const coach = screen === "coach";
	const dump = screen === "brain-dump";
	const openReview = async (w: AreaWalk) => {
		if (coach) {
			await newChat(w);
			await w.button("Draft an action").click();
		} else await w.flow(screen);
		const field = coach ? w.page.locator("[data-component=Composer] textarea")
			: dump ? w.page.getByRole("textbox", { name: "What’s on your mind?", exact: true })
			: w.page.getByLabel("Quick add", { exact: true });
		if (screen === "tasks" && (look || await field.evaluate(el => el.tagName === "INPUT"))) await field.press("Shift+Enter");
		const restored = dump && !!(await field.inputValue());
		if (!restored) await field.fill("tape\nglue");
		const plan = w.button(coach ? "Plan tasks" : "Review tasks").first();
		await plan.click();
		const rows = w.page.locator(".coach-task-review li");
		if (restored) {
			await expect(rows.first().locator("textarea")).toHaveValue("paper and glue");
			await expect(rows.first().getByLabel("Minutes")).toHaveValue("20");
		}
		if (!dump) await rows.first().getByRole("button", { name: "Edit" }).click();
		return { field, plan, rows, task: rows.first().locator("textarea") };
	};
	if (!dump) steps.push({
		name: screen + " keeps row edits when the source changes",
		async run(w) {
			const { field, plan, rows, task } = await openReview(w);
			await task.fill("tape from the corner shop");
			await rows.last().getByLabel("Minutes").fill("25");
			if (!coach) await w.button("Back").click();
			await field.fill("tape\nglue!");
			await plan.click();
			await expect(rows.first()).toContainText("tape from the corner shop");
			await expect(rows.last()).toContainText("glue!");
			await expect(rows.last().getByLabel("Minutes")).toHaveValue("25");
			await w.button("Accept and save").click();
			await expect(field).toHaveValue("");
		},
	});
	steps.push({
		name: screen + " protects edited tasks before saving",
		async run(w) {
			const { task, rows } = await openReview(w);
			await task.fill("I want to kill myself");
			const help = rows.first().getByRole("alert");
			await expect(help.locator('a[href="tel:101"]')).toBeInViewport();
			await expect(help.locator('a[href="tel:1201"]')).toBeInViewport();
			await expect(w.page.locator('a[href="tel:1201"]:visible')).toHaveCount(1);
			const save = w.button(dump ? "Add to plan (2)" : "Accept and save");
			await expect(save).toBeDisabled();
			await help.getByRole("button", { name: "Close" }).click();
			await expect(save).toBeDisabled();
			await expect(task).toHaveValue("I want to kill myself");
			await task.fill("My son hurt himself playing football");
			await help.getByRole("button", { name: "Close" }).click();
			await expect(save).toBeEnabled();
			await save.click();
			await expect(rows).toHaveCount(0);
		},
	});
}

for (const screen of ["coach", "tasks", "brain-dump"]) {
	steps.push({
		name: screen + " saves only the replacement after clearing an edited list",
		async run(w) {
			const coach = screen === "coach";
			const dump = screen === "brain-dump";
			if (coach) {
				await newChat(w);
				await w.button("Draft an action").click();
			} else await w.flow(screen);
			const field = coach ? w.page.locator("[data-component=Composer] textarea")
				: dump ? w.page.getByRole("textbox", { name: "What’s on your mind?", exact: true })
				: w.page.getByLabel("Quick add", { exact: true });
			if (screen === "tasks" && (look || await field.evaluate(el => el.tagName === "INPUT"))) await field.press("Shift+Enter");
			await field.fill("tape\nglue");
			const plan = w.button(coach ? "Plan tasks" : "Review tasks").first();
			await plan.click();
			const rows = w.page.locator(".coach-task-review li");
			if (!dump) await rows.first().getByRole("button", { name: "Edit" }).click();
			const old = "wide tape " + screen;
			await rows.first().locator("textarea").fill(old);
			await w.button(coach ? "Cancel" : dump ? "Start over" : "Back").click();
			await field.fill("");
			const title = "call the dentist " + screen;
			await field.fill(title);
			await plan.click();
			await expect(rows).toHaveCount(1);
			await expect(rows.getByRole("checkbox")).toBeChecked();
			await w.button(dump ? "Add to plan (1)" : "Accept and save").click();
			await expect(rows).toHaveCount(0);
			const saved = await w.rows`select title from tasks where user_id=${w.user.id} and title in (${old}, ${title})`;
			assert.deepEqual([...saved].map(row => row.title), [title]);
		},
	});
}

steps.push({
	name: "a sent draft cannot restore edited tasks in a new chat",
	async run(w) {
		await newChat(w);
		const field = w.page.locator("[data-component=Composer] textarea");
		const rows = w.page.locator(".coach-task-review li");
		const plan = w.button("Plan tasks");
		await w.button("Draft an action").click();
		await field.fill("buy milk\npay rent");
		await plan.click();
		await rows.first().getByRole("button", { name: "Edit" }).click();
		await rows.first().locator("textarea").fill("old milk order");
		await w.button("Cancel").click();
		await w.button("Back to messages").click();
		await say(w, "What should I do first?");
		await newChat(w);
		await w.button("Draft an action").click();
		await field.fill("buy milk\npay rent");
		await plan.click();
		await expect(rows).toHaveCount(2);
		await expect(rows.first()).toContainText("buy milk");
		await expect(rows.last()).toContainText("pay rent");
	},
});

steps.push({
	name: "Today starts a list from an empty Quick add",
	async run(w) {
		await w.navigate("today");
		const field = w.page.getByLabel("Quick add", { exact: true });
		await expect(field).toHaveValue("");
		await field.click();
		if (look) {
			// On Today the keys begin a list. Its button is behind the three dots on Tasks.
			await field.press("Shift+Enter");
			await expect(field).toBeFocused();
			await oneOrList(w.page, field, true);
			await w.navigate("tasks");
			await w.button("More for your tasks").click();
			await w.page.getByRole("menuitem", { name: "Start a list", exact: true }).click();
			await oneOrList(w.page, field, true);
		} else await w.button("Start a list").click();
		await expect(w.page.locator("textarea[name=task]")).toBeFocused();
	},
});

for (const screen of ["coach", "tasks", "brain-dump"]) {
	steps.push({
		name: screen + " keeps earlier edits available without saving them",
		async run(w) {
			const coach = screen === "coach";
			const dump = screen === "brain-dump";
			if (coach) {
				await newChat(w);
				await w.button("Draft an action").click();
			} else await w.flow(screen);
			const field = coach ? w.page.locator("[data-component=Composer] textarea")
				: dump ? w.page.getByRole("textbox", { name: "What’s on your mind?", exact: true })
				: w.page.getByLabel("Quick add", { exact: true });
			if (screen === "tasks" && (look || await field.evaluate(el => el.tagName === "INPUT"))) await field.press("Shift+Enter");
			const plan = w.button(coach ? "Plan tasks" : "Review tasks").first();
			const back = w.button(coach ? "Cancel" : dump ? "Start over" : "Back");
			const rows = w.page.locator(".coach-task-review li");
			const earlier = "buy tape from the corner shop " + screen;
			await field.fill("buy tape");
			await plan.click();
			if (!dump) await rows.first().getByRole("button", { name: "Edit" }).click();
			await rows.first().locator("textarea").fill(earlier);
			await rows.first().getByLabel("Minutes").fill("25");
			await setRowDay(w.page, rows.first(), "2031-02-04");
			await back.click();
			const latest = "Buy the tapes " + screen;
			await field.fill(latest);
			await plan.click();
			await expect(rows).toHaveCount(2);
			await expect(rows.first().getByRole("checkbox")).toBeChecked();
			await expect(rows.last().getByRole("checkbox")).not.toBeChecked();
			await expect(rows.last()).toContainText("Earlier version");
			await expect(rows.last().getByLabel("Minutes")).toHaveValue("25");
			await expectRowDay(rows.last(), "2031-02-04");
			if (dump) await expect(rows.last().locator("textarea")).toHaveValue(earlier);
			else await expect(rows.last()).toContainText(earlier);
			await fits(w);
			await w.button(dump ? "Add to plan (1)" : "Accept and save").click();
			await expect(rows).toHaveCount(0);
			const saved = await w.rows`select title from tasks where user_id=${w.user.id} and title in (${earlier}, ${latest})`;
			assert.deepEqual([...saved].map(row => row.title), [latest]);
			if (screen === "tasks") {
				await expect(field).toBeEditable();
				await expect(field).toHaveValue("");
				await field.press("Shift+Enter");
				await expect(w.page.locator("textarea[name=task]")).toBeFocused();
				await field.fill("buy tape");
				await plan.click();
				await expect(rows).toHaveCount(1);
				await expect(rows.first()).toContainText("buy tape");
				await expect(rows.first().getByLabel("Minutes")).toHaveValue("");
				await rows.first().getByRole("button", { name: "Edit" }).click();
				await rows.first().locator("textarea").fill(earlier);
				await back.click();
				await field.fill("new list");
				await plan.click();
				await rows.last().getByRole("button", { name: "Remove", exact: true }).click();
				await expect(rows.first().getByRole("checkbox")).toBeFocused();
				await back.click();
				await plan.click();
				await expect(rows).toHaveCount(1);
				await expect(rows.first()).toContainText("new list");
				await back.click();
				await field.fill("");
			}
		},
	});
}

for (const editOne of [false, true]) {
	steps.push({
		name: "Coach keeps edits after switching from " + (editOne ? "one task" : "per line") + " and rewriting",
		async run(w) {
			await newChat(w);
			await w.button("Draft an action").click();
			const field = w.page.locator("[data-component=Composer] textarea");
			const rows = w.page.locator(".coach-task-review li");
			const mode = (one: boolean) => w.page.getByRole("radio", {
				name: one ? "One task" : "One task per line (2)", exact: true,
			});
			const earlier = "buy tape from the corner shop";
			// The day word leaves the title and becomes the date in Day.
			const task = "Buy the tapes";
			const latest = task + (editOne ? " today" : " tomorrow");
			const [zone] = await w.rows`select time_zone from user_preferences where user_id = ${w.user.id} and deleted_at is null and zone_chosen`;
			const now = await w.page.evaluate((timeZone) => new Intl.DateTimeFormat("sv-SE", timeZone ? { timeZone } : {}).format(), (zone?.time_zone as string | null) ?? null);
			const day = shift(now, editOne ? 0 : 1);
			const kept = () => w.rows`select id, title, due_on::text as day from tasks where user_id=${w.user.id} and title in (${earlier}, ${task}, ${latest})`;
			const before = new Set([...await kept()].map(row => row.id));
			await field.fill("buy tape\nglue");
			await w.button("Plan tasks").click();
			await mode(editOne).check();
			await rows.first().getByRole("button", { name: "Edit" }).click();
			await rows.first().locator("textarea").fill(earlier);
			await rows.first().getByLabel("Minutes").fill("25");
			await setRowDay(w.page, rows.first(), "2031-02-04");
			await mode(!editOne).check();
			await w.button("Cancel").click();
			await field.fill(latest);
			await w.button("Plan tasks").click();
			await expect(rows).toHaveCount(2);
			await expect(rows.first().locator(".coach-review-text")).toHaveText(task);
			await expectRowDay(rows.first(), day);
			await expect(w.page.getByText("Earlier edits are below the current tasks.")).toBeVisible();
			await expect(rows.last()).toContainText("Earlier version");
			await expect(rows.last()).toContainText(earlier);
			await expect(rows.last().getByLabel("Minutes")).toHaveValue("25");
			await expectRowDay(rows.last(), "2031-02-04");
			await expect(rows.last().getByRole("checkbox")).not.toBeChecked();
			await w.button("Accept and save").click();
			await expect(rows).toHaveCount(0);
			const saved = [...await kept()].filter(row => !before.has(row.id));
			assert.deepEqual(saved.map(row => [row.title, row.day]), [[task, day]]);
		},
	});
}
