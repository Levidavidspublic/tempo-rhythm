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
const MODEL = "gpt-5.4-mini";
/** Stands for any public address. Nothing is ever sent to it: see `network.cjs` below. */
const PUBLIC = "93.184.215.14";
/** A key of the other tester, put straight in the database. */
const planted = (width: number) => `00000000-0000-4000-9000-${String(width).padStart(12, "0")}`;

/** Takes the other tester's key away again. A second time changes nothing. */
const cleanPlanted = ({ rows, other, width }: AreaWalk) =>
	rows`select ai_key(${other.id},'remove',${JSON.stringify({ id: planted(width) })}::text::jsonb)`;

const jobs = (page: Page) => page.locator(".who-row");
const button = (page: Page, name: string) => page.locator(".who").getByRole("button", { name, exact: true });
const select = (page: Page, name: string) => page.locator(".who").getByRole("combobox", { name, exact: true });
const note = (page: Page) => page.locator(".who-editor output");
const field = (page: Page, name: string) => page.locator(".who").getByLabel(name, { exact: true });
const keyField = (page: Page) => field(page, "API key");
const saved = "Key saved. Choose a model and save this job.";
const uncertain = "Reload to see what was saved";
async function pick(page: Page, name: string, value: string) {
	await select(page, name).click();
	await page.locator(`[role=option][data-value="${value}"]`).click();
	await expect(select(page, name)).toHaveAttribute("data-value", value);
}
async function openProvider(page: Page, id: string) {
	await jobs(page).first().click();
	if ((await select(page, "Provider").getAttribute("data-value")) !== id) await pick(page, "Provider", id);
}
async function fill(page: Page, label: string, key: string) {
	await field(page, "Name").fill(label);
	await expect(keyField(page)).toHaveAttribute("type", "password");
	await keyField(page).fill(key);
}
async function stillTyped(page: Page, label: string, key = RIGHT) {
	assert((await keyField(page).inputValue()) === key, "the typed key is gone");
	await expect(field(page, "Name")).toHaveValue(label);
}
async function remove(page: Page) {
	await button(page, "Remove key").click();
	await button(page, "Yes, remove it").click();
	await expect(note(page)).toContainText("Key removed");
}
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
			for (const el of document.querySelectorAll<HTMLElement>(".who button, .who input, .who p, .who span, .who output"))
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
const trial = ({ rows, user }: AreaWalk) =>
	rows`select id, label, model_list, secret_ciphertext, secret_hint, version, deleted_at from ai_keys
		where user_id=${user.id} and provider='deepseek' order by created_at`;
async function start(walk: AreaWalk) {
	await walk.flow("settings/ai-keys");
	await openProvider(walk.page, "deepseek");
}
async function lostSave(walk: AreaWalk) {
	const { page } = walk;
	await start(walk);
	await fill(page, "First", RIGHT);
	await loseNextSave(page);
	await button(page, "Save key").click();
	await expect(note(page)).toContainText(uncertain);
	await stillTyped(page, "First");
	const [lost, ...none] = await trial(walk);
	assert(none.length === 0 && lost.version === 1 && lost.secret_hint === "aa11");
	return lost;
}
async function secondTab({ page, beta }: AreaWalk) {
	const tab = await page.context().newPage();
	await tab.goto(`${beta}/settings/ai-keys`);
	await openProvider(tab, "deepseek");
	await expect(select(tab, "Key")).toContainText("First · …aa11");
	return tab;
}
function scenario(name: string, check: (walk: AreaWalk) => Promise<void>): AreaStep {
	return { name, needs: ["test and replace"], async run(walk) {
		try {
			await check(walk);
			await sound(walk.page);
		} finally {
			await walk.rows`delete from ai_keys where user_id=${walk.user.id} and provider='deepseek'`;
		}
	} };
}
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
	await expect(jobs(page)).toHaveCount(4);
}

