import { InjectedFailures, pageRecorder } from "./injected-failures";
import { firstUse } from "./first-words";
// Browser steps of the keys area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
//   TEMPO_WALK_AREAS=keys bun scripts/tempo-walk.ts
//
// That server runs on the practice model, so it never sends a key anywhere. The same steps also run by themselves
// against the real sending code, with a stand-in provider on this machine and an answer in Chat:
//   PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3180 TEMPO_WALK_PG_PORT=55580 \
//   TEMPO_WALK_INSFORGE_PORT=47280 TEMPO_WALK_CONVEX_PORT=47281 bun scripts/walk/keys.ts
// The stand-in listens on the Convex port. TEMPO_WALK_KEEP_BUILD=1 uses the last build, made with the same ports.
// Every key here is invented. No screenshot shows one: the fields hide what is typed.
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect as strict, type Locator, type Page } from "@playwright/test";
import { SQL, serve } from "bun";
import { toSql } from "../link/insforge";
import type { AreaStep, AreaWalk } from "../tempo-walk";

// A busy machine draws a screen later than five seconds.
const expect = strict.configure({ timeout: 20_000 });

const RIGHT = "tempo-practice-right-000000aa11";
const RIGHT2 = "tempo-practice-right-000000bb22";
const WRONG = "tempo-practice-wrong-000000cc33";
/** The provider says 200 to these two, and still no yes: an error in the answer, and an answer that was cut. */
const HIDDEN = "tempo-practice-hidden-000000dd44";
const HALF = "tempo-practice-half-000000ee55";
const INVENTED = [RIGHT, RIGHT2, WRONG, HIDDEN, HALF];
const MODEL = "walk-model";
/** Stands for any public address. Nothing is ever sent to it: see `network.cjs` below. */
const PUBLIC = "93.184.215.14";
/** A key of the other tester, put straight in the database. */
const planted = (width: number) => `00000000-0000-4000-9000-${String(width).padStart(12, "0")}`;

/** Takes the other tester's key away again. A second time changes nothing. */
const cleanPlanted = ({ rows, other, width }: AreaWalk) =>
	rows`select ai_key(${other.id},'remove',${JSON.stringify({ id: planted(width) })}::text::jsonb)`;

const row = (page: Page, id: string) => page.locator(`.keys-row[data-provider="${id}"]`);
const opener = (page: Page, id: string) => row(page, id).locator(".keys-open");
const note = (page: Page, id: string) => row(page, id).locator(".keys-note");
const order = (page: Page) => page.locator(".keys-row").evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.provider));
async function types(page: Page, field: Locator, text: string) {
	await field.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.type(text, { delay: 15 });
}
/**
 * A POST from the page itself, with the tester's own session. Playwright's own request client, run by Bun, now and then
 * waits for an answer that never comes (scripts/walk/access.ts).
 */
const call = (page: Page, body: Record<string, unknown>, path = "/api/ai-keys") =>
	page.evaluate(
		async ([path, body]) => {
			const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" }, body });
			return { status: r.status, data: await r.json() };
		},
		[path, JSON.stringify(body)],
	);
const flowKeys = (page: Page, op: string, input: Record<string, unknown> = {}) => call(page, { ...input, op }, "/api/flow/keys");
/** Nothing cut off, nothing sideways, and no key anywhere in the page. */
async function sound(page: Page) {
	const wrong = await page.evaluate(
		(secrets) => {
			if (document.documentElement.scrollWidth > innerWidth) return "sideways";
			for (const el of document.querySelectorAll<HTMLElement>(".keys button, .keys input, .keys p, .keys span"))
				if (el.offsetParent && (el.getBoundingClientRect().right > innerWidth + 1 || (el.tagName !== "INPUT" && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline")))
					return "cut off " + el.className;
			return secrets.some((s) => document.documentElement.outerHTML.includes(s)) ? "a key in the page" : "";
		},
		INVENTED,
	);
	if (wrong) throw Error("overflow " + wrong);
}
/** It has the focus. After a key press the ring is drawn too; after a mouse click the browser leaves it out. */
async function focused(field: Locator, by: "keys" | "mouse" = "keys") {
	await expect(field).toBeFocused();
	if (by === "mouse") return;
	const ring = await field.evaluate((el) => getComputedStyle(el).outlineStyle + parseFloat(getComputedStyle(el).outlineWidth));
	assert(/^(solid|auto)[1-9]/.test(ring), "no focus ring");
}
/** The field is marked, and the words about it are the ones on the row. */
async function blamed(page: Page, id: string, field: Locator) {
	await expect(field).toHaveAttribute("aria-invalid", "true");
	const ids = ((await field.getAttribute("aria-describedby")) ?? "").split(" ");
	assert(ids.includes((await note(page, id).getAttribute("id")) ?? "none"), "the words are not tied to the field");
}
/** The next save reaches the server, and its answer never reaches the page. */
const loseNextSave = (page: Page) =>
	page.evaluate(() => {
		const real = window.fetch;
		window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			const response = await real(input, init);
			if (!String(init?.body).includes('"op":"add"')) return response;
			window.fetch = real;
			await response.text();
			throw new TypeError("Failed to fetch");
		}) as typeof fetch;
	});
/** The next reading of the list waits until `letListGo`, and then works or fails. */
const holdNextList = (page: Page) =>
	page.evaluate(() => {
		const real = window.fetch;
		window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
			if (!String(init?.body).includes('"op":"list"')) return real(input, init);
			window.fetch = real;
			const works = await new Promise<boolean>((go) => Object.assign(window, { letListGo: go }));
			if (!works) throw new TypeError("Failed to fetch");
			return real(input, init);
		}) as typeof fetch;
	});
const listIsHeld = (page: Page) => page.waitForFunction(() => "letListGo" in window);
const letListGo = (page: Page, works: boolean) =>
	page.evaluate((works) => {
		const held = window as unknown as { letListGo?: (works: boolean) => void };
		held.letListGo?.(works);
		delete held.letListGo;
	}, works);
const kimi = ({ rows, user }: AreaWalk) =>
	rows`select id, provider, model_list, secret_ciphertext, secret_hint, version, deleted_at from ai_keys
		where user_id=${user.id} and provider='kimi' order by created_at`;
/** Tab A: Kimi's first key is saved, and the answer never comes. The form still holds what was typed. */
async function lostSave(walk: AreaWalk) {
	const { page, flow } = walk;
	await flow("settings/ai-keys");
	await opener(page, "kimi").click();
	await types(page, row(page, "kimi").getByLabel("Your key"), RIGHT);
	await types(page, row(page, "kimi").getByLabel("Models"), "first");
	await loseNextSave(page);
	await page.keyboard.press("Enter");
	await expect(note(page, "kimi")).toContainText("Try again in a moment");
	const [lost, ...none] = await kimi(walk);
	assert(none.length === 0 && lost.version === 1 && lost.secret_hint === "aa11");
	return lost;
}
/** Tab B: the same person, in a second tab, with Kimi's row open. */
async function secondTab({ newPage, page, beta }: AreaWalk) {
	const tab = await newPage(page.context());
	await tab.goto(`${beta}/settings/ai-keys`);
	await opener(tab, "kimi").click();
	await row(tab, "kimi").getByRole("button", { name: "Replace Kimi" }).waitFor();
	return tab;
}
async function startReplace(tab: Page, key: string) {
	await row(tab, "kimi").getByRole("button", { name: "Replace Kimi" }).click();
	await types(tab, row(tab, "kimi").getByLabel("New key"), key);
}
async function removeKimi(tab: Page) {
	await row(tab, "kimi").getByRole("button", { name: "Remove Kimi" }).click();
	await row(tab, "kimi").getByRole("button", { name: "Yes, remove it" }).click();
}
const press = (tab: Page, name: string) => row(tab, "kimi").getByRole("button", { name }).click();
/** What the person typed is still in the form. The key is compared here and never printed. */
async function stillTyped(page: Page, models: string) {
	assert((await row(page, "kimi").getByLabel("Your key").inputValue()) === RIGHT, "the key that was typed is gone");
	assert.equal(await row(page, "kimi").getByLabel("Models").inputValue(), models);
}
/** Made-up rows of one step only: the other steps count the rows. */
const cleanKimi = ({ rows, user }: AreaWalk) => rows`delete from ai_keys where user_id=${user.id} and provider='kimi'`;
/** The words are on the screen, with nothing over them. */
async function seen(words: Locator) {
	await expect
		.poll(() =>
			words.evaluate((el) => {
				const box = el.getBoundingClientRect();
				return [box.top + 2, box.bottom - 2].every((y) => el.contains(document.elementFromPoint(box.left + box.width / 2, y)));
			}),
		)
		.toBe(true);
}
/** The rows this tester made. The walk at the other width has put one of its own here, and removed it. */
const mine = (walk: AreaWalk) =>
	walk.rows`select id, provider, secret_ciphertext, secret_hint, version, deleted_at from ai_keys
		where user_id=${walk.user.id} and label <> 'Private key' order by created_at`;
async function reload(page: Page) {
	await page.reload();
	await page.locator(".keys-row").first().waitFor();
}

