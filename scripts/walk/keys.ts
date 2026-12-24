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
const MODEL = "walk-model";
/** A key of the other tester, put straight in the database. */
const planted = (width: number) => `00000000-0000-4000-9000-${String(width).padStart(12, "0")}`;

const row = (page: Page, id: string) => page.locator(`.keys-row[data-provider="${id}"]`);
const opener = (page: Page, id: string) => row(page, id).locator(".keys-open");
const note = (page: Page, id: string) => row(page, id).locator(".keys-note");
const order = (page: Page) => page.locator(".keys-row").evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.provider));
async function types(page: Page, field: Locator, text: string) {
	await field.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.type(text, { delay: 15 });
}
/** POST /api/ai-keys from the page itself, with the tester's own session. */
const call = (page: Page, body: Record<string, unknown>) =>
	page.evaluate(async (input) => {
		const r = await fetch("/api/ai-keys", {
			method: "POST",
			headers: { "content-type": "application/json", "x-tempo-session": "1" },
			body: JSON.stringify(input),
		});
		return { status: r.status, data: await r.json() };
	}, body);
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
		[RIGHT, RIGHT2, WRONG],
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

export const steps: AreaStep[] = [
	{
		name: "list from Settings, without the other tester's key",
		async run(walk) {
			const { page, width, flow, rows, other, api } = walk;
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
			const { data } = await api("keys", "providers", { u: other.id, userId: other.id });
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
			assert.deepEqual({ ...(await mine(walk))[0] }, { ...before });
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
			for (const op of ["replace", "remove"]) {
				const late = await call(page, { op, id: after.id, key: RIGHT, version: 1 });
				assert.deepEqual([late.status, late.data.code], [409, "stale"]);
			}
			assert.deepEqual({ ...(await mine(walk))[0] }, { ...after });
			await reload(page);
			await opener(page, "xai").click();
			await expect(row(page, "xai").getByTestId("aik-hint")).toHaveText("bb22");
		},
	},
	{
		name: "a custom address stays outside",
		needs: ["test and replace"],
		async run(walk) {
			const { page } = walk;
			await opener(page, "custom").click();
			const form = row(page, "custom");
			await types(page, form.getByLabel("Name", { exact: true }), "Elsewhere");
			await types(page, form.getByLabel("Your key"), RIGHT);
			await types(page, form.getByLabel("Models"), MODEL);
			for (const address of ["https://openrouter.ai/api/v1", "https://127.0.0.1/v1", "https://box.internal/v1"]) {
				await types(page, form.getByLabel("Address"), address);
				await form.getByRole("button", { name: "Try it and connect" }).click();
				await expect(note(page, "custom")).toContainText("That address can’t be used");
				await seen(note(page, "custom"));
				await expect(form.getByRole("button", { name: "Try it and connect" })).toBeEnabled();
			}
			await sound(page);
			assert.equal((await mine(walk)).length, 1);
		},
	},
	{
		name: "whose key answered",
		needs: ["test and replace"],
		async run({ page, rows, user, other, api }) {
			const made: string[] = [];
			const save = async (id: string, byok: boolean) => {
				const [{ out }] = await rows`select chat_thread(${id},'save',${JSON.stringify({ title: "Keys walk", user: "Hello", assistant: "Hi", model: MODEL, intensity: "fast", provider: byok ? "xai" : "deepinfra", byok })}::text::jsonb) as out`;
				const [message] = await rows`select id from messages where conversation_id=${out.id} and role='assistant'`;
				made.push(out.id);
				return message.id as string;
			};
			const [own, tempo, theirs] = [await save(user.id, true), await save(user.id, false), await save(other.id, true)];
			assert.deepEqual((await api("keys", "answered", { messageIds: [tempo, theirs, own], u: other.id })).data, {
				answers: [
					{ messageId: tempo, whose: "tempo", provider: "deepinfra" },
					{ messageId: own, whose: "yours", provider: "xai" },
				],
			});
			assert.deepEqual(await api("keys", "answered", { messageIds: [] }), { status: 400, data: { error: "validation" } });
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
			await expect(note(page, "xai")).toContainText("Removed");
			await page.getByTestId("aik-empty").waitFor();
			await focused(opener(page, "xai"));
			await sound(page);
			const [gone, ...rest] = await mine(walk);
			assert.equal(rest.length, 0);
			assert(gone.deleted_at !== null && gone.secret_ciphertext === null);
			await reload(page);
			await page.getByTestId("aik-empty").waitFor();
			assert.notEqual((await order(page))[0], "xai");
			// The other tester's key is still there. Then this walk's own row goes, so the next one starts clean.
			const [theirs] = await rows`select deleted_at from ai_keys where id=${planted(width)}`;
			assert.equal(theirs.deleted_at, null);
			await rows`select ai_key(${walk.other.id},'remove',${JSON.stringify({ id: planted(width) })}::text::jsonb)`;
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
			"-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1,DNS:localhost");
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
				if (![RIGHT, RIGHT2].includes(key)) return Response.json({ error: `Incorrect API key provided: ${key}` }, { status: 400 });
				return Response.json({
					choices: [{ index: 0, message: { role: "assistant", content: "Hello from the stand-in." }, finish_reason: "stop" }],
					usage: { prompt_tokens: 5, completion_tokens: 6, total_tokens: 11 },
				});
			},
		});
		stops.push(() => provider.stop(true));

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

		// The web server's network: this machine, and xAI's address, which is the stand-in. Everything else fails.
		// No part of the app knows about this.
		await Bun.write(
			root + "/network.cjs",
			`const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
	const url = new URL(input instanceof Request ? input.url : String(input));
	if (["127.0.0.1", "localhost"].includes(url.hostname)) return real(input, init);
	if (url.host === "api.grok.com") return real("http://127.0.0.1:${ports.provider}" + url.pathname, init);
	return Promise.reject(new TypeError("fetch failed"));
};`,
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
			async run({ page, rows, user, api }) {
				const words = `Hello from ${user.email}`;
				await page.goto(beta + "/chat");
				await page.locator("[data-component=Composer] textarea").waitFor();
				const label = page.locator("[data-component=AnswerLabel]");
				const model = page.locator("[data-component=ModelPicker] select");
				await expect(model.locator(`option[value="${MODEL}"]`)).toHaveText(/your key/);
				await model.selectOption(MODEL);
				await types(page, page.locator("[data-component=Composer] textarea"), words);
				await page.getByRole("button", { name: "Send", exact: true }).click();
				await page.getByText("Hello from the stand-in.").waitFor();
				await expect(label).toContainText("your key");
				if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow chat");
				const sent = asked.filter((a) => a.words === words);
				assert.equal(sent.length, 1);
				assert(sent[0].key === RIGHT2 && sent[0].path === "/v1/chat/completions" && sent[0].model === MODEL);
				const [saved] = await rows`select id, byok, provider from messages where user_id=${user.id} and role='assistant' and content like 'Hello from the stand-in.%'`;
				assert.deepEqual((await api("keys", "answered", { messageIds: [saved.id] })).data.answers, [{ messageId: saved.id, whose: "yours", provider: "xai" }]);
			},
		};
		const at = steps.findIndex((s) => s.name === "remove asks once");
		const all = [...steps.slice(0, at), chat, ...steps.slice(at)];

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
				api: (key: string, op: string, input = {}) =>
					page.evaluate(
						async ([path, body]) => {
							const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" }, body });
							return { status: r.status, data: await r.json() };
						},
						["/api/flow/" + key, JSON.stringify({ ...input, op })],
					),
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
			await context.close();
		};
		await walk(1280, "a");
		await walk(390, "b");
		const log = (await Bun.file(join(root, "web.log")).text()) + (await Bun.file(join(root, "web.err")).text());
		report("no key in the server's log", [RIGHT, RIGHT2, WRONG, service, sealing].some((word) => log.includes(word)) ? "found one" : "");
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