export const steps: AreaStep[] = [
	{
		name: "list from Settings, without the other tester's key",
		async run(walk) {
			const { page, width, flow, rows, other } = walk;
			await rows`select ai_key(${other.id},'add',${JSON.stringify({ id: planted(width), provider: "groq", label: "Private key", base_url: "https://api.groq.com/openai/v1", models: [MODEL], sealed: "invented", hint: "zz99" })}::text::jsonb)`;
			await flow("settings");
			const entry = page.locator(".settings-list button").filter({ hasText: "Who answers?" });
			await expect(entry).toHaveCount(1);
			await entry.click();
			await expect(page).toHaveURL(/\/settings\/ai-keys$/);
			for (const again of [false, true]) {
				if (again) await reload(page);
				await expect(jobs(page)).toHaveCount(4);
				for (const job of ["Chat", "Plans and lists", "Voice", "Agents"])
					await expect(jobs(page).filter({ hasText: job })).toContainText("Tempo");
				await expect(page.getByText("Other saved keys")).toHaveCount(0);
				await expect(page.locator(".who")).not.toContainText("zz99");
				assert.deepEqual((await call(page, { op: "list", u: other.id })).data.keys, []);
				await expect(page.getByText("Private key")).toHaveCount(0);
			}
			const { data } = await flowKeys(page, "providers", { u: other.id, userId: other.id });
			assert(data.providers.every((p: { connected: boolean }) => !p.connected));
			for (const input of [{ op: "remove" }, { op: "replace", key: RIGHT }, { op: "test" }]) {
				const answer = await call(page, { ...input, id: planted(width), u: other.id });
				assert(answer.data.removed === false || answer.data.code === "missing" || answer.data.reason === "missing");
			}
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
			const chat = jobs(page).first();
			await chat.focus();
			await page.keyboard.press("Enter");
			await focused(chat);
			await expect(chat).toHaveAttribute("aria-expanded", "true");
			await page.keyboard.press("Tab");
			await focused(select(page, "Provider"));
			await pick(page, "Provider", "openai");
			// Saving and testing are separate now. A failed test must never select this key for Chat.
			for (const [key, words] of [[WRONG, "didn’t accept this key"], [HIDDEN, "didn’t accept this key"], [HALF, "can’t tell if this key works"]]) {
				await fill(page, "Rejected", key);
				await keyField(page).press("Enter");
				await expect(note(page)).toHaveText(saved);
				await button(page, "Test key").click();
				await expect(note(page)).toContainText(words);
				await seen(note(page));
				await expect(chat).toContainText("Tempo");
				await sound(page);
				await remove(page);
				const [gone] = await mine(walk);
				assert(gone.deleted_at !== null && gone.secret_ciphertext === null);
				await walk.rows`delete from ai_keys where user_id=${walk.user.id} and label='Rejected' and deleted_at is not null`;
				assert.equal((await mine(walk)).length, 0);
			}
			await reload(page);
			await expect(chat).toContainText("Tempo");
		},
	},
	{
		name: "a double tap saves one encrypted key and Chat remembers the choice",
		needs: ["a wrong key says why"],
		async run(walk) {
			const { page } = walk;
			await openProvider(page, "openai");
			await fill(page, "Work", RIGHT);
			await button(page, "Save key").dblclick();
			await expect(note(page)).toHaveText(saved);
			await seen(note(page));
			await expect(select(page, "Key")).toContainText("Work · …aa11");
			const rows = await mine(walk);
			assert.equal(rows.length, 1);
			assert.equal(rows[0].secret_hint, "aa11");
			assert(rows[0].secret_ciphertext.startsWith("v1.") && !rows[0].secret_ciphertext.includes(RIGHT));
			await button(page, "Save choice").click();
			await expect(note(page)).toContainText("Chat now uses OpenAI");
			await reload(page);
			await expect(jobs(page).first()).toContainText("OpenAI · " + MODEL + " · Work");
			await openProvider(page, "openai");
			await expect(select(page, "Key")).toContainText("Work · …aa11");
			await sound(page);
		},
	},
	{
		name: "test and replace",
		needs: ["a double tap saves one encrypted key and Chat remembers the choice"],
		async run(walk) {
			const { page } = walk;
			await button(page, "Test key").click();
			await expect(note(page)).toHaveText("Your key works with " + MODEL + ".");
			const [before] = await mine(walk);
			// Replace is still an API operation. The editor offers Add another key instead.
			for (const [key, reason] of [[WRONG, "auth"], [HIDDEN, "auth"], [HALF, "unclear"]]) {
				const test = await call(page, { op: "test", id: before.id, key });
				assert.deepEqual(test.data, { ok: false, reason });
				assert.deepEqual({ ...(await mine(walk))[0] }, { ...before });
			}
			assert.equal((await call(page, { op: "test", id: before.id, key: RIGHT2 })).data.ok, true);
			assert.equal((await call(page, { op: "replace", id: before.id, version: 1, key: RIGHT2 })).status, 200);
			const [after, ...rest] = await mine(walk);
			assert.equal(rest.length, 0);
			assert(after.id === before.id && after.secret_hint === "bb22" && after.version === 2 && after.secret_ciphertext !== before.secret_ciphertext);
			for (const op of ["replace", "remove"]) {
				const late = await call(page, { op, id: after.id, key: RIGHT, version: 1 });
				assert.deepEqual([late.status, late.data.code], [409, "stale"]);
			}
			assert.deepEqual({ ...(await mine(walk))[0] }, { ...after });
			await reload(page);
			await expect(jobs(page).first()).toContainText("Key removed or changed");
			await openProvider(page, "openai");
			await expect(select(page, "Key")).toContainText("Work · …bb22");
			await button(page, "Save choice").click();
			await expect(note(page)).toContainText("Chat now uses OpenAI");
			await sound(page);
		},
	},
	{
		name: "a custom address stays outside",
		needs: ["test and replace"],
		async run(walk) {
			const { page } = walk;
			await pick(page, "Provider", "custom");
			await fill(page, "Elsewhere", RIGHT);
			const address = field(page, "OpenAI-compatible address");
			for (const url of ["https://openrouter.ai/api/v1", "https://127.0.0.1/v1", "https://box.internal/v1"]) {
				await address.fill(url);
				await button(page, "Save key and load models").click();
				await expect(note(page)).toContainText("That address can’t be used");
				await seen(note(page));
				await stillTyped(page, "Elsewhere");
				await expect(address).toHaveValue(url);
				await expect(button(page, "Save key and load models")).toBeEnabled();
			}
			await sound(page);
			assert.equal((await mine(walk)).length, 1);
		},
	},
	scenario("a lost answer, then another key and name", async (walk) => {
		const { page } = walk;
		const first = await lostSave(walk);
		await fill(page, "Edited", RIGHT2);
		await button(page, "Save key").click();
		await expect(note(page)).toHaveText(saved);
		await expect(select(page, "Key")).toContainText("Edited · …bb22");
		const [now, ...none] = await trial(walk);
		assert(!none.length && now.id === first.id && now.version === 2 && now.secret_hint === "bb22");
	}),
	...(["replace", "remove"] as const).map(op => scenario("two tabs: " + op + " elsewhere after a lost answer", async (walk) => {
		const { page } = walk;
		const first = await lostSave(walk);
		const tab = await secondTab(walk);
		try {
			if (op === "remove") await remove(tab);
			else assert.equal((await call(tab, { op, id: first.id, version: 1, key: RIGHT2 })).status, 200);
			const [changed] = await trial(walk);
			assert(changed.version === 2 && (op === "remove" ? changed.secret_ciphertext === null : changed.secret_hint === "bb22"));
			await button(page, "Save key").click();
			await expect(note(page)).toContainText("changed");
			await stillTyped(page, "First");
			assert.deepEqual({ ...(await trial(walk))[0] }, { ...changed });
		} finally { await tab.close(); }
	})),
	scenario("a lost answer, nobody else, the same form again", async (walk) => {
		const first = await lostSave(walk);
		await button(walk.page, "Save key").click();
		await expect(note(walk.page)).toHaveText(saved);
		assert.deepEqual((await trial(walk)).map(row => ({ ...row })), [{ ...first }]);
	}),
	scenario("two tabs at the same moment, and an old tab that removes", async (walk) => {
		const first = await lostSave(walk);
		const tab = await secondTab(walk);
		try {
			await fill(walk.page, "Edited", RIGHT2);
			await button(walk.page, "Save key").click();
			await expect(note(walk.page)).toHaveText(saved);
			await button(tab, "Remove key").click();
			await button(tab, "Yes, remove it").click();
			await expect(note(tab)).toContainText("changed");
			const [now] = await trial(walk);
			assert(now.id === first.id && now.version === 2 && now.secret_hint === "bb22" && !now.deleted_at);
		} finally { await tab.close(); }
	}),
	scenario("a changed form after a conflict keeps the typed name and key", async (walk) => {
		const { page } = walk;
		const first = await lostSave(walk);
		assert.equal((await call(page, { op: "replace", id: first.id, version: 1, key: RIGHT2 })).status, 200);
		await fill(page, "Edited", RIGHT);
		await button(page, "Save key").click();
		await expect(note(page)).toContainText("changed");
		await stillTyped(page, "Edited");
		const [now] = await trial(walk);
		assert(now.version === 2 && now.secret_hint === "bb22");
	}),
	scenario("a saved key whose list could not be read", async (walk) => {
		const { page } = walk;
		await start(walk);
		await fill(page, "First", RIGHT);
		await holdNextList(page);
		await button(page, "Save key").click();
		await listIsHeld(page);
		await letListGo(page, false);
		await expect(note(page)).toContainText(uncertain);
		await stillTyped(page, "First");
		await button(page, "Save key").click();
		await expect(note(page)).toHaveText(saved);
		const [only, ...none] = await trial(walk);
		assert(!none.length && only.version === 1 && only.secret_hint === "aa11");
	}),
	scenario("another provider after a saved key whose list could not be read", async (walk) => {
		const { page } = walk;
		await start(walk);
		await fill(page, "First", RIGHT);
		await holdNextList(page);
		await button(page, "Save key").click();
		await listIsHeld(page);
		await letListGo(page, false);
		await expect(note(page)).toContainText(uncertain);
		await pick(page, "Provider", "openai");
		await expect(select(page, "Key")).toContainText("Work · …bb22");
		await pick(page, "Provider", "deepseek");
		await stillTyped(page, "First");
		await button(page, "Save key").click();
		await expect(note(page)).toHaveText(saved);
		assert.equal((await trial(walk)).length, 1);
	}),
	scenario("the second form waits while the list is still being read", async (walk) => {
		const { page } = walk;
		await start(walk);
		await fill(page, "First", RIGHT);
		await holdNextList(page);
		await button(page, "Save key").click();
		await listIsHeld(page);
		try {
			await expect(select(page, "Provider")).toBeDisabled();
			await expect(jobs(page).nth(1)).toBeDisabled();
			await expect(button(page, "Save key")).toBeDisabled();
		} finally { await letListGo(page, true); }
		await expect(note(page)).toHaveText(saved);
		await pick(page, "Key", "new");
		await fill(page, "Second", RIGHT2);
		await button(page, "Save key").click();
		await expect(select(page, "Key")).toContainText("Second · …bb22");
		assert.deepEqual((await trial(walk)).map(row => row.secret_hint), ["aa11", "bb22"]);
	}),
	scenario("save it as a new key, and again after a lost answer", async (walk) => {
		const { page } = walk;
		const first = await lostSave(walk);
		await reload(page);
		await openProvider(page, "deepseek");
		await pick(page, "Key", "new");
		await fill(page, "Second", RIGHT2);
		await loseNextSave(page);
		await button(page, "Save key").click();
		await expect(note(page)).toContainText(uncertain);
		await stillTyped(page, "Second", RIGHT2);
		await button(page, "Save key").click();
		await expect(note(page)).toHaveText(saved);
		const [old, other, ...none] = await trial(walk);
		assert.deepEqual({ ...old }, { ...first });
		assert(!none.length && other.version === 1 && other.secret_hint === "bb22");
	}),
	scenario("an in-flight save locks the fields and leaves a later draft alone", async (walk) => {
		const { page } = walk;
		await start(walk);
		await fill(page, "First", RIGHT);
		await holdNextList(page);
		await button(page, "Save key").click();
		await listIsHeld(page);
		try {
			await expect(keyField(page)).toBeDisabled();
			await expect(field(page, "Name")).toBeDisabled();
			await stillTyped(page, "First");
		} finally { await letListGo(page, true); }
		await expect(note(page)).toHaveText(saved);
		await pick(page, "Key", "new");
		await fill(page, "Later", RIGHT2);
		await jobs(page).nth(1).click();
		await openProvider(page, "deepseek");
		await pick(page, "Key", "new");
		await stillTyped(page, "Later", RIGHT2);
		assert.equal((await trial(walk)).length, 1);
	}),
	scenario("a late Replace leaves the new form in the second tab alone", async (walk) => {
		const first = await lostSave(walk);
		const tab = await secondTab(walk);
		try {
			await pick(tab, "Key", "new");
			await fill(tab, "Later", RIGHT2);
			assert.equal((await call(walk.page, { op: "replace", id: first.id, version: 1, key: RIGHT2 })).status, 200);
			await stillTyped(tab, "Later", RIGHT2);
			await button(tab, "Save key").click();
			await expect(note(tab)).toHaveText(saved);
			const [old, added, ...none] = await trial(walk);
			assert(!none.length && old.version === 2 && added.version === 1 && added.label === "Later");
		} finally { await tab.close(); }
	}),
	{
		name: "whose key answered",
		needs: ["test and replace"],
		async run({ page, rows, user, other }) {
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
			assert.deepEqual(await flowKeys(page, "answered", { messageIds: [] }), { status: 400, data: { error: "validation" } });
			// Made-up chats of this step only: later steps look at the newest chat.
			for (const id of made) {
				await rows`delete from messages where conversation_id=${id}`;
				await rows`delete from conversations where id=${id}`;
			}
			await page.locator(".who").waitFor();
		},
	},
	{
		name: "remove asks once",
		needs: ["test and replace"],
		async run(walk) {
			const { page, width, rows, flow } = walk;
			await flow("settings/ai-keys");
			await openProvider(page, "openai");
			await button(page, "Remove key").focus();
			await page.keyboard.press("Enter");
			await focused(button(page, "Keep it"));
			await sound(page);
			await page.keyboard.press("Enter");
			await focused(button(page, "Remove key"));
			assert.equal((await mine(walk))[0].deleted_at, null);
			await page.keyboard.press("Enter");
			await page.keyboard.press("Tab");
			await focused(button(page, "Yes, remove it"));
			await page.keyboard.press("Enter");
			await expect(note(page)).toContainText("Key removed");
			await expect(select(page, "Key")).toHaveCount(0);
			await sound(page);
			const [gone, ...rest] = await mine(walk);
			assert.equal(rest.length, 0);
			assert(gone.deleted_at !== null && gone.secret_ciphertext === null);
			await reload(page);
			await expect(jobs(page).first()).toContainText("Key removed or changed");
			await openProvider(page, "openai");
			await expect(keyField(page)).toBeVisible();
			await expect(select(page, "Key")).toHaveCount(0);
			// The other tester's key is still there.
			const [theirs] = await rows`select deleted_at from ai_keys where id=${planted(width)}`;
			assert.equal(theirs.deleted_at, null);
		},
	},
	{
		name: "older saved keys also ask once before removal",
		needs: ["remove asks once"],
		async run({ page, flow, rows, user }) {
			const id = crypto.randomUUID();
			await rows`select ai_key(${user.id},'add',${JSON.stringify({ id, provider: "groq", label: "Older", base_url: "https://api.groq.com/openai/v1", models: [MODEL], sealed: "invented", hint: "zz88" })}::text::jsonb)`;
			try {
				await flow("settings/ai-keys");
				await page.getByText("Other saved keys", { exact: true }).click();
				await expect(page.getByText("Older · …zz88")).toBeVisible();
				await button(page, "Remove key").click();
				await button(page, "Keep it").click();
				assert.equal((await rows`select deleted_at from ai_keys where id=${id}`)[0].deleted_at, null);
				await button(page, "Remove key").click();
				await button(page, "Yes, remove it").click();
				await expect(page.getByText("Other saved keys")).toHaveCount(0);
				const [gone] = await rows`select deleted_at, secret_ciphertext from ai_keys where id=${id}`;
				assert(gone.deleted_at !== null && gone.secret_ciphertext === null);
			} finally { await rows`delete from ai_keys where user_id=${user.id} and id=${id}`; }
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
				if (req.method === "GET" && new URL(req.url).pathname === "/v1/models") {
					const key = req.headers.get("authorization")?.slice(7);
					if (key !== RIGHT && key !== RIGHT2) return Response.json({}, { status: 401 });
					return Response.json({ data: [{ id: key === RIGHT ? "turns-model" : "steady-model" }] });
				}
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

		// The web server's network: this machine, and the addresses of OpenAI and DeepSeek, which are the stand-in. Everything else fails.
		// Names under example.com: turns-* has a public address the first time and this machine's own address after that.
		// The others are always public. A connection to that public address reaches the stand-in; every lookup and every
		// connection is written down. No part of the app knows about this.
		await Bun.write(
			root + "/network.cjs",
			`const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
	const url = new URL(input instanceof Request ? input.url : String(input));
	if (["127.0.0.1", "localhost"].includes(url.hostname)) return real(input, init);
	if (["api.openai.com", "api.deepseek.com"].includes(url.host)) return real("http://127.0.0.1:${ports.provider}" + url.pathname, init);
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

		const chat: AreaStep = {
			name: "an answer in chat used the person's key",
			async run({ page, rows, user }) {
				const words = `Hello from ${user.email}`;
				await page.goto(beta + "/chat");
				await page.locator("[data-component=Composer] textarea").waitFor();
				const label = page.locator(".coach-used");

				await types(page, page.locator("[data-component=Composer] textarea"), words);
				await page.getByRole("button", { name: "Send", exact: true }).click();
				await page.locator(".tp-msg__text").filter({ hasText: "Hello from the stand-in." }).waitFor();
				await expect(label).toContainText("OpenAI · " + MODEL + " · Work");
				if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow chat");
				const sent = asked.filter((a) => a.words === words);
				assert.equal(sent.length, 1);
				assert(sent[0].key === RIGHT2 && sent[0].path === "/v1/chat/completions" && sent[0].model === MODEL);
				const [saved] = await rows`select id, byok, provider from messages where user_id=${user.id} and role='assistant' and content like 'Hello from the stand-in.%'`;
				assert.deepEqual((await flowKeys(page, "answered", { messageIds: [saved.id] })).data.answers, [{ messageId: saved.id, whose: "yours", provider: "openai" }]);
			},
		};
		const own: AreaStep = {
			name: "a custom address: one lookup, and only that address",
			async run({ page, rows, user, width, flow }) {
				const wire = async (name: string) =>
					(await Bun.file(join(root, "wire.log")).text().catch(() => "")).split("\n").filter((line) => line.includes(` ${name} `));
				const turns = `turns-${width}.example.com`;
				await flow("settings/ai-keys");
				await openProvider(page, "custom");
				async function discover(name: string, host: string, key: string, model: string) {
					await fill(page, name, key);
					await field(page, "OpenAI-compatible address").fill(`https://${host}/v1`);
					await button(page, "Save key and load models").click();
					await expect(note(page)).toHaveText(saved);
					await expect(select(page, "Model")).toHaveAttribute("data-value", model);
				}
				await discover("Elsewhere", turns, RIGHT, "turns-model");
				const once = [`lookup ${turns} ${PUBLIC}`, `connect ${turns} ${PUBLIC}`];
				assert.deepEqual(await wire(turns), once);
				const before = asked.length;
				// Now the name points at this machine.
				await button(page, "Test key").click();
				await expect(note(page)).toContainText("That address can’t be used");
				await sound(page);
				assert.deepEqual(await wire(turns), [...once, `lookup ${turns} 127.0.0.1`]);
				assert.equal(asked.length, before);

				// An answer in Chat goes the same way.
				const steady = `steady-${width}.example.com`;
				await pick(page, "Key", "new");
				await discover("Steady", steady, RIGHT2, "steady-model");
				await button(page, "Save choice").click();
				await expect(note(page)).toContainText("Chat now uses");
				const words = `Hello elsewhere from ${width}`;
				await page.goto(beta + "/chat");
				await page.locator("[data-component=Composer] textarea").waitFor();

				await types(page, page.locator("[data-component=Composer] textarea"), words);
				await page.getByRole("button", { name: "Send", exact: true }).click();
				await page.locator(".tp-msg__text").filter({ hasText: "Hello from elsewhere." }).waitFor();
				await expect(page.locator(".coach-used").last()).toContainText("steady-model · Steady");
				const sent = asked.filter((a) => a.words === words);
				assert.equal(sent.length, 1);
				assert.deepEqual(sent[0], { path: `${steady}/v1/chat/completions`, key: RIGHT2, model: "steady-model", words });
				const pinned = [`lookup ${steady} ${PUBLIC}`, `connect ${steady} ${PUBLIC}`];
				assert.deepEqual(await wire(steady), [...pinned, ...pinned]);
				await flow("settings/ai-keys");
				await openProvider(page, "openai");
				await button(page, "Save choice").click();
				await expect(note(page)).toContainText("Chat now uses OpenAI");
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
			const page = await context.newPage();
			page.on("pageerror", (error) => report(`${width} page error`, error.name));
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
				try {
					await step.run(area);
				} catch (error) {
					problem = where(error);
					stopped = step.name;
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