// A refused address, a stale write or an invalid request produces a real HTTP
// error. Keep these checks in their own tab in the signed-in browser.
function inRefusalTab(run: AreaStep["run"]): AreaStep["run"] {
	return async walk => {
		const page = await walk.newPage(walk.page.context());
		try {
			const flow = async (path: string) => {
				const url = walk.beta + "/" + path;
				assert.equal((await page.goto(url))?.status(), 200);
				await expect(page).toHaveURL(url);
				await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
				await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
			};
			await run({ ...walk, page, flow });
		} finally {
			await page.close();
		}
	};
}

export const steps: AreaStep[] = [
	{
		name: "list from Settings, without the other tester's key",
		async run(walk) {
			const { page, width, flow, rows, other } = walk;
			await rows`select ai_key(${other.id},'add',${JSON.stringify({ id: planted(width), provider: "groq", label: "Private key", base_url: "https://api.groq.com/openai/v1", models: [MODEL], sealed: "invented", hint: "zz99" })}::text::jsonb)`;
			await flow("settings");
			await page.locator(".settings-list button").filter({ hasText: "AI providers" }).click();
			await expect(page).toHaveURL(/\/settings\/ai-keys$/);
			for (const again of [false, true]) {
				if (again) await reload(page);
				await page.getByTestId("aik-empty").waitFor();
				assert.equal((await order(page)).length, 14);
				await expect(page.locator(".keys-state").filter({ hasText: /^Connected$/ })).toHaveCount(0);
				await expect(page.getByText("Private key")).toHaveCount(0);
			}
			const { data } = await flowKeys(page, "providers", { u: other.id, userId: other.id });
			assert(data.providers.every((p: { connected: boolean }) => !p.connected));
			await inRefusalTab(async ({ page: tab, flow }) => {
				await flow("settings/ai-keys");
				for (const input of [{ op: "remove" }, { op: "replace", key: RIGHT }, { op: "test" }]) {
					if (input.op === "replace") walk.expectFailure(tab, "POST", "/api/ai-keys", 404, input.op);
					const answer = await call(tab, { ...input, id: planted(width), u: other.id });
					assert(answer.data.removed === false || answer.data.code === "missing" || answer.data.reason === "missing");
				}
			})(walk);
			const [theirs] = await rows`select secret_ciphertext, version, deleted_at from ai_keys where id=${planted(width)}`;
			assert.deepEqual({ ...theirs }, { secret_ciphertext: "invented", version: 1, deleted_at: null });
			await sound(page);
		},
	},
	{
		name: "a wrong key says why",
		needs: ["list from Settings, without the other tester's key"],
		async run(walk) {
			const { page } = walk;
			// By keyboard: the row opens, and the focus shows.
			await opener(page, "xai").focus();
			await page.keyboard.press("Enter");
			await focused(opener(page, "xai"));
			await expect(opener(page, "xai")).toHaveAttribute("aria-expanded", "true");
			await page.keyboard.press("Tab");
			await focused(row(page, "xai").getByLabel("Your key"));
			await types(page, row(page, "xai").getByLabel("Your key"), WRONG);
			await types(page, row(page, "xai").getByLabel("Models"), MODEL);
			await page.keyboard.press("Enter");
			await expect(note(page, "xai")).toContainText("didn’t accept this key");
			await expect(note(page, "xai")).toContainText("Nothing was saved");
			await seen(note(page, "xai"));
			await blamed(page, "xai", row(page, "xai").getByLabel("Your key"));
			await expect(row(page, "xai").getByLabel("Models")).toHaveAttribute("aria-describedby", "keys-models-help");
			await sound(page);
			assert.equal((await mine(walk)).length, 0);
			await reload(page);
			await page.getByTestId("aik-empty").waitFor();
		},
	},
	{
		name: "a right key connects and moves the row to the top",
		needs: ["a wrong key says why"],
		async run(walk) {
			const { page } = walk;
			await opener(page, "xai").click();
			await types(page, row(page, "xai").getByLabel("Your key"), RIGHT);
			await types(page, row(page, "xai").getByLabel("Models"), MODEL);
			// A double tap.
			await row(page, "xai").getByRole("button", { name: "Try it and connect" }).dblclick();
			await expect(note(page, "xai")).toHaveText("Connected. The key works.");
			await seen(note(page, "xai"));
			await expect(row(page, "xai").locator(".keys-state")).toHaveText("Connected");
			assert.equal((await order(page))[0], "xai");
			await focused(opener(page, "xai"), "mouse");
			await sound(page);
			const saved = await mine(walk);
			assert.equal(saved.length, 1);
			assert.equal(saved[0].secret_hint, "aa11");
			assert(saved[0].secret_ciphertext.startsWith("v1.") && !saved[0].secret_ciphertext.includes(RIGHT));
			await reload(page);
			assert.equal((await order(page))[0], "xai");
			await expect(row(page, "xai").locator(".keys-state")).toHaveText("Connected");
			await expect(page.getByTestId("aik-empty")).toHaveCount(0);
		},
	},
	{
		name: "test and replace",
		needs: ["a right key connects and moves the row to the top"],
		async run(walk) {
			const { page } = walk;
			await opener(page, "xai").click();
			await row(page, "xai").getByRole("button", { name: "Test xAI" }).click();
			await expect(note(page, "xai")).toHaveText("xAI works.");
			const [before] = await mine(walk);
			await row(page, "xai").getByRole("button", { name: "Replace xAI" }).click();
			await focused(row(page, "xai").getByLabel("New key"));
			await page.keyboard.type(WRONG);
			await page.keyboard.press("Enter");
			await expect(note(page, "xai")).toContainText("The old key stays");
			await seen(note(page, "xai"));
			await blamed(page, "xai", row(page, "xai").getByLabel("New key"));
			assert.deepEqual({ ...(await mine(walk))[0] }, { ...before });
			for (const [key, words] of [
				[HIDDEN, "didn’t accept this key"],
				[HALF, "can’t tell if this key works"],
			]) {
				await types(page, row(page, "xai").getByLabel("New key"), key);
				await page.keyboard.press("Enter");
				await expect(note(page, "xai")).toContainText(words);
				await expect(note(page, "xai")).toContainText("The old key stays");
				await seen(note(page, "xai"));
				const [still] = await mine(walk);
				assert(still.version === 1 && still.secret_hint === "aa11");
				assert.deepEqual({ ...still }, { ...before });
			}
			await types(page, row(page, "xai").getByLabel("New key"), RIGHT2);
			await row(page, "xai").getByRole("button", { name: "Try it and replace" }).dblclick();
			await expect(note(page, "xai")).toHaveText("Replaced. The new key works.");
			await seen(note(page, "xai"));
			await expect(row(page, "xai").getByTestId("aik-hint")).toHaveText("bb22");
			await focused(row(page, "xai").getByRole("button", { name: "Replace xAI" }), "mouse");
			await sound(page);
			const [after, ...rest] = await mine(walk);
			assert.equal(rest.length, 0);
			assert(after.id === before.id && after.secret_hint === "bb22" && after.version === 2 && after.secret_ciphertext !== before.secret_ciphertext);
			// Another tab that still has the first version.
			await inRefusalTab(async ({ page: tab, flow }) => {
				await flow("settings/ai-keys");
				for (const op of ["replace", "remove"]) {
					walk.expectFailure(tab, "POST", "/api/ai-keys", 409, op);
					const late = await call(tab, { op, id: after.id, key: RIGHT, version: 1 });
					assert.deepEqual([late.status, late.data.code], [409, "stale"]);
				}
			})(walk);
			assert.deepEqual({ ...(await mine(walk))[0] }, { ...after });
			await reload(page);
			await opener(page, "xai").click();
			await expect(row(page, "xai").getByTestId("aik-hint")).toHaveText("bb22");
		},
	},
	{
		name: "a custom address stays outside",
		needs: ["test and replace"],
		run: inRefusalTab(async walk => {
			const { page } = walk;
			await walk.flow("settings/ai-keys");
			await opener(page, "custom").click();
			const form = row(page, "custom");
			await types(page, form.getByLabel("Name", { exact: true }), "Elsewhere");
			await types(page, form.getByLabel("Your key"), RIGHT);
			await types(page, form.getByLabel("Models"), MODEL);
			for (const address of ["https://openrouter.ai/api/v1", "https://127.0.0.1/v1", "https://box.internal/v1"]) {
				await types(page, form.getByLabel("Address"), address);
				walk.expectFailure(page, "POST", "/api/ai-keys", 400, "test");
				await form.getByRole("button", { name: "Try it and connect" }).click();
				await expect(note(page, "custom")).toContainText("That address can’t be used");
				await seen(note(page, "custom"));
				await expect(form.getByRole("button", { name: "Try it and connect" })).toBeEnabled();
			}
			await sound(page);
			assert.equal((await mine(walk)).length, 1);
		}),
	},
	{
		name: "a lost answer, then another key and model",
		needs: ["test and replace"],
		async run(walk) {
			const { page, rows, user, flow } = walk;
			await flow("settings/ai-keys");
			const kept = (id: string) =>
				rows`select id, model_list, secret_hint, version from ai_keys where user_id=${user.id} and provider=${id} and deleted_at is null`;
			// With and without a wrong key in between.
			for (const [id, name, wrong] of [["kimi", "Kimi", false], ["zai", "Z.ai", true]] as const) {
				const [key, models] = [row(page, id).getByLabel("Your key"), row(page, id).getByLabel("Models")];
				await opener(page, id).click();
				await types(page, key, RIGHT);
				await types(page, models, "first");
				await loseNextSave(page);
				await page.keyboard.press("Enter");
				await expect(note(page, id)).toContainText("Try again in a moment");
				const [lost, ...none] = await kept(id);
				assert(none.length === 0 && lost.version === 1 && lost.secret_hint === "aa11");
				if (wrong) {
					await types(page, key, WRONG);
					await page.keyboard.press("Enter");
					await expect(note(page, id)).toContainText("What you sent before was saved after all");
					await expect(row(page, id).locator(".keys-state")).toHaveText("Connected");
					await blamed(page, id, key);
					await seen(note(page, id));
					assert.deepEqual({ ...(await kept(id))[0] }, { ...lost });
				}
				await types(page, key, RIGHT2);
				await types(page, models, "second");
				await page.keyboard.press("Enter");
				await expect(note(page, id)).toHaveText("Connected. What you sent before was saved too, and this took its place. The key works.");
				await seen(note(page, id));
				await sound(page);
				const [now, ...more] = await kept(id);
				assert.equal(more.length, 0);
				assert(now.id === lost.id && now.version === 2 && now.secret_hint === "bb22");
				assert.deepEqual(now.model_list, ["second"]);
				await reload(page);
				await opener(page, id).click();
				await expect(row(page, id).getByTestId("aik-hint")).toHaveText("bb22");
				await expect(row(page, id)).toContainText("Answers for second");
				await row(page, id).getByRole("button", { name: `Remove ${name}` }).click();
				await row(page, id).getByRole("button", { name: "Yes, remove it" }).click();
				// xAI's key is still there, so not a word about Tempo's own AI.
				await expect(note(page, id)).toHaveText(`Your ${name} key was removed.`);
				// Made-up rows of this step only: the other steps count the rows.
				await rows`delete from ai_keys where id=${now.id}`;
			}
		},
	},
	{
		name: "two tabs: replaced elsewhere after a lost answer",
		needs: ["test and replace"],
		run: inRefusalTab(async walk => {
			const { page } = walk;
			for (const edited of [false, true]) {
				await lostSave(walk);
				const tab = await secondTab(walk);
				await startReplace(tab, RIGHT2);
				await press(tab, "Try it and replace");
				await expect(note(tab, "kimi")).toHaveText("Replaced. The new key works.");
				await tab.close();
				const theirs = await kimi(walk);
				assert(theirs.length === 1 && theirs[0].version === 2 && theirs[0].secret_hint === "bb22");
				if (edited) await types(page, row(page, "kimi").getByLabel("Models"), "second");
				// Again and again: it never writes.
				for (let i = 0; i < 2; i++) {
					walk.expectFailure(page, "POST", "/api/ai-keys", 409, "add");
					await press(page, "Try it and connect");
					if (edited)
						await expect(note(page, "kimi")).toHaveText(
							"The key you sent before was changed somewhere else. Nothing was saved now. Replace on that key changes only the key; its models stay: first. To use what you typed, press “Save it as a new key”.",
						);
					else await expect(note(page, "kimi")).toHaveText(/changed somewhere else\. Nothing was saved now\. To use what you typed, press Replace/);
					await expect(row(page, "kimi").getByTestId("aik-hint")).toHaveText("bb22");
					await stillTyped(page, edited ? "second" : "first");
					assert.deepEqual(await kimi(walk), theirs);
				}
				await seen(note(page, "kimi"));
				await sound(page);
				// Only a press on Replace, with the row in view, does. The open form stays filled.
				await startReplace(page, RIGHT);
				await expect(row(page, "kimi")).toContainText("Only the key changes. Models: first");
				await press(page, "Try it and replace");
				await expect(note(page, "kimi")).toHaveText("Replaced. The new key works.");
				await expect(row(page, "kimi").getByRole("button", { name: "Try it and connect" })).toHaveCount(1);
				await stillTyped(page, edited ? "second" : "first");
				const now = await kimi(walk);
				assert(now.length === 1 && now[0].version === 3 && now[0].secret_hint === "aa11");
				assert.deepEqual(now[0].model_list, ["first"]);
				if (edited) {
					await press(page, "Save it as a new key");
					await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
					const both = await kimi(walk);
					assert.equal(both.length, 2);
					assert.deepEqual(both.find((r: { version: number }) => r.version === 1)?.model_list, ["second"]);
				}
				await cleanKimi(walk);
			}
		}),
	},
	{
		name: "two tabs: removed elsewhere after a lost answer",
		needs: ["test and replace"],
		run: inRefusalTab(async walk => {
			const { page } = walk;
			for (const edited of [false, true]) {
				await lostSave(walk);
				const tab = await secondTab(walk);
				await removeKimi(tab);
				await expect(note(tab, "kimi")).toHaveText("Your Kimi key was removed.");
				await tab.close();
				const gone = await kimi(walk);
				assert(gone.length === 1 && gone[0].deleted_at !== null && gone[0].secret_ciphertext === null);
				if (edited) await types(page, row(page, "kimi").getByLabel("Models"), "second");
				for (let i = 0; i < 2; i++) {
					walk.expectFailure(page, "POST", "/api/ai-keys", 409, "add");
					await press(page, "Try it and connect");
					await expect(note(page, "kimi")).toContainText("removed somewhere else. Nothing was saved now.");
					await expect(row(page, "kimi").locator(".keys-state")).toHaveText("Not on yet");
					await stillTyped(page, edited ? "second" : "first");
					assert.deepEqual(await kimi(walk), gone);
				}
				await seen(note(page, "kimi"));
				await sound(page);
				await press(page, "Save it as a new key");
				await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
				const [old, fresh, ...more] = await kimi(walk);
				assert(more.length === 0 && old.deleted_at !== null && fresh.id !== old.id && fresh.version === 1);
				assert.deepEqual(fresh.model_list, [edited ? "second" : "first"]);
				await cleanKimi(walk);
			}
		}),
	},
	{
		name: "a lost answer, nobody else, the same form again",
		needs: ["test and replace"],
		async run(walk) {
			const { page } = walk;
			const lost = await lostSave(walk);
			await press(page, "Try it and connect");
			await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
			await expect(row(page, "kimi").locator(".keys-state")).toHaveText("Connected");
			assert.deepEqual((await kimi(walk)).map((r: object) => ({ ...r })), [{ ...lost }]);
			await cleanKimi(walk);
		},
	},
	{
		name: "two tabs at the same moment, and an old tab that removes",
		needs: ["test and replace"],
		run: inRefusalTab(async walk => {
			const { page } = walk;
			for (const edited of [false, true]) {
				await lostSave(walk);
				const tab = await secondTab(walk);
				await startReplace(tab, RIGHT2);
				if (edited) await types(page, row(page, "kimi").getByLabel("Models"), "second");
				const stopAdd = walk.expectFailure(page, "POST", "/api/ai-keys", 409, "add");
				const stopReplace = walk.expectFailure(tab, "POST", "/api/ai-keys", 409, "replace");
				await Promise.all([press(page, "Try it and connect"), press(tab, "Try it and replace")]);
				await expect(note(page, "kimi")).toHaveText(/^Connected\.|changed somewhere else/);
				await expect(note(tab, "kimi")).toHaveText(/^Replaced\.|This key changed since you opened it/);
				stopAdd();
				stopReplace();
				const [now, ...more] = await kimi(walk);
				assert(more.length === 0 && now.version === 2);
				const [a, b] = [await note(page, "kimi").innerText(), await note(tab, "kimi").innerText()];
				// The form wins only over its own row, and then the other tab is told. Otherwise the other tab's key is there.
				const formWon = a.includes("this took its place");
				assert(edited || !formWon);
				assert.equal(b.startsWith("Replaced."), !formWon);
				if (edited) assert.equal(a.startsWith("Connected."), formWon);
				assert.equal(now.secret_hint, formWon ? "aa11" : "bb22");
				assert.deepEqual(now.model_list, [formWon ? "second" : "first"]);
				await tab.close();
				await cleanKimi(walk);
			}
			// The second tab has version 1 on its screen, with the question open. The first tab replaces the key.
			await lostSave(walk);
			const tab = await secondTab(walk);
			await row(tab, "kimi").getByRole("button", { name: "Remove Kimi" }).click();
			await types(page, row(page, "kimi").getByLabel("Your key"), RIGHT2);
			await press(page, "Try it and connect");
			await expect(note(page, "kimi")).toContainText("this took its place");
			const kept = await kimi(walk);
			assert(kept.length === 1 && kept[0].version === 2 && kept[0].secret_hint === "bb22");
			walk.expectFailure(tab, "POST", "/api/ai-keys", 409, "remove");
			await press(tab, "Yes, remove it");
			await expect(note(tab, "kimi")).toContainText("This key changed since you opened it");
			await expect(row(tab, "kimi").getByTestId("aik-hint")).toHaveText("bb22");
			await sound(tab);
			assert.deepEqual(await kimi(walk), kept);
			await tab.close();
			await cleanKimi(walk);
		}),
	},
	{
		name: "review: replace after a conflict keeps the typed models",
		needs: ["two tabs: replaced elsewhere after a lost answer"],
		run: inRefusalTab(async walk => {
			const { page, rows, user, flow } = walk;
			const live = () =>
				rows`select id, version, model_list, secret_hint from ai_keys where user_id=${user.id} and provider='zai' and deleted_at is null order by created_at`;
			await flow("settings/ai-keys");
			await opener(page, "zai").click();
			await types(page, row(page, "zai").getByLabel("Your key"), RIGHT);
			await types(page, row(page, "zai").getByLabel("Models"), "first");
			await loseNextSave(page);
			await page.keyboard.press("Enter");
			await expect(note(page, "zai")).toContainText("Try again in a moment");
			const [lost, ...none] = await live();
			assert(none.length === 0 && lost.version === 1);
			const tab = await walk.newPage(page.context());
			await tab.goto(`${walk.beta}/settings/ai-keys`);
			await opener(tab, "zai").click();
			await row(tab, "zai").getByRole("button", { name: "Replace Z.ai" }).click();
			await types(tab, row(tab, "zai").getByLabel("New key"), RIGHT2);
			await row(tab, "zai").getByRole("button", { name: "Try it and replace" }).click();
			await expect(note(tab, "zai")).toHaveText("Replaced. The new key works.");
			await tab.close();
			const theirs = await live();
			assert(theirs.length === 1 && theirs[0].version === 2 && theirs[0].secret_hint === "bb22");
			walk.expectFailure(page, "POST", "/api/ai-keys", 409, "add");
			await row(page, "zai").getByRole("button", { name: "Try it and connect" }).click();
			await types(page, row(page, "zai").getByLabel("Models"), "second");
			walk.expectFailure(page, "POST", "/api/ai-keys", 409, "add");
			await row(page, "zai").getByRole("button", { name: "Try it and connect" }).click();
			await expect(note(page, "zai")).toContainText("Replace on that key changes only the key; its models stay: first");
			await expect(note(page, "zai")).toContainText("Save it as a new key");
			await expect(row(page, "zai").getByLabel("Models")).toHaveValue("second");
			assert.deepEqual(await live(), theirs);
			await row(page, "zai").getByRole("button", { name: "Replace Z.ai" }).click();
			await expect(row(page, "zai")).toContainText("Only the key changes. Models: first");
			await types(page, row(page, "zai").getByLabel("New key"), RIGHT);
			await row(page, "zai").getByRole("button", { name: "Try it and replace" }).click();
			await expect(note(page, "zai")).toHaveText("Replaced. The new key works.");
			const [after, ...more] = await live();
			assert(more.length === 0 && after.version === 3);
			assert.deepEqual(after.model_list, ["first"]);
			await expect(row(page, "zai").getByLabel("Models")).toHaveValue("second");
			await expect(row(page, "zai").getByRole("button", { name: "Try it and connect" })).toHaveCount(1);
			await row(page, "zai").getByRole("button", { name: "Save it as a new key" }).click();
			await expect(note(page, "zai")).toHaveText("Connected. The key works.");
			const saved = await live();
			assert.equal(saved.length, 2);
			assert.deepEqual(saved.find((r: { model_list: string[] }) => r.model_list.includes("second"))?.model_list, ["second"]);
			await sound(page);
			await rows`delete from ai_keys where user_id=${user.id} and provider='zai'`;
		}),
	},
	{
		name: "a saved key whose list could not be read",
		needs: ["test and replace"],
		async run(walk) {
			const { page, rows, user, flow } = walk;
			const live = () =>
				rows`select id, version from ai_keys where user_id=${user.id} and provider='kimi' and deleted_at is null`;
			try {
				await flow("settings/ai-keys");
				await opener(page, "kimi").click();
				await types(page, row(page, "kimi").getByLabel("Your key"), RIGHT);
				await types(page, row(page, "kimi").getByLabel("Models"), "first");
				await page.evaluate(() => {
					const real = window.fetch;
					window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
						const body = String(init?.body ?? "");
						if (body.includes('"op":"list"')) {
							window.fetch = real;
							throw new TypeError("Failed to fetch");
						}
						return real(input, init);
					}) as typeof fetch;
				});
				await page.keyboard.press("Enter");
				await expect(note(page, "kimi")).toHaveText("Connected. The list could not be read. Read it again");
				await expect(row(page, "kimi").getByRole("button", { name: "Read it again" })).toBeVisible();
				assert.equal((await live()).length, 1);
				await row(page, "kimi").getByRole("button", { name: "Try it and connect" }).click();
				await expect(note(page, "kimi")).toHaveText(/Connected/);
				assert.equal((await live()).length, 1);
				const again = row(page, "kimi").getByRole("button", { name: "Read it again" });
				if (await again.isVisible()) await again.click();
				await expect(row(page, "kimi").locator(".keys-state")).toHaveText("Connected");
				assert.equal((await live()).length, 1);
				await sound(page);
			} finally {
				await rows`delete from ai_keys where user_id=${user.id} and provider='kimi'`;
			}
		},
	},
	{
		name: "another provider after a saved key whose list could not be read",
		needs: ["a saved key whose list could not be read"],
		async run(walk) {
			const { page, rows, user, flow } = walk;
			const live = () =>
				rows`select id, provider, model_list, version from ai_keys where user_id=${user.id} and provider in ('kimi','zai') and deleted_at is null order by created_at`;
			const dropList = () =>
				page.evaluate(() => {
					const real = window.fetch;
					window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
						const body = String(init?.body ?? "");
						if (body.includes('"op":"list"')) {
							window.fetch = real;
							throw new TypeError("Failed to fetch");
						}
						return real(input, init);
					}) as typeof fetch;
				});
			const twoRows = async (kimiId: string) => {
				const now = await live();
				assert.equal(now.length, 2);
				const kimi = now.find((r: { provider: string }) => r.provider === "kimi");
				const zai = now.find((r: { provider: string }) => r.provider === "zai");
				assert(kimi && zai && kimi.id === kimiId && zai.id !== kimiId);
				assert.deepEqual(kimi.model_list, ["first"]);
				assert.deepEqual(zai.model_list, ["second"]);
				assert(kimi.version === 1 && zai.version === 1);
				await reload(page);
				await expect(row(page, "kimi").locator(".keys-state")).toHaveText("Connected");
				await expect(row(page, "zai").locator(".keys-state")).toHaveText("Connected");
				await opener(page, "kimi").click();
				await expect(row(page, "kimi")).toContainText("Answers for first");
				await opener(page, "zai").click();
				await expect(row(page, "zai")).toContainText("Answers for second");
				// Both rows, each with its own id, version and models, are what they were before the reload.
				assert.deepEqual((await live()).map((r: object) => ({ ...r })), now.map((r: object) => ({ ...r })));
			};
			try {
				for (const read of [true, false]) {
					await rows`delete from ai_keys where user_id=${user.id} and provider in ('kimi','zai')`;
					await flow("settings/ai-keys");
					await opener(page, "kimi").waitFor();
					await opener(page, "kimi").click();
					await types(page, row(page, "kimi").getByLabel("Your key"), RIGHT);
					await types(page, row(page, "kimi").getByLabel("Models"), "first");
					await dropList();
					await page.keyboard.press("Enter");
					await expect(note(page, "kimi")).toHaveText("Connected. The list could not be read. Read it again");
					await expect(row(page, "kimi").getByRole("button", { name: "Read it again" })).toBeVisible();
					const [saved, ...none] = await live();
					assert(none.length === 0 && saved.provider === "kimi" && saved.version === 1);
					const kimiId = saved.id as string;
					if (read) {
						await row(page, "kimi").getByRole("button", { name: "Read it again" }).click();
						await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
						const [same, ...still] = await live();
						assert(still.length === 0 && same.id === kimiId && same.version === 1);
					}
					await opener(page, "zai").click();
					await types(page, row(page, "zai").getByLabel("Your key"), RIGHT2);
					await types(page, row(page, "zai").getByLabel("Models"), "second");
					await page.keyboard.press("Enter");
					await expect(note(page, "zai")).toHaveText(/Connected/);
					await twoRows(kimiId);
					await sound(page);
				}
			} finally {
				await rows`delete from ai_keys where user_id=${user.id} and provider in ('kimi','zai')`;
			}
		},
	},
	{
		name: "a second form opened while the list is still being read",
		needs: ["another provider after a saved key whose list could not be read"],
		async run(walk) {
			const { page, rows, user, flow } = walk;
			const clean = () => rows`delete from ai_keys where user_id=${user.id} and provider in ('kimi','zai')`;
			const live = async () =>
				(
					await rows`select id, provider, model_list, secret_ciphertext, secret_hint, version from ai_keys
						where user_id=${user.id} and provider in ('kimi','zai') and deleted_at is null order by created_at`
				).map((r: object) => ({ ...r }));
			try {
				// Another provider, and the same one closed and opened again. The reading fails, or comes late.
				for (const [second, works] of [["zai", false], ["kimi", false], ["zai", true], ["kimi", true]] as const) {
					await clean();
					await flow("settings/ai-keys");
					await opener(page, "kimi").click();
					await types(page, row(page, "kimi").getByLabel("Your key"), RIGHT);
					await types(page, row(page, "kimi").getByLabel("Models"), "first");
					await holdNextList(page);
					await page.keyboard.press("Enter");
					await listIsHeld(page);
					const [first, ...none] = await live();
					assert(none.length === 0 && first.version === 1 && first.secret_hint === "aa11");
					await opener(page, second).click();
					if (second === "kimi") await opener(page, second).click();
					const [key, models] = [row(page, second).getByLabel("Your key"), row(page, second).getByLabel("Models")];
					await expect(key).toHaveValue("");
					await types(page, key, RIGHT2);
					await types(page, models, "second");
					await letListGo(page, works);
					// The first request is over when the button has its own words again.
					await expect(row(page, second).getByRole("button", { name: "Try it and connect" })).toBeVisible();
					const [said, marks, there] = [await note(page, second).innerText(), await page.locator(".keys [aria-invalid]").count(), await models.evaluate((el) => el === document.activeElement)];
					await models.press("Enter");
					await expect(note(page, second)).toHaveText(/^Connected\./);
					const both = await live();
					assert.equal(both.length, 2);
					assert.deepEqual(both[0], first);
					await expect(note(page, second)).toHaveText("Connected. The key works.");
					const { id, provider, model_list, secret_hint, version } = both[1];
					assert.notEqual(id, first.id);
					assert.deepEqual({ provider, model_list, secret_hint, version }, { provider: second, model_list: ["second"], secret_hint: "bb22", version: 1 });
					// The late answer said nothing in the second form, marked nothing, and left the person in their field.
					assert.deepEqual([said, marks, there], ["", 0, true]);
					await sound(page);
					await reload(page);
					for (const [id, words] of [["kimi", "first"], [second, "second"]] as const) {
						if ((await opener(page, id).getAttribute("aria-expanded")) === "false") await opener(page, id).click();
						await expect(row(page, id)).toContainText(`Answers for ${words}`);
					}
					assert.deepEqual(await live(), both);
				}
			} finally {
				await clean();
			}
		},
	},
	{
		name: "save it as a new key, and again after a lost answer",
		needs: ["two tabs: replaced elsewhere after a lost answer"],
		run: inRefusalTab(async walk => {
			const { page } = walk;
			try {
				for (const lose of ["the save", "the list"]) {
					const first = await lostSave(walk);
					const tab = await secondTab(walk);
					await startReplace(tab, RIGHT2);
					await press(tab, "Try it and replace");
					await expect(note(tab, "kimi")).toHaveText("Replaced. The new key works.");
					await tab.close();
					await types(page, row(page, "kimi").getByLabel("Models"), "second");
					walk.expectFailure(page, "POST", "/api/ai-keys", 409, "add");
					await press(page, "Try it and connect");
					await expect(note(page, "kimi")).toContainText("Save it as a new key");
					await startReplace(page, RIGHT);
					await press(page, "Try it and replace");
					await expect(note(page, "kimi")).toHaveText("Replaced. The new key works.");
					await stillTyped(page, "second");
					if (lose === "the save") await loseNextSave(page);
					else {
						await holdNextList(page);
						void listIsHeld(page).then(() => letListGo(page, false), () => {});
					}
					await press(page, "Save it as a new key");
					await expect(note(page, "kimi")).toContainText(lose === "the save" ? "Try again in a moment" : "The list could not be read");
					const once = await kimi(walk);
					assert.equal(once.length, 2);
					await stillTyped(page, "second");
					// The very same button, with nothing changed.
					await press(page, "Save it as a new key");
					await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
					assert.deepEqual(await kimi(walk), once);
					await reload(page);
					await opener(page, "kimi").click();
					await expect(row(page, "kimi").locator(".keys-saved")).toHaveCount(2);
					const after = await kimi(walk);
					assert.deepEqual(after, once);
					const [old, added] = after;
					assert(old.id === first.id && old.version === 3 && added.id !== first.id && added.version === 1);
					assert.deepEqual([old.model_list, added.model_list], [["first"], ["second"]]);
					await sound(page);
					await cleanKimi(walk);
				}
			} finally {
				await cleanKimi(walk);
			}
		}),
	},
	{
		name: "a form that was changed after it was sent stays open",
		needs: ["a saved key whose list could not be read"],
		async run(walk) {
			const { page, flow } = walk;
			const [key, models] = [row(page, "kimi").getByLabel("Your key"), row(page, "kimi").getByLabel("Models")];
			const another = row(page, "kimi").getByRole("button", { name: "Add another key" });
			const unread = "Connected. The list could not be read. Read it again";
			const newer = "Your key that ends in aa11, for first, is saved. This form was edited after you last sent it.";
			const live = async () => (await kimi(walk)).map((r: object) => ({ ...r }));
			const fill = async (secret: string, words: string) => {
				await types(page, key, secret);
				await types(page, models, words);
			};
			/** Every word is still there. The key is compared here and never printed. */
			const holds = async (secret: string, words: string) => {
				assert.equal(await models.count(), 1, "the form is gone");
				assert.equal(await models.inputValue(), words);
				assert((await key.inputValue()) === secret, "the key that was typed is gone");
			};
			/** One row, also after a reload, and the page shows it. */
			const only = async (words: string, hint: string, version: number) => {
				const now = await live();
				assert.equal(now.length, 1);
				assert.deepEqual([now[0].model_list, now[0].secret_hint, now[0].version, now[0].deleted_at], [[words], hint, version, null]);
				await reload(page);
				await opener(page, "kimi").click();
				await expect(row(page, "kimi").locator(".keys-saved")).toHaveCount(1);
				await expect(row(page, "kimi")).toContainText(`Answers for ${words}`);
				await expect(row(page, "kimi").getByTestId("aik-hint")).toHaveText(hint);
				assert.deepEqual(await live(), now);
			};
			const start = async () => {
				await cleanKimi(walk);
				await flow("settings/ai-keys");
				await opener(page, "kimi").click();
			};
			const variants: Record<string, () => Promise<void>> = {
				async "changed, then only read again"() {
					await fill(RIGHT, "first");
					await holdNextList(page);
					await models.press("Enter");
					await listIsHeld(page);
					await letListGo(page, false);
					await expect(note(page, "kimi")).toHaveText(unread);
					await fill(RIGHT2, "second");
					const before = await live();
					await press(page, "Read it again");
					await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
					await expect(row(page, "kimi").locator(".keys-saved")).toHaveCount(1);
					await holds(RIGHT2, "second");
					await expect(row(page, "kimi")).toContainText(newer);
					assert.deepEqual(await live(), before);
					assert(before.length === 1 && before[0].version === 1 && before[0].secret_hint === "aa11");
					await sound(page);
					// The next save changes that same row.
					await models.press("Enter");
					await expect(note(page, "kimi")).toContainText("this took its place");
					await expect(another).toBeVisible();
					await expect(row(page, "kimi")).not.toContainText("edited after you last sent it");
					assert.equal((await live())[0].id, before[0].id);
					await only("second", "bb22", 2);
				},
				async "changed, and typed back to the same"() {
					await fill(RIGHT, "first");
					await holdNextList(page);
					await models.press("Enter");
					await listIsHeld(page);
					await letListGo(page, false);
					await expect(note(page, "kimi")).toHaveText(unread);
					await fill(RIGHT2, "second");
					await fill(RIGHT, "first");
					const before = await live();
					await press(page, "Read it again");
					await expect(row(page, "kimi").locator(".keys-saved")).toHaveCount(1);
					await holds(RIGHT, "first");
					// True for these words too: it says what is saved and what was not sent, not that they differ.
					await expect(row(page, "kimi")).toContainText(newer);
					await expect(row(page, "kimi")).not.toContainText("not saved");
					await sound(page);
					// The same again writes nothing, and the page does not say that something took a place.
					await models.press("Enter");
					await expect(another).toBeVisible();
					await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
					await expect(models).toHaveCount(0);
					assert.deepEqual(await live(), before);
					await only("first", "aa11", 1);
				},
				async "changed while the list is still being read"() {
					await fill(RIGHT, "first");
					await holdNextList(page);
					await models.press("Enter");
					await listIsHeld(page);
					await fill(RIGHT2, "second");
					await letListGo(page, true);
					await expect(row(page, "kimi").locator(".keys-saved")).toHaveCount(1);
					await expect(row(page, "kimi").getByRole("button", { name: "Try it and connect" })).toBeVisible();
					await holds(RIGHT2, "second");
					await expect(row(page, "kimi")).toContainText(newer);
					await focused(models);
					await sound(page);
					await models.press("Enter");
					await expect(note(page, "kimi")).toContainText("this took its place");
					await expect(another).toBeVisible();
					await only("second", "bb22", 2);
				},
				async "an old list is not a reading"() {
					await fill(RIGHT, "first");
					await loseNextSave(page);
					await models.press("Enter");
					await expect(note(page, "kimi")).toContainText("Try again in a moment");
					await types(page, key, WRONG);
					await key.press("Enter");
					await expect(note(page, "kimi")).toContainText("What you sent before was saved after all");
					await fill(RIGHT2, "second");
					await holdNextList(page);
					await models.press("Enter");
					await listIsHeld(page);
					await letListGo(page, false);
					await expect(note(page, "kimi")).toHaveText(unread);
					await holds(RIGHT2, "second");
					// Nothing was changed since, so a real reading ends the form.
					await press(page, "Read it again");
					await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
					await expect(another).toBeVisible();
					await expect(models).toHaveCount(0);
					await only("second", "bb22", 2);
				},
				async "unchanged, sent again"() {
					await fill(RIGHT, "first");
					await holdNextList(page);
					await models.press("Enter");
					await listIsHeld(page);
					await letListGo(page, false);
					await expect(note(page, "kimi")).toHaveText(unread);
					await holds(RIGHT, "first");
					await press(page, "Try it and connect");
					await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
					await expect(another).toBeVisible();
					await expect(models).toHaveCount(0);
					await only("first", "aa11", 1);
				},
			};
			try {
				for (const run of Object.values(variants)) {
					await start();
					await run();
				}
			} finally {
				await cleanKimi(walk);
			}
		},
	},
	{
		name: "a late Replace leaves the Replace form that was opened after it",
		needs: ["a saved key whose list could not be read"],
		async run(walk) {
			const { page, flow } = walk;
			try {
				await cleanKimi(walk);
				await flow("settings/ai-keys");
				await opener(page, "kimi").click();
				await types(page, row(page, "kimi").getByLabel("Your key"), RIGHT);
				await types(page, row(page, "kimi").getByLabel("Models"), "first");
				await page.keyboard.press("Enter");
				await expect(note(page, "kimi")).toHaveText("Connected. The key works.");
				await startReplace(page, RIGHT2);
				await holdNextList(page);
				await page.keyboard.press("Enter");
				await listIsHeld(page);
				await press(page, "Keep the old key");
				await startReplace(page, RIGHT);
				await letListGo(page, true);
				await expect(note(page, "kimi")).toHaveText("Replaced. The new key works.");
				await expect(row(page, "kimi").getByTestId("aik-hint")).toHaveText("bb22");
				const field = row(page, "kimi").getByLabel("New key");
				assert.equal(await field.count(), 1, "the second form is gone");
				assert((await field.inputValue()) === RIGHT, "what was typed is gone");
				// Its own finish closes it.
				await field.press("Enter");
				await expect(field).toHaveCount(0);
				await reload(page);
				await opener(page, "kimi").click();
				await expect(row(page, "kimi").getByTestId("aik-hint")).toHaveText("aa11");
				const [now, ...more] = await kimi(walk);
				assert(more.length === 0 && now.version === 3 && now.secret_hint === "aa11");
			} finally {
				await cleanKimi(walk);
			}
		},
	},
	{
		name: "whose key answered",
		needs: ["test and replace"],
		async run(walk) {
			const { page, rows, user, other } = walk;
			const made: string[] = [];
			const save = async (id: string, byok: boolean) => {
				const [{ out }] = await rows`select chat_thread(${id},'save',${JSON.stringify({ title: "Keys walk", user: "Hello", assistant: "Hi", model: MODEL, intensity: "fast", provider: byok ? "xai" : "deepinfra", byok })}::text::jsonb) as out`;
				const [message] = await rows`select id from messages where conversation_id=${out.id} and role='assistant'`;
				made.push(out.id);
				return message.id as string;
			};
			const [own, tempo, theirs] = [await save(user.id, true), await save(user.id, false), await save(other.id, true)];
			assert.deepEqual((await flowKeys(page, "answered", { messageIds: [tempo, theirs, own], u: other.id })).data, {
				answers: [
					{ messageId: tempo, whose: "tempo", provider: "deepinfra" },
					{ messageId: own, whose: "yours", provider: "xai" },
				],
			});
			await inRefusalTab(async ({ page: tab, flow }) => {
				await flow("settings/ai-keys");
				walk.expectFailure(tab, "POST", "/api/flow/keys", 400, "answered");
				assert.deepEqual(await flowKeys(tab, "answered", { messageIds: [] }), { status: 400, data: { error: "validation" } });
			})(walk);
			// Made-up chats of this step only: later steps look at the newest chat.
			for (const id of made) {
				await rows`delete from messages where conversation_id=${id}`;
				await rows`delete from conversations where id=${id}`;
			}
			await page.locator(".keys").waitFor();
		},
	},
	{
		name: "remove asks once",
		needs: ["test and replace"],
		async run(walk) {
			const { page, width, rows, flow } = walk;
			await flow("settings/ai-keys");
			await opener(page, "xai").click();
			await row(page, "xai").getByRole("button", { name: "Remove xAI" }).focus();
			await page.keyboard.press("Enter");
			await focused(row(page, "xai").getByRole("button", { name: "Keep it" }));
			await sound(page);
			await page.keyboard.press("Enter");
			await focused(row(page, "xai").getByRole("button", { name: "Remove xAI" }));
			assert.equal((await mine(walk))[0].deleted_at, null);
			await page.keyboard.press("Enter");
			await page.keyboard.press("Tab");
			await focused(row(page, "xai").getByRole("button", { name: "Yes, remove it" }));
			await page.keyboard.press("Enter");
			await expect(note(page, "xai")).toHaveText("Your xAI key was removed. Tempo’s own AI answers again.");
			await page.getByTestId("aik-empty").waitFor();
			await focused(opener(page, "xai"));
			await sound(page);
			const [gone, ...rest] = await mine(walk);
			assert.equal(rest.length, 0);
			assert(gone.deleted_at !== null && gone.secret_ciphertext === null);
			await reload(page);
			await page.getByTestId("aik-empty").waitFor();
			assert.notEqual((await order(page))[0], "xai");
			// The other tester's key is still there.
			const [theirs] = await rows`select deleted_at from ai_keys where id=${planted(width)}`;
			assert.equal(theirs.deleted_at, null);
		},
	},
	{
		// No `needs`: it also runs when a step before it failed, so the walk at the other width starts clean.
		name: "the other tester's key goes again",
		async run(walk) {
			await cleanPlanted(walk);
			const [theirs] = await walk.rows`select deleted_at, secret_ciphertext from ai_keys where id=${planted(walk.width)}`;
			assert(!theirs || (theirs.deleted_at !== null && theirs.secret_ciphertext === null));
		},
	},
];

if (import.meta.main) await main();

async function main() {
	const port = (name: string, fallback: number) => Number(process.env[name] || fallback);
	const ports = {
		web: port("TEMPO_WALK_WEB_PORT", 3180),
		pg: port("TEMPO_WALK_PG_PORT", 55580),
		insforge: port("TEMPO_WALK_INSFORGE_PORT", 47280),
		provider: port("TEMPO_WALK_CONVEX_PORT", 47281),
	};
	const root = mkdtempSync(join(tmpdir(), "tempo-keys-"));
	const output = join("playwright-report", root.split("/").at(-1)!);
	mkdirSync(output, { recursive: true });
	const pg = (tool: string) => (process.env.PG_BIN ? join(process.env.PG_BIN, tool) : tool);
	const service = crypto.randomUUID();
	const sealing = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
	const beta = `http://localhost:${ports.web}`;
	const env = {
		PATH: process.env.PATH,
		HOME: root,
		NEXT_TELEMETRY_DISABLED: "1",
		TEMPO_SURFACE: "invite-beta",
		BETA_ALLOWLIST_EMAILS: "local@example.invalid",
		NEXT_PUBLIC_DATA_BACKEND: "insforge",
		NEXT_PUBLIC_INSFORGE_URL: `https://127.0.0.1:${ports.insforge}`,
		NEXT_PUBLIC_INSFORGE_ANON_KEY: "local-test",
		NEXT_PUBLIC_CONVEX_URL: `http://127.0.0.1:${ports.provider}`,
		NODE_EXTRA_CA_CERTS: join(root, "local.crt"),
	};
	function run(...cmd: string[]) {
		const result = Bun.spawnSync(cmd, { env, stdout: "pipe", stderr: "pipe" });
		if (!result.success) throw Error(`${cmd.slice(0, 5).join(" ")} exited ${result.exitCode}`);
	}
	const connect = (database: string, max = 1) =>
		new SQL({ adapter: "postgres", path: `${root}/.s.PGSQL.${ports.pg}`, username: "postgres", database, max });
	let failed = false;
	const results: [string, string][] = [];
	function report(name: string, problem = "") {
		results.push([name, problem || "PASS"]);
		if (problem) failed = true;
		console.log(problem ? `FAIL ${name} — ${problem}` : `PASS ${name}`);
	}
	/** Where it failed. Never the values. */
	function where(error: unknown) {
		const { message = "", stack = "" } = error as Error;
		const lines = [...stack.matchAll(/keys\.ts:(\d+)/g)].map((m) => m[1]).slice(0, 3).join(" < ");
		const target = /(?:waiting for|Locator:)\s*(.+)/.exec(message.replaceAll(/\x1b\[[0-9;]*m/g, ""))?.[1].slice(0, 140);
		return [/^(HTTP|overflow|no focus) .*/.exec(message)?.[0] ?? "failed", target && `on ${target}`, `at line ${lines}`].filter(Boolean).join(" ");
	}

	/** The provider, as the web server's own request reached it. */
	const asked: { path: string; key: string; model: string; words: string }[] = [];
	const errors: string[] = [];
	const users = new Map<string, { id: string; email: string; emailVerified: boolean }>();
	const sessions = new Map<string, string>();
	const inbox = new Map<string, string>();
	const stops: (() => unknown)[] = [];
	try {
		if (Bun.version !== "1.3.9") throw Error("requires Bun 1.3.9");
		for (const name of [".env", ".env.local", ".env.production", ".env.production.local"])
			if (existsSync(join("apps/web", name))) throw Error("use a checkout without apps/web/" + name);
		run("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", root + "/local.key", "-out", env.NODE_EXTRA_CA_CERTS,
			"-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1,DNS:localhost,DNS:*.example.com");
		if (!process.env.TEMPO_WALK_KEEP_BUILD) run("bun", "run", "--cwd", "apps/web", "build");

		run(pg("initdb"), "-D", root + "/data", "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
		run(pg("pg_ctl"), "-D", root + "/data", "-l", root + "/pg.log", "-o", `-k '${root}' -h '' -p ${ports.pg}`, "-w", "start");
		stops.push(() => run(pg("pg_ctl"), "-D", root + "/data", "-m", "fast", "stop"));
		const first = connect("postgres");
		await first`create database tempo_test`;
		await first.close();
		const setup = connect("tempo_test");
		await setup.unsafe(await Bun.file("scripts/insforge-local/stub.sql").text()).simple();
		await setup`set role project_admin`;
		for (const name of readdirSync("insforge/migrations").filter((n) => n.endsWith(".sql")).sort())
			await setup.unsafe(await Bun.file("insforge/migrations/" + name).text()).simple();
		await setup.close();
		const db = connect("tempo_test", 8);
		stops.push(() => db.close());
		for (const name of ["a", "b"]) {
			const user = { id: crypto.randomUUID(), email: `${name}-keys@example.invalid`, emailVerified: true };
			users.set(name, user);
			await db`insert into auth.users(id,email,email_verified) values(${user.id},${user.email},true)`;
			await db`update account_gate set approval_status='approved' where user_id=${user.id}`;
			await db`delete from profiles where user_id=${user.id}`;
		}

		const provider = serve({
			hostname: "127.0.0.1",
			port: ports.provider,
			async fetch(req) {
				const key = req.headers.get("authorization")?.slice(7) ?? "";
				const body = (await req.json()) as { model: string; messages: { content: string }[] };
				const words = body.messages.at(-1)!.content;
				asked.push({ path: new URL(req.url).pathname, key, model: body.model, words });
				if (key === HIDDEN) return Response.json({ error: { message: "Invalid API key" } });
				if (key === HALF) return new Response('{"choices":[{"index":0,"mess');
				if (![RIGHT, RIGHT2].includes(key)) return Response.json({ error: `Incorrect API key provided: ${key}` }, { status: 400 });
				return Response.json({
					choices: [{ index: 0, message: { role: "assistant", content: "Hello from the stand-in." }, finish_reason: "stop" }],
					usage: { prompt_tokens: 5, completion_tokens: 6, total_tokens: 11 },
				});
			},
		});
		stops.push(() => provider.stop(true));
		// A provider at the person's own address: https, with a certificate for that name.
		const elsewhere = serve({
			hostname: "127.0.0.1",
			port: 0,
			tls: { cert: await Bun.file(env.NODE_EXTRA_CA_CERTS).text(), key: await Bun.file(root + "/local.key").text() },
			async fetch(req) {
				const body = (await req.json()) as { model: string; messages: { content: string }[] };
				asked.push({ path: `${req.headers.get("host")}${new URL(req.url).pathname}`, key: req.headers.get("authorization")?.slice(7) ?? "", model: body.model, words: body.messages.at(-1)!.content });
				return Response.json({ choices: [{ message: { role: "assistant", content: "Hello from elsewhere." } }], usage: { prompt_tokens: 5, completion_tokens: 6 } });
			},
		});
		stops.push(() => elsewhere.stop(true));

		// Only sign-in is simulated. Every function and row rule runs in the throwaway Postgres.
		const insforge = serve({
			hostname: "127.0.0.1",
			port: ports.insforge,
			tls: { cert: await Bun.file(env.NODE_EXTRA_CA_CERTS).text(), key: await Bun.file(root + "/local.key").text() },
			async fetch(req) {
				const url = new URL(req.url);
				const headers = {
					"Access-Control-Allow-Origin": beta,
					"Access-Control-Allow-Headers": req.headers.get("access-control-request-headers") || "authorization,content-type",
					"Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
				};
				const json = (value: unknown, status = 200) => Response.json(value, { headers, status });
				if (req.method === "OPTIONS") return new Response(null, { headers, status: 204 });
				const token = req.headers.get("authorization")?.slice(7) ?? "";
				try {
					const body = await req.json().catch(() => ({}));
					if (url.pathname === "/api/auth/email/send-otp") {
						inbox.set(body.email, String(randomInt(1_000_000)).padStart(6, "0"));
						return json({ success: true });
					}
					if (url.pathname === "/api/auth/sessions" && req.method === "POST") {
						const user = [...users.values()].find((u) => u.email === body.email);
						if (!user || !body.otp || inbox.get(body.email) !== body.otp) return json({}, 401);
						inbox.delete(body.email);
						const exp = Math.floor(Date.now() / 1000) + 3600;
						const accessToken = `e30.${Buffer.from(JSON.stringify({ sub: user.id, exp })).toString("base64url")}.${crypto.randomUUID()}`;
						sessions.set(accessToken, user.id);
						return json({ user, accessToken, refreshToken: crypto.randomUUID() });
					}
					const user = [...users.values()].find((u) => u.id === sessions.get(token));
					const admin = token === service && url.pathname.startsWith("/api/database/rpc/");
					if (!user && !admin) return json({ message: "signed out" }, 401);
					if (url.pathname === "/api/auth/sessions/current") return json({ user });
					const { sql, params } = toSql(url, req.method, body);
					const result = await db.begin(async (tx) => {
						if (admin) await tx`set local role project_admin`;
						else {
							await tx`set local role authenticated`;
							await tx`select set_config('request.jwt.claim.sub',${user!.id},true), set_config('request.jwt.claim.role','authenticated',true)`;
						}
						const [out] = await tx.unsafe(sql, params);
						return out.result;
					});
					return json(req.headers.get("accept")?.includes("vnd.pgrst.object") ? result[0] : result);
				} catch (error) {
					errors.push(`${req.method} ${url.pathname} ${(error as Error).name}`);
					return json({ message: "local database error" }, 400);
				}
			},
		});
		stops.push(() => insforge.stop(true));

		// The web server's network: this machine, and the addresses of xAI, Kimi and Z.ai, which are the stand-in. Everything else fails.
		// Names under example.com: turns-* has a public address the first time and this machine's own address after that.
		// The others are always public. A connection to that public address reaches the stand-in; every lookup and every
		// connection is written down. No part of the app knows about this.
		await Bun.write(
			root + "/network.cjs",
			`const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
	const url = new URL(input instanceof Request ? input.url : String(input));
	if (["127.0.0.1", "localhost"].includes(url.hostname)) return real(input, init);
	if (["api.grok.com", "api.moonshot.ai", "api.z.ai"].includes(url.host)) return real("http://127.0.0.1:${ports.provider}" + url.pathname, init);
	return Promise.reject(new TypeError("fetch failed"));
};
const dns = require("node:dns/promises"), https = require("node:https"), fs = require("node:fs");
const say = (what, name, address) => fs.appendFileSync("${root}/wire.log", [what, name, address].join(" ") + "\\n");
const [lookup, request, turned] = [dns.lookup, https.request, new Set()];
dns.lookup = async (name, options) => {
	if (!name.endsWith(".example.com")) return lookup(name, options);
	const address = turned.has(name) ? "127.0.0.1" : "${PUBLIC}";
	if (name.startsWith("turns-")) turned.add(name);
	say("lookup", name, address);
	return [{ address, family: 4 }];
};
https.request = (options, ...rest) => {
	if (!options?.servername?.endsWith(".example.com")) return request(options, ...rest);
	say("connect", options.servername, options.host);
	return request({ ...options, host: "127.0.0.1", port: options.host === "${PUBLIC}" ? ${elsewhere.port} : 1 }, ...rest);
};
require("node:module").syncBuiltinESMExports();`,
		);
		const child = Bun.spawn(["apps/web/node_modules/.bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "-p", String(ports.web)], {
			env: { ...env, NODE_OPTIONS: `--require ${root}/network.cjs`, INSFORGE_API_KEY: service, BYOK_ENCRYPTION_KEY: sealing },
			stdout: Bun.file(join(root, "web.log")),
			stderr: Bun.file(join(root, "web.err")),
		});
		stops.push(async () => {
			child.kill();
			await child.exited;
		});
		for (let i = 0; !(await fetch(beta + "/api/health").then((r) => r.ok, () => false)); i++) {
			if (child.exitCode !== null || i > 100) throw Error("the web server did not start");
			await Bun.sleep(300);
		}
		report("servers");
		const browser = await chromium.launch({ executablePath: Bun.which("chromium") ?? undefined });
		stops.push(() => browser.close());

		/** Chat's Settings: the model's name in the list says whose key it uses. Then the chat is there again. */
		const pickModel = async (page: Page, model: string) => {
			const settings = page.locator(".coach-head").getByRole("button", { name: "Settings", exact: true });
			await settings.click();
			await page.getByRole("combobox", { name: "Model", exact: true }).click();
			const option = page.locator(`[role=option][data-value="${model}"]`);
			await expect(option).toHaveText(/your key/);
			await option.click();
			await expect(page.getByRole("combobox", { name: "Model", exact: true })).toHaveAttribute("data-value", model);
			await settings.click();
		};
		const chat: AreaStep = {
			name: "an answer in chat used the person's key",
			async run({ page, rows, user }) {
				const words = `Hello from ${user.email}`;
				await page.goto(beta + "/chat");
				await page.locator("[data-component=Composer] textarea").waitFor();
				const label = page.locator(".coach-used");
				await pickModel(page, MODEL);
				await types(page, page.locator("[data-component=Composer] textarea"), words);
				await page.getByRole("button", { name: "Send", exact: true }).click();
				await page.locator(".tp-msg__text").filter({ hasText: "Hello from the stand-in." }).waitFor();
				await expect(label).toContainText("your key");
				if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow chat");
				const sent = asked.filter((a) => a.words === words);
				assert.equal(sent.length, 1);
				assert(sent[0].key === RIGHT2 && sent[0].path === "/v1/chat/completions" && sent[0].model === MODEL);
				const [saved] = await rows`select id, byok, provider from messages where user_id=${user.id} and role='assistant' and content like 'Hello from the stand-in.%'`;
				assert.deepEqual((await flowKeys(page, "answered", { messageIds: [saved.id] })).data.answers, [{ messageId: saved.id, whose: "yours", provider: "xai" }]);
			},
		};
		const own: AreaStep = {
			name: "a custom address: one lookup, and only that address",
			async run({ page, rows, user, width, flow }) {
				const wire = async (name: string) =>
					(await Bun.file(join(root, "wire.log")).text().catch(() => "")).split("\n").filter((line) => line.includes(` ${name} `));
				const turns = `turns-${width}.example.com`;
				await flow("settings/ai-keys");
				const form = row(page, "custom");
				await opener(page, "custom").click();
				await types(page, form.getByLabel("Address"), `https://${turns}/v1`);
				await types(page, form.getByLabel("Name", { exact: true }), "Elsewhere");
				await types(page, form.getByLabel("Your key"), RIGHT);
				await types(page, form.getByLabel("Models"), "turns-model");
				await page.keyboard.press("Enter");
				await expect(note(page, "custom")).toHaveText("Connected. The key works.");
				const once = [`lookup ${turns} ${PUBLIC}`, `connect ${turns} ${PUBLIC}`];
				assert.deepEqual(await wire(turns), once);
				assert.equal(asked.at(-1)!.path, `${turns}/v1/chat/completions`);
				const before = asked.length;
				// Now the name points at this machine.
				await form.getByRole("button", { name: "Test Elsewhere" }).click();
				await expect(note(page, "custom")).toContainText("That address can’t be used");
				await sound(page);
				assert.deepEqual(await wire(turns), [...once, `lookup ${turns} 127.0.0.1`]);
				assert.equal(asked.length, before);

				// An answer in Chat goes the same way.
				const steady = `steady-${width}.example.com`;
				const added = await call(page, { op: "add", provider: "custom", label: "Steady", key: RIGHT2, models: "steady-model", baseUrl: `https://${steady}/v1` });
				assert.equal(added.status, 200);
				const words = `Hello elsewhere from ${width}`;
				await page.goto(beta + "/chat");
				await page.locator("[data-component=Composer] textarea").waitFor();
				await pickModel(page, "steady-model");
				await types(page, page.locator("[data-component=Composer] textarea"), words);
				await page.getByRole("button", { name: "Send", exact: true }).click();
				await page.locator(".tp-msg__text").filter({ hasText: "Hello from elsewhere." }).waitFor();
				await expect(page.locator(".coach-used").last()).toContainText("your key");
				const sent = asked.filter((a) => a.words === words);
				assert.equal(sent.length, 1);
				assert.deepEqual(sent[0], { path: `${steady}/v1/chat/completions`, key: RIGHT2, model: "steady-model", words });
				assert.deepEqual(await wire(steady), [`lookup ${steady} ${PUBLIC}`, `connect ${steady} ${PUBLIC}`]);
				// Made-up rows of this step only: the next one counts the rows.
				await rows`delete from ai_keys where user_id=${user.id} and provider='custom'`;
			},
		};
		const at = steps.findIndex((s) => s.name === "remove asks once");
		const all = [...steps.slice(0, at), chat, own, ...steps.slice(at)];

		const walk = async (width: number, name: string) => {
			const user = users.get(name)!;
			const other = users.get(name === "a" ? "b" : "a")!;
			const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width, height: width === 390 ? 844 : 900 }, serviceWorkers: "block" });
			context.setDefaultTimeout(30_000);
			await context.route("**/*", (r) => ([beta, env.NEXT_PUBLIC_INSFORGE_URL].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort()));
			let failures: InjectedFailures | undefined;
			const { newPage } = pageRecorder(event => report(`${width} diagnostics`, event), () => failures);
			const page = await newPage(context);
			const button = (label: string) => page.getByRole("button", { name: label, exact: true }).first();
			const flow = async (path: string) => {
				const response = await page.goto(`${beta}/${path}`);
				if (response?.status() !== 200) throw Error("HTTP " + response?.status());
				await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
			};
			const area = {
				page,
				width,
				beta,
				user,
				other,
				flow,
				button,
				rows: db,
			} as unknown as AreaWalk;
			const signIn: AreaStep = {
				name: "sign in",
				async run() {
					await page.goto(beta + "/sign-in");
					await page.locator("input[type=email]").fill(user.email);
					await page.locator("#age-statement").check();
					await button("Request sign-in code").click();
					await page.locator("#otp-code").waitFor();
					await page.locator("#otp-code").fill(inbox.get(user.email)!);
					await button("Verify code").click();
					await firstUse(page);
					await page.locator(".tf input[name=name]").fill("Walk");
					await button("Start my day").click();
					await page.locator("[data-screen=today] fieldset[aria-busy=false]").waitFor();
				},
			};
			let stopped = "";
			for (const step of [signIn, ...all]) {
				// Every step builds on the ones before it.
				if (stopped) {
					report(`${width} ${step.name}`, `NOT RUN, after "${stopped}"`);
					continue;
				}
				let problem = "";
				failures = new InjectedFailures();
				try {
					await step.run({ ...area, newPage, expectFailure: failures.expectFailure, failRoute: failures.failRoute });
				} catch (error) {
					problem = where(error);
					stopped = step.name;
				} finally {
					failures = undefined;
				}
				await page
					.screenshot({ path: join(output, `${width}-${step.name.replaceAll(/[^a-z0-9]+/gi, "-")}.jpg`), quality: 82, fullPage: true, mask: [page.locator("#otp-code,input[type=password]")] })
					.catch(() => (problem ||= "no screenshot"));
				report(`${width} ${step.name}`, problem);
			}
			// The steps after a failed one do not run here, so not the last one either.
			await cleanPlanted(area);
			await context.close();
		};
		await walk(1280, "a");
		await walk(390, "b");

		// Two tabs at the same moment, for certain: the second write waits in the database until the first one is in.
		try {
			const u = users.get("a")!.id;
			const ask = (sql: typeof db, op: string, a: object) => sql`select ai_key(${u},${op},${JSON.stringify(a)}::text::jsonb) as out`.then(([r]) => r.out);
			const form = (id: string, turn: number, words: string) => ({ id, provider: "kimi", label: "Race", base_url: "https://api.example.com/v1", models: [words], sealed: words, hint: words.slice(0, 4), mark: words.charCodeAt(0).toString(16).repeat(32), turn });
			for (const [name, first, second, answers, left] of [
				["replace, then the same form", "replace", "same", { changed: true }, "theirs"],
				["replace, then a changed form", "replace", "edited", { changed: true }, "theirs"],
				["remove, then a changed form", "remove", "edited", { changed: true }, null],
				["a changed form, then replace", "edited", "replace", { stale: true }, "edited"],
				["a changed form, then remove", "edited", "remove", { stale: true }, "edited"],
			] as const) {
				const id = crypto.randomUUID();
				await ask(db, "add", form(id, 1, "same"));
				const does = (sql: typeof db, what: string) =>
					what === "replace" || what === "remove" ? ask(sql, what, { id, version: 1, sealed: "theirs", hint: "thrs" }) : ask(sql, "add", form(id, 2, what));
				let late: Promise<unknown> | undefined;
				let waited = false;
				await db.begin(async (tx) => {
					await does(tx as unknown as typeof db, first);
					late = does(db, second).then((out) => out);
					late.catch(() => {});
					for (let i = 0; !waited && i < 100; i++) {
						await Bun.sleep(50);
						waited = (await db`select 1 from pg_stat_activity where wait_event_type='Lock' and query like '%ai_key(%'`).length > 0;
					}
				});
				assert(waited, "the second one did not wait");
				assert.deepEqual(await late, answers, name);
				const [now] = await db`select secret_ciphertext, version from ai_keys where id=${id}`;
				assert.deepEqual({ ...now }, { secret_ciphertext: left, version: 2 }, name);
			}
			await db`delete from ai_keys where user_id=${u} and label='Race'`;
			report("two writes at the same moment, in the database");
		} catch (error) {
			report("two writes at the same moment, in the database", where(error));
		}
		const log = (await Bun.file(join(root, "web.log")).text()) + (await Bun.file(join(root, "web.err")).text());
		report("no key in the server's log", [...INVENTED, service, sealing].some((word) => log.includes(word)) ? "found one" : "");
		report("no database errors", [...new Set(errors)].join("; "));
	} catch (error) {
		report("walk", (error as Error).message.split("\n")[0].slice(0, 160));
	} finally {
		await Bun.write(join(output, "results.json"), JSON.stringify(results, null, 2));
		console.log(output);
		for (const stop of stops.reverse()) await stop();
		rmSync(root, { recursive: true });
	}
	process.exit(failed ? 1 : 0);
}
