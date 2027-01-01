import { signOutButton } from "./part-looks";
import { firstUse } from "./first-words";
// Browser walk of the access area: open sign-up, the waiting list, and the agent test account.
//
//   PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3170 TEMPO_WALK_PG_PORT=55570 \
//   TEMPO_WALK_INSFORGE_PORT=47270 TEMPO_WALK_CONVEX_PORT=47271 bun scripts/walk/access.ts
//
// It runs by itself, because people here have no account when it starts: scripts/tempo-walk.ts signs in as a tester who
// exists. Its own stand-in for InsForge makes accounts from a code, and checks passwords. Only sign-in is simulated.
// Every read, write, grant, function and row rule runs in a throwaway Postgres. TEMPO_WALK_KEEP_BUILD=1 uses the last build.
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, expect as strict, type Locator, type Page } from "@playwright/test";
import { SQL, serve } from "bun";
import { betaScreens, routes } from "../../apps/web/components/flow/routes";
import { flowAreas } from "../../apps/web/lib/insforge/flow/contract";
import { deletePerson, idIn, toSql } from "../link/insforge";
import type { AreaStep } from "../tempo-walk";

// A busy machine draws a screen later than five seconds.
const expect = strict.configure({ timeout: 20_000 });

/** For scripts/tempo-walk.ts, once `flowAreas` names this area: an approved tester is still not an admin. */
export const steps: AreaStep[] = [
	{
		name: "a tester can preview their own export and inspect answer choices",
		async run({ page, flow }) {
			await flow("tasks");
			await expect(page.locator(".content")).toBeVisible();
			await flow("settings/privacy");
			const transfer = page.locator("section.set-card").filter({ has: page.getByRole("heading", { name: "My things", exact: true }) });
			await expect(transfer).toContainText(/\d+ pages?, \d+ tasks?/);
			const [file] = await Promise.all([
				page.waitForEvent("download"),
				transfer.getByRole("button", { name: "Download my things" }).click(),
			]);
			await transfer.getByLabel("Choose my file").setInputFiles({
				name: file.suggestedFilename(), mimeType: "application/zip", buffer: await Bun.file(await file.path()).bytes().then(bytes => Buffer.from(bytes)),
			});
			await expect(transfer.getByText("In this file", { exact: true })).toBeVisible();
			await transfer.getByRole("button", { name: "Cancel", exact: true }).click();
			await flow("settings/ai-keys");
			const jobs = page.locator(".who-row");
			await expect(jobs).toHaveCount(4);
			await jobs.first().click();
			await expect(page.getByLabel("Provider", { exact: true })).toBeVisible();
		},
	},
	{
		name: "a tester is no admin",
		async run({ page, beta, api }) {
			assert.deepEqual(await api("access" as never, "me"), { status: 200, data: { state: "in", admin: false } });
			for (const op of ["admin_list", "agent_visits"])
				assert.deepEqual(await api("access" as never, op), { status: 403, data: { error: "forbidden" } });
			assert.deepEqual(await api("access" as never, "delete_person", { id: crypto.randomUUID() }), { status: 403, data: { error: "forbidden" } });
			assert.equal((await page.request.get(beta + "/admin/approvals", { headers: { "accept-encoding": "identity" } })).status(), 404);
		},
	},
	{
		name: "signed-in settings includes search, current controls and no final Save",
		async run({ page, flow }) {
			await flow("settings");
			await strict(page.getByLabel("Search settings")).toBeVisible();
			await expect(page.getByLabel("Morning plan")).toBeVisible();
			await page.getByLabel("Search settings").fill("quiet");
			await expect(page.getByLabel("Quiet until")).toBeVisible();
			await expect(page.getByLabel("Display name")).toHaveCount(0);
			await page.getByLabel("Search settings").clear();
			await expect(page.locator(".content").getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
		},
	},
	{
		name: "preferences and profile use the same settings",
		async run({ page, flow }) {
			await flow("settings");
			await pickSetting(page, "Theme", "Warm");
			await toggleSetting(page, "Larger text", true);
			await settled(page);
			await flow("settings/preferences");
			await expect(page.getByLabel("Search settings")).toBeVisible();
			await expect(setting(page, "Larger text")).toBeChecked();
			await setting(page, "Larger text").click();
			await strict(setting(page, "Larger text")).not.toBeChecked();
			await settled(page);
			await pickSetting(page, "Theme", "Dark");
			await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", "dark");
			await flow("settings/profile");
			await strict(page.getByLabel("Search settings")).toBeVisible();
			await expect(page.getByRole("combobox", { name: "Theme" })).toContainText("Dark");
		},
	},
	{
		name: "reload keeps an unfinished name until the person leaves the field",
		async run({ page, flow }) {
			await flow("settings");
			const name = page.getByLabel("Display name");
			await name.fill("Unfinished Example");
			page.once("dialog", dialog => dialog.accept());
			await page.reload();
			await expect(name).toHaveValue("Unfinished Example");
			await name.focus();
			await name.blur();
			await settled(page);
			await expect(page.locator(".topbar .avatar")).toHaveText("UE");
		},
	},
	{
		name: "name blur and the very next switch both save",
		async run({ page, flow, rows, user }) {
			await flow("settings");
			const sound = setting(page, "Sound on save");
			const before = await sound.isChecked();
			await page.getByLabel("Display name").fill("Robin Example");
			await sound.click();
			await expect(sound).toBeFocused();
			await strict.poll(async () => (await rows`select name, save_sound from profiles join user_preferences using(user_id) where user_id=${user.id}`)[0])
				.toMatchObject({ name: "Robin Example", save_sound: !before });
		},
	},
	{
		name: "name blur allows Guide and keeps the edit",
		async run({ page, flow, rows, user }) {
			await flow("settings");
			await page.getByLabel("Display name").fill("Kim Example");
			await page.locator(".content").getByRole("button", { name: "Guide", exact: true }).click();
			await strict(page).toHaveURL(/\/guide$/);
			await expect.poll(async () => (await rows`select name from profiles where user_id=${user.id}`)[0].name).toBe("Kim Example");
		},
	},
	{
		name: "keyboard switch keeps focus",
		async run({ page, flow, rows, user }) {
			await flow("settings");
			const stored = async () => (await rows`select less_motion from user_preferences where user_id=${user.id} and deleted_at is null`)[0]?.less_motion ?? null;
			const before = await stored();
			const motion = setting(page, "Reduce motion");
			await motion.press("Space");
			await expect(motion).toBeFocused();
			await settled(page);
			await strict(motion).toBeFocused();
			const undo = page.locator(".content").getByRole("button", { name: "Undo", exact: true });
			await undo.press("Enter");
			await settled(page);
			await expect(undo).toHaveCount(0);
			assert.equal(await stored(), before);
			await strict(motion).toBeFocused();
		},
	},
	{
		name: "sign out focuses safe choice and returns to trigger",
		async run({ page, flow }) {
			await flow("settings");
			const exit = page.locator(".content").getByRole("button", { name: "Sign out", exact: true });
			await exit.press("Enter");
			const stay = page.getByRole("button", { name: "Stay signed in" });
			await strict(stay).toBeFocused();
			await stay.press("Enter");
			await strict(exit).toBeFocused();
		},
	},
	{
		name: "refused quiet time shows the saved value",
		async run({ page, flow }) {
			await flow("settings");
			const until = page.getByLabel("Quiet until");
			const before = await until.inputValue();
			await until.fill(await page.getByLabel("Quiet from").inputValue());
			await until.blur();
			await expect(page.locator("#flow-error")).toBeVisible();
			await expect(until).toHaveValue(before);
		},
	},
	{
		name: "account settings survive sign-in and control the workspace and scheduler",
		async run({ page, flow, user, rows, signedInTab, beta, api }) {
			await flow("settings");
			const times = [
				["Morning plan", "09:15"], ["Evening wrap-up", "19:45"],
				["Quiet from", "21:30"], ["Quiet until", "06:45"],
			] as const;
			for (const [label, value] of [["Display name", "Taylor Example"], ["Time zone", "Asia/Tokyo"], ...times]) {
				const field = page.getByLabel(label, { exact: true });
				await field.fill(value);
				await field.blur();
				await settled(page);
			}
			for (const [label, value] of [["Week starts on", "Saturday"], ["Coach intensity", "2"], ["Theme", "Warm"], ["At most in a day", "1"]])
				await pickSetting(page, label, value);
			const switches = ["Larger text", "Reading mode", "Reduce motion", "Sound on save"];
			for (const name of switches) {
				await toggleSetting(page, name, true);
				await settled(page);
			}
			await toggleSetting(page, "Extra spacing", false);
			await settled(page);
			await toggleSetting(page, "Let the coach write first", false);
			await settled(page);
			const [account] = await rows`select p.name, u.*, c.dial from profiles p join user_preferences u using(user_id)
				join coach_settings c using(user_id) where p.user_id=${user.id} and u.deleted_at is null`;
			assert.equal(account.name, "Taylor Example");
			assert.equal(account.time_zone, "Asia/Tokyo");
			assert.equal(account.week_starts_on, 6);
			assert.equal(account.dial, 2);
			assert.equal(account.in_app_notifications, false);
			for (const key of ["larger_type", "friendly_letters", "less_motion", "save_sound", "warm_paper"])
				assert.equal(account[key], true);
			assert.equal(account.extra_spacing, false);
			const { settings } = (await api("reach", "settings")).data;
			assert.deepEqual([settings.morningAt, settings.eveningAt, settings.quietFrom, settings.quietTo, settings.maxPerDay],
				["09:15", "19:45", "21:30", "06:45", 1]);

			const tab = await signedInTab();
			try {
				await tab.goto(beta + "/settings");
				await settled(tab);
				await expect(tab.getByLabel("Display name")).toHaveValue("Taylor Example");
				await expect(tab.locator(".topbar .avatar")).toHaveText("TE");
				await expect(tab.getByLabel("Time zone")).toHaveValue("Asia/Tokyo");
				for (const name of switches) await expect(setting(tab, name)).toBeChecked();
				await expect(setting(tab, "Extra spacing")).not.toBeChecked();
				// Glass also shows the device appearance above the account fields.
				await expect(tab.getByRole("combobox", { name: "Appearance", exact: true })).toHaveText("Follow my device");
				await expect(tab.locator(".tf")).toHaveAttribute("data-zen-theme", "light");
				await expect(tab.locator(".content > fieldset [role=combobox]")).toHaveText(["Saturday", "2", "Warm", "1"]);
				await expect(tab.locator(".content [role=combobox]")).toHaveCount(5);
				await tab.goto(beta + "/tasks");
				await settled(tab);
				const app = tab.locator(".tf");
				for (const attr of ["large", "reading", "still"]) await expect(app).toHaveAttribute("data-" + attr, "true");
				await expect(app).toHaveCSS("font-family", /OpenDyslexic/);
				await expect(app).toHaveCSS("word-spacing", /^(normal|0px)$/);
				await expect(app).toHaveAttribute("style", /--tp-caution-wash/);
				assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
				await tab.goto(beta + "/notifications");
				await settled(tab);
				for (const [label, value] of times) await expect(tab.getByLabel(label, { exact: true })).toHaveValue(value);
				await expect(setting(tab, "Let the coach write first")).not.toBeChecked();
				await expect(tab.getByRole("combobox", { name: "At most in a day" })).toContainText("1 message");
			} finally {
				await tab.context().close();
			}
			// Run only this person's real scheduler, with a fixed local clock in the throwaway database.
			async function sent(day: number, time: string) {
				const at = Date.parse(`2035-02-${day}T${time}:00+09:00`);
				await rows`select public.reach_person(${user.id}, ${at}::bigint)`;
				return (await rows`select kind from coach_outreach where user_id=${user.id} and sent_at=${at}`).map(r => r.kind);
			}
			assert.deepEqual(await sent(10, "09:15"), []);
			await toggleSetting(page, "Let the coach write first", true);
			await settled(page);
			assert.deepEqual(await sent(11, "09:14"), []);
			assert.deepEqual(await sent(11, "09:15"), ["morning"]);
			assert.deepEqual(await sent(11, "19:45"), []); // daily cap
			assert.deepEqual(await sent(12, "19:44"), []);
			assert.deepEqual(await sent(12, "19:45"), ["evening"]);
			const [quiet] = await rows`select public.reach_quiet('21:30', quiet_from, quiet_to) as night,
				public.reach_quiet('06:45', quiet_from, quiet_to) as day from outreach_settings where user_id=${user.id}`;
			assert.equal(quiet.night, true);
			assert.equal(quiet.day, false);
		},
	},
];

function setting(page: Page, name: string) {
	return page.getByRole("checkbox", { name, exact: true });
}
async function toggleSetting(page: Page, name: string, checked: boolean) {
	const input = setting(page, name);
	if ((await input.isChecked()) !== checked) await input.click();
	await expect(input).toBeChecked({ checked });
}
async function settled(page: Page) {
	await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
}
async function pickSetting(page: Page, name: string, value: string) {
	await page.getByRole("combobox", { name }).click();
	await page.getByRole("option", { name: value, exact: true }).click();
	await settled(page);
}

if (import.meta.main) await main();

type User = { id: string; email: string; emailVerified: boolean };

async function main() {
	const port = (name: string, fallback: number) => Number(process.env[name] || fallback);
	const ports = {
		web: port("TEMPO_WALK_WEB_PORT", 3170),
		pg: port("TEMPO_WALK_PG_PORT", 55570),
		insforge: port("TEMPO_WALK_INSFORGE_PORT", 47270),
		convex: port("TEMPO_WALK_CONVEX_PORT", 47271),
	};
	const root = mkdtempSync(join(tmpdir(), "tempo-access-"));
	const output = join("playwright-report", root.split("/").at(-1)!);
	mkdirSync(output, { recursive: true });
	const pg = (tool: string) => (process.env.PG_BIN ? join(process.env.PG_BIN, tool) : tool);
	const service = crypto.randomUUID();
	const beta = `http://localhost:${ports.web}`;
	const env = {
		PATH: process.env.PATH,
		HOME: root,
		NEXT_TELEMETRY_DISABLED: "1",
		TEMPO_SURFACE: "invite-beta",
		TEMPO_BETA_OPEN_PAGES: "1",
		BETA_ALLOWLIST_EMAILS: "local@example.invalid",
		NEXT_PUBLIC_DATA_BACKEND: "insforge",
		NEXT_PUBLIC_INSFORGE_URL: `https://127.0.0.1:${ports.insforge}`,
		NEXT_PUBLIC_INSFORGE_ANON_KEY: "local-test",
		NEXT_PUBLIC_CONVEX_URL: `http://127.0.0.1:${ports.convex}`,
		AI_PROVIDER: "fake",
		NODE_EXTRA_CA_CERTS: join(root, "local.crt"),
	};
	function run(...cmd: string[]) {
		const result = Bun.spawnSync(cmd, { env, stdout: "pipe", stderr: "pipe" });
		if (!result.success) throw Error(`${cmd.slice(0, 5).join(" ")} exited ${result.exitCode}`);
	}
	const connect = (database: string, max = 1) =>
		new SQL({ adapter: "postgres", path: `${root}/.s.PGSQL.${ports.pg}`, username: "postgres", database, max });

	async function database() {
		run(pg("initdb"), "-D", root + "/data", "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
		run(pg("pg_ctl"), "-D", root + "/data", "-l", root + "/pg.log", "-o", `-k '${root}' -h '' -p ${ports.pg}`, "-w", "start");
		const first = connect("postgres");
		await first`create database tempo_test`;
		await first.close();
		const db = connect("tempo_test");
		await db.unsafe(await Bun.file("scripts/insforge-local/stub.sql").text()).simple();
		await db`set role project_admin`;
		for (const name of readdirSync("insforge/migrations").filter((n) => n.endsWith(".sql")).sort())
			await db.unsafe(await Bun.file("insforge/migrations/" + name).text()).simple();
		await db.close();
		return connect("tempo_test", 8);
	}

	/** Sign-in as InsForge does it: a code makes a verified account, and the server's key makes one with a password. */
	async function insforge(db: SQL) {
		const users = new Map<string, User>();
		const passwords = new Map<string, string>();
		/** Every password an account ever had here, also of one that is deleted. The log is searched for them at the end. */
		const everPassword: string[] = [];
		const sessions = new Map<string, User>();
		const inbox = new Map<string, string>();
		const errors: string[] = [];
		/** People whose sign-out InsForge does not answer. Their tokens stay good there. */
		const stuck = new Set<string>();
		/** People InsForge gives no answer about when they are to be deleted. Nothing happens to them. */
		const silent = new Set<string>();
		async function add(email: string) {
			const user = { id: crypto.randomUUID(), email, emailVerified: true };
			await db`insert into auth.users(id,email,email_verified) values(${user.id},${email},true)`;
			users.set(email, user);
			return user;
		}
		function issue(user: User) {
			const payload = Buffer.from(JSON.stringify({ sub: user.id, role: "authenticated", jti: crypto.randomUUID(), iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
			const token = `e30.${payload}.${crypto.randomUUID()}`;
			sessions.set(token, user);
			return { user, accessToken: token, refreshToken: crypto.randomUUID() };
		}
		const server = serve({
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
					const road = `${req.method} ${url.pathname}`;
					if (road === "POST /api/auth/email/send-otp") {
						inbox.set(body.email, String(randomInt(1_000_000)).padStart(6, "0"));
						return json({ success: true });
					}
					if (road === "POST /api/auth/users") {
						if (token !== service || body.autoConfirm !== true) return json({}, 403);
						if (users.has(body.email)) return json({}, 409);
						passwords.set(body.email, body.password);
						everPassword.push(body.password);
						return json({ user: await add(body.email), accessToken: null });
					}
					if (road === "DELETE /api/auth/users") {
						const id = token === service ? idIn(body) : null;
						if (!id) return json({}, 403);
						// The server never follows this, so for it there is no answer.
						if (silent.has(id)) return new Response(null, { status: 307, headers: { location: "/" } });
						// The real row, as on the test link.
						const gone = await deletePerson(db, id);
						if (gone) {
							users.delete(gone);
							passwords.delete(gone);
						}
						return json({ message: "Users deleted successfully", deletedCount: gone ? 1 : 0 });
					}
					if (road === "POST /api/auth/sessions") {
						const right =
							body.method === "otp"
								? inbox.has(body.email) && inbox.get(body.email) === body.otp
								: passwords.has(body.email) && passwords.get(body.email) === body.password;
						if (!right) return json({}, 401);
						if (body.method === "otp") inbox.delete(body.email);
						return json(issue(users.get(body.email) ?? (await add(body.email))));
					}
					const user = sessions.get(token);
					const admin = token === service && url.pathname.startsWith("/api/database/rpc/");
					if (!user && !admin) return json({ message: "signed out" }, 401);
					// A token outlives its account here, and the data must refuse it by itself.
					if (user && url.pathname === "/api/auth/sessions/current") return users.get(user.email)?.id === user.id ? json({ user }) : json({}, 401);
					if (user && road === "POST /api/auth/logout") {
						if (stuck.has(user.email)) return json({}, 503);
						sessions.delete(token);
						return json({ success: true });
					}
					const { sql, params } = toSql(url, req.method, body);
					const result = await db.begin(async (tx) => {
						if (admin) await tx`set local role project_admin`;
						else {
							await tx`set local role authenticated`;
							await tx`select set_config('request.jwt.claim.sub',${user!.id},true), set_config('request.jwt.claim.role','authenticated',true),
								set_config('request.jwt.claims',${Buffer.from(token.split(".")[1], "base64url").toString()},true)`;
						}
						const [row] = await tx.unsafe(sql, params);
						return row.result;
					});
					return json(req.headers.get("accept")?.includes("vnd.pgrst.object") ? result[0] : result);
				} catch (error) {
					errors.push(`${req.method} ${url.pathname} ${(error as Error).name}`);
					return json({ message: "local database error" }, 400);
				}
			},
		});
		return { users, passwords, everPassword, sessions, inbox, errors, stuck, silent, add, server };
	}
	type Local = Awaited<ReturnType<typeof insforge>>;

	const results: [string, string][] = [];
	let failed = false;
	/** Every password that was typed, to look for in the log at the end. In memory only. */
	const typed: string[] = [];
	function report(name: string, problem = "") {
		results.push([name, problem || "PASS"]);
		if (problem) failed = true;
		console.log(problem ? `FAIL ${name} — ${problem}` : `PASS ${name}`);
	}
	/** Where it failed. Never the values: they can be a code or a password. */
	function where(error: unknown) {
		const { message = "", stack = "" } = error as Error;
		const lines = [...stack.matchAll(/access\.ts:(\d+)/g)].map((m) => m[1]).slice(0, 3).join(" < ");
		const target = /(?:waiting for|Locator:)\s*(.+)/.exec(message.replaceAll(/\x1b\[[0-9;]*m/g, ""))?.[1].slice(0, 140);
		const status = /^(HTTP|closed|overflow|focus|status) .*/.exec(message)?.[0];
		const late = /Timeout \d+ms exceeded/.exec(message)?.[0];
		return [status ?? late ?? "failed", target && `on ${target}`, `at line ${lines}`].filter(Boolean).join(" ");
	}

	async function walk(width: number, db: SQL, local: Local, browser: Browser) {
		const made: Page[] = [];
		let admin: Page;
		/** Pages that must stay as they are between two steps. */
		const keep = new Set<Page>();
		let visitor = width === 390 ? 0 : 100;
		/** A person with their own browser, and their own address on the network. */
		async function person() {
			const context = await browser.newContext({
				ignoreHTTPSErrors: true,
				viewport: { width, height: width === 390 ? 844 : 900 },
				reducedMotion: "reduce",
				serviceWorkers: "block",
				extraHTTPHeaders: { "x-forwarded-for": `192.0.2.${++visitor % 250}, 198.51.100.${visitor % 250}` },
			});
			context.setDefaultTimeout(30_000);
			await context.route("**/*", (r) =>
				[beta, env.NEXT_PUBLIC_INSFORGE_URL].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort(),
			);
			const page = await context.newPage();
			page.on("pageerror", (error) => report(`${width} page error`, error.name));
			made.push(page);
			return page;
		}
		const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true }).first();
		/** One key after the other, as a person types. */
		async function types(page: Page, field: Locator, text: string) {
			await field.click();
			await page.keyboard.press("ControlOrMeta+A");
			await page.keyboard.type(text, { delay: 25 });
		}
		let stopped = "";
		async function step(name: string, page: Page, action: () => Promise<unknown>) {
			// Every step builds on the ones before it.
			if (stopped) return report(`${width} ${name}`, `NOT RUN, after "${stopped}"`);
			let problem = "";
			try {
				await action();
				if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow sideways");
			} catch (error) {
				problem = where(error);
			}
			const path = join(output, `${width}-${name.replaceAll(/[^a-z0-9]+/gi, "-")}.jpg`);
			await page
				.screenshot({ path, quality: 82, fullPage: true, mask: [page.locator("#otp-code,input[type=password]")] })
				.catch(() => (problem ||= "no screenshot"));
			// A step can fail on another page than its own.
			if (problem)
				for (const [i, other] of made.entries())
					if (other !== page && !other.isClosed())
						await other.screenshot({ path: path.replace(".jpg", `-other-${i}.jpg`), quality: 60, mask: [other.locator("#otp-code,input[type=password]")] }).catch(() => {});
			report(`${width} ${name}`, problem);
			if (problem) stopped = name;
			// Drawing pages nobody looks at slows the whole walk. The session stays.
			for (const idle of made) if (idle !== page && idle !== admin && !keep.has(idle)) await idle.goto("about:blank").catch(() => {});
		}
		/**
		 * A call with this browser's own cookies. Playwright's own request client, run by Bun, now and then waits for an
		 * answer that never comes, on any address. Plain fetch on the same server does not.
		 */
		async function call(page: Page, path: string, body?: Record<string, unknown>) {
			const cookies = (await page.context().cookies(beta)).map((c) => `${c.name}=${c.value}`).join("; ");
			return fetch(beta + path, {
				method: body ? "POST" : "GET",
				headers: { cookie: cookies, "x-tempo-session": "1", ...(body && { "content-type": "application/json" }) },
				body: body && JSON.stringify(body),
				redirect: "manual",
				signal: AbortSignal.timeout(30_000),
			}).catch(() => {
				throw Error(`closed or late ${path}`);
			});
		}
		async function post(page: Page, path: string, body: Record<string, unknown>) {
			const response = await call(page, path, body);
			return { status: response.status, data: await response.json().catch(() => null) };
		}
		async function refused(page: Page, path: string, op: string, input: Record<string, unknown> = {}) {
			const { status } = await post(page, path, { ...input, op });
			if (status !== 403) throw Error(`closed ${path} ${status}`);
		}
		const access = (page: Page, op: string, input: Record<string, unknown> = {}) => post(page, "/api/flow/access", { ...input, op });
		const statement = (page: Page) => page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true });
		async function code(page: Page, email: string, path = "/sign-up") {
			await page.goto(beta + path);
			await types(page, page.locator("input[type=email]"), email);
			if (path === "/sign-up") await statement(page).press("Space");
			await button(page, "Request sign-in code").click();
			await page.locator("#otp-code").waitFor();
			await types(page, page.locator("#otp-code"), local.inbox.get(email)!);
			await button(page, "Verify code").click();
			await page.waitForURL((url) => url.pathname !== "/sign-in/verify");
		}
		async function named(page: Page, name: string) {
			await firstUse(page);
			await page.locator(".tf input[name=name]").waitFor();
			await types(page, page.locator(".tf input[name=name]"), name);
			await button(page, "Start my day").click();
			await page.locator("[data-screen=today] fieldset[aria-busy=false]").waitFor();
		}
		const waiting = (page: Page) => page.getByTestId("approval-waiting");
		const gate = async (email: string) =>
			(await db`select g.approval_status from account_gate g join auth.users x on x.id=g.user_id where x.email=${email}`)[0]?.approval_status;
		const tokenOf = async (page: Page) =>
			(await page.context().cookies()).find((c) => c.name === "insforge_access_token")?.value;
		/** What a token reads from the data itself, past Tempo's own door. */
		async function reads(token: string, table = "tasks", column = "id") {
			const answer = await fetch(`${env.NEXT_PUBLIC_INSFORGE_URL}/api/database/records/${table}?select=${column}`, {
				headers: { authorization: `Bearer ${token}` },
				tls: { rejectUnauthorized: false },
			} as RequestInit);
			assert.equal(answer.status, 200);
			return (await answer.json()) as Record<string, string>[];
		}
		/** Every screen, every area and the data itself refuse this session. */
		async function closed(page: Page, email: string) {
			for (const screen of [...betaScreens, "approvals"] as const) {
				const path = routes[screen].path.replace(":id", crypto.randomUUID());
				const { status } = await call(page, path);
				if (![307, 404].includes(status)) throw Error(`closed ${path} ${status}`);
			}
			for (const path of [...flowAreas.map((area) => "/api/flow/" + area), "/api/chat", "/api/sources/link", "/api/sources/upload"])
				for (const op of ["list", "proposals.list", "models"]) await refused(page, path, op);
			for (const op of ["admin_list", "approve", "proposals.list", "agent_visits"]) await refused(page, "/api/flow/access", op, { email });
			const token = await tokenOf(page);
			if (token) for (const [table, column] of [["tasks", "id"], ["notes", "id"], ["profiles", "user_id"]]) assert.deepEqual(await reads(token, table, column), []);
		}
		const mail = (name: string) => `${name}-${width}-${root.split("-").at(-1)!.toLowerCase()}@example.invalid`;

		const boss = await local.add(mail("admin"));
		await db`update account_gate set approval_status='approved',role='admin' where user_id=${boss.id}`;
		admin = await person();
		await step("admin signs in", admin, async () => {
			await code(admin, boss.email, "/sign-in");
			await named(admin, "Admin");
		});
		async function approvals() {
			await admin.goto(beta + "/settings");
			await button(admin, "Approvals and agent account").click();
			await admin.locator(".access").waitFor();
			await expect(admin).toHaveURL(beta + "/admin/approvals");
		}
		const line = (email: string) => admin.locator(".access-list li").filter({ hasText: email });

		const young = await person();
		const sent = (email: string) => local.inbox.has(email);
		const statementOf = async (email: string) =>
			(await db`select s.confirmed_at from age_statements s join auth.users x on x.id=s.user_id where x.email=${email}`)[0];
		const phones = async (page: Page) => {
			for (const phone of ["101", "1201"]) {
				const link = page.getByRole("link", { name: phone, exact: true }).first();
				await link.scrollIntoViewIfNeeded();
				await expect(link).toHaveAttribute("href", "tel:" + phone);
				await link.click({ trial: true });
			}
		};
		const look = (page: Page, name: string) =>
			page.screenshot({ path: join(output, `${width}-look-${name}.png`), mask: [page.locator("#otp-code")] });
		await step("no account without the statement", young, async () => {
			const email = mail("young");
			await young.goto(beta + "/sign-up");
			const field = young.locator("input[type=email]");
			await expect(field).toBeEnabled();
			await expect(statement(young)).not.toBeChecked();
			await phones(young);
			await types(young, field, email);
			await young.keyboard.press("Enter");
			await young.getByRole("alert").filter({ hasText: "Tick this box to create an account." }).waitFor();
			await expect(statement(young)).toBeFocused();
			await expect(statement(young)).toHaveAccessibleDescription(/13 or older/);
			await phones(young);
			await look(young, "sign-up-refused");
			// A changed page that says no gets the usual answer, and no code.
			await young.route("**/sign-up", (route) => {
				const words = route.request().postData();
				if (route.request().method() !== "POST" || !words) return route.fallback();
				assert.match(words, /,true\]$/);
				return route.fallback({ postData: words.replace(/,true\]$/, ",false]") });
			});
			await young.keyboard.press("Space");
			await expect(statement(young)).toBeChecked();
			// Another address takes the statement away. It is given again for this one.
			await field.fill(mail("somebody-else"));
			await expect(statement(young)).not.toBeChecked();
			await field.fill(email);
			await statement(young).press("Space");
			await field.press("Enter");
			await young.locator("#otp-code").waitFor();
			assert(!sent(email));
			await young.unroute("**/sign-up");
		});
		await step("sign-in makes no account and points to sign-up", young, async () => {
			const email = mail("newcomer");
			await young.goto(beta + "/sign-in");
			await expect(young.getByText("Create your account first.")).toBeVisible();
			await phones(young);
			await types(young, young.locator("input[type=email]"), email);
			await button(young, "Request sign-in code").click();
			await young.locator("#otp-code").waitFor();
			assert(!sent(email));
			await phones(young);
			await look(young, "no-code");
			await young.reload();
			await young.getByRole("heading", { name: "Request a new code" }).waitFor();
			await phones(young);
			await look(young, "after-reload");
			await young.goto(beta + "/sign-in");
			await types(young, young.locator("input[type=email]"), email);
			await button(young, "Request sign-in code").click();
			await young.locator("#otp-code").waitFor();
			await young.getByRole("link", { name: "create your account" }).click();
			await young.getByRole("heading", { name: "Create your account" }).waitFor();
			await code(young, email);
			await waiting(young).waitFor();
			await phones(young);
			const open = createHmac("sha256", service).update(`tempo:age-signup:${email}`).digest("hex");
			assert.equal((await db`select 1 from age_signups where key=${open}`).length, 0);
			const row = await statementOf(email);
			assert(row?.confirmed_at && Math.abs(Date.now() - row.confirmed_at.getTime()) < 60_000);
			assert.equal(await statementOf(mail("young")), undefined);
		});
		await step("pages and help need no account", await person(), async () => {
			const page = made.at(-1)!;
			await page.goto(beta + "/terms");
			await expect(page.getByText("Draft of 31 December 2026")).toBeVisible();
			await expect(page.getByText("Tempo is made for adults. You must be at least 13 years old to use it.")).toBeVisible();
			await expect(page.getByText(/laws of Israel.*part of the draft/)).toBeVisible();
			await page.goto(beta + "/privacy");
			await expect(page.getByText("Draft of 31 December 2026")).toBeVisible();
			await expect(page.getByText(/not meant for children under 13/)).toBeVisible();
			await page.goto(beta + "/contact");
			await expect(page.locator('a[href="tel:101"]')).toBeVisible();
			await expect(page.locator('a[href="tel:1201"]')).toBeVisible();
		});
		const before = await person();
		await step("someone from before is asked once and can close it", before, async () => {
			const user = await local.add(mail("before"));
			await db`update account_gate set approval_status='approved',created_at=1 where user_id=${user.id}`;
			await code(before, user.email, "/sign-in");
			await named(before, "Before");
			// Typing the name counts as writing, so the question waits for the next visit.
			await before.reload();
			const ask = before.getByRole("region", { name: /at least 13 years old to use it/ });
			await ask.waitFor();
			// It has its own place: the page, its header and the menu below are whole.
			const box = async (page: Locator) => (await page.boundingBox())!;
			const strip = await box(ask);
			const desk = await box(before.locator(".tf"));
			assert(desk.y === 0 && Math.abs(desk.y + desk.height - strip.y) < 1.5);
			assert(Math.abs(strip.y + strip.height - before.viewportSize()!.height) < 1.5 && strip.height < 260);
			const menu = before.locator(width === 390 ? ".dock" : ".rail");
			const clear = async () => {
				const [bar, below] = [await box(menu), await box(ask)];
				assert(bar.y + bar.height <= below.y + 1);
			};
			await clear();
			await before.locator(".content > fieldset[aria-busy=false]").waitFor();
			await look(before, "question");
			await before.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
			await clear();
			for (const name of ["I am at least 13 years old", "Close this question"]) {
				await ask.getByRole("button", { name, exact: true }).scrollIntoViewIfNeeded();
				await ask.getByRole("button", { name, exact: true }).click({ trial: true });
			}
			await look(before, "question-200");
			await before.evaluate(() => { document.documentElement.style.fontSize = ""; });
			// Writing makes it leave for this visit. It is not an answer.
			const field = before.locator(".content :is(input:not([type=checkbox]), textarea)").first();
			await field.focus();
			await expect(ask).toHaveCount(0);
			assert.equal(await statementOf(user.email), undefined);
			await before.reload();
			await ask.waitFor();
			// Any first screen asks, not only Today.
			await before.goto(beta + "/tasks");
			await before.locator(".tf[data-screen=tasks]").waitFor();
			await ask.waitFor();
			await clear();
			const close = ask.getByRole("button", { name: "Close this question" });
			await close.focus();
			await before.keyboard.press("Enter");
			await expect(ask).toHaveCount(0);
			await expect(before.locator("#flow-content")).toBeFocused();
			await expect.poll(async () => (await statementOf(user.email))?.confirmed_at).toBe(null);
			const asked = before.waitForResponse((r) => r.request().postDataJSON()?.op === "age");
			await before.reload();
			assert.deepEqual(await (await asked).json(), { ask: false });
			await expect(ask).toHaveCount(0);
		});
		const adult = await person();
		await step("someone from before confirms, also after a failed save", adult, async () => {
			const user = await local.add(mail("adult"));
			await db`update account_gate set approval_status='approved',created_at=1 where user_id=${user.id}`;
			await adult.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
			await code(adult, user.email, "/sign-in");
			await named(adult, "Adult");
			// Typing the name counts as writing, so the question waits for the next visit.
			await adult.reload();
			const ask = adult.getByRole("region", { name: /at least 13 years old to use it/ });
			const yes = ask.getByRole("button", { name: "I am at least 13 years old", exact: true });
			await yes.waitFor();
			await adult.route("**/api/flow/access", (route) =>
				route.request().postDataJSON()?.op === "age_confirm" ? route.fulfill({ status: 503, json: { error: "unavailable" } }) : route.fallback());
			await yes.click();
			await expect(ask.getByRole("alert")).toContainText("We couldn’t save that.");
			const again = ask.getByRole("button", { name: "Try again", exact: true });
			await expect(again).toBeFocused();
			await look(adult, "question-dark");
			await adult.unroute("**/api/flow/access");
			await again.press("Enter");
			await expect(ask).toHaveCount(0);
			assert((await statementOf(user.email))?.confirmed_at);
			// Another account's screen cannot answer for this one.
			assert.equal((await access(adult, "age_close", { id: boss.id })).data.error, "stale");
			assert.equal((await access(young, "age", { id: boss.id })).status, 403);
			await adult.reload();
			await adult.locator("[data-screen=today] fieldset[aria-busy=false]").waitFor();
			await expect(ask).toHaveCount(0);
		});

		const stranger = await person();
		keep.add(stranger);
		await step("stranger signs up", stranger, async () => {
			await stranger.goto(beta + "/sign-in");
			await stranger.getByRole("link", { name: "Create one" }).click();
			await stranger.getByRole("heading", { name: "Create your account" }).waitFor();
			await expect(stranger.getByText("Tempo is open only to invited testers in Israel.")).toBeVisible();
			await code(stranger, mail("stranger"));
			await waiting(stranger).waitFor();
			assert.equal(await gate(mail("stranger")), "pending");
		});
		await step("stranger is refused everywhere", stranger, async () => {
			const { status, data } = await access(stranger, "me");
			if (status !== 200) throw Error(`status ${status} ${JSON.stringify(data)} for someone who waits`);
			assert.deepEqual(data, { state: "waiting", admin: false });
			await closed(stranger, mail("stranger"));
			await stranger.goto(beta + "/today");
			await waiting(stranger).waitFor();
			await expect(stranger.locator(".tf")).toHaveCount(0);
			await stranger.goto(beta + "/sign-up");
			await waiting(stranger).waitFor();
		});
		await step("admin approves on the one screen", admin, async () => {
			await db`insert into waitlist_signups(email,source) values(${mail("listed")},'coming-soon')`;
			await approvals();
			// Newest first, whichever list they are on.
			const order = (await admin.locator(".access-list li").allTextContents()).map((text) => [mail("listed"), mail("stranger")].findIndex((one) => text.includes(one)));
			assert.deepEqual(order.filter((n) => n >= 0), [0, 1]);
			await expect(line(mail("stranger"))).toContainText("Waiting");
			await expect(line(mail("stranger"))).toContainText("Only people you invited, in Israel.");
			await button(admin, `Approve ${mail("stranger")}`).click();
			await expect(line(mail("stranger"))).toContainText("Approved");
			assert.equal(await gate(mail("stranger")), "approved");
			await button(admin, `Approve ${mail("listed")}`).click();
			await expect(line(mail("listed"))).toContainText("Gets in at sign-up");
		});
		await step("keep or remove a waiting address", admin, async () => {
			const email = mail("flowers");
			await db`insert into waitlist_signups(email,source) values(${email},'coming-soon')`;
			await approvals();
			await button(admin, `Approve ${email}`).click();
			await expect(line(email)).toContainText("Gets in at sign-up");
			const lists = async () => {
				const [row] = await db`select exists(select from waitlist_signups where email=${email}) as joined,
					exists(select from access_emails where email=${email}) as decided`;
				return [row.joined, row.decided];
			};
			const remove = button(admin, `Remove address ${email}`);
			await remove.click();
			await expect(button(admin, "Keep address")).toBeFocused();
			await button(admin, "Keep address").click();
			await expect(remove).toBeVisible();
			assert.deepEqual(await lists(), [true, true]);
			await remove.click();
			await button(admin, "Remove address").click();
			await expect(line(email)).toHaveCount(0);
			assert.deepEqual(await lists(), [false, false]);
			assert.equal(await gate(mail("stranger")), "approved");
		});
		await step("stranger gets in by itself", stranger, async () => {
			// The waiting screen looks when the person comes back to it.
			await stranger.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
			await named(stranger, "Stranger");
			keep.delete(stranger);
			assert.equal((await stranger.goto(beta + "/admin/approvals"))?.status(), 404);
			await stranger.goto(beta + "/settings");
			await stranger.locator(".settings-list").waitFor();
			await expect(button(stranger, "Approvals and agent account")).toHaveCount(0);
			for (const op of ["admin_list", "approve", "agent_visits", "agent_set_password"])
				await refused(stranger, "/api/flow/access", op, { email: mail("stranger") });
		});
		const early = await person();
		await step("pre-approved email gets in at once", early, async () => {
			await types(admin, admin.getByLabel("Let an email in early"), mail("early"));
			await button(admin, "Approve email").click();
			await expect(line(mail("early"))).toContainText("Gets in at sign-up");
			await code(early, mail("early"));
			await named(early, "Early");
			const listed = await person();
			await code(listed, mail("listed"));
			await firstUse(listed);
			await listed.locator(".tf input[name=name]").waitFor();
		});
		await step("only unsaved work beside a Coach draft prompts on exit", early, async () => {
			const prompts: string[] = [];
			let unloads = 0;
			early.on("dialog", async (dialog) => {
				if (dialog.type() === "beforeunload") {
					unloads++;
					await dialog.accept();
				} else {
					prompts.push(dialog.message());
					await dialog.dismiss();
				}
			});
			const box = early.locator("[data-component=Composer] textarea");
			const exit = async () => (await signOutButton(early)).click();
			await early.goto(beta + "/coach");
			await types(early, box, "Unsent thought");
			await early.reload();
			await expect(box).toHaveValue("Unsent thought");
			await early.goto(beta + "/week");
			await early.getByText("Markdown source", { exact: true }).click();
			const body = early.getByLabel("Edit the whole page");
			const original = await body.inputValue();
			await types(early, body, "Unsaved page text");
			await exit();
			await expect(body).toHaveValue("Unsaved page text");
			assert.deepEqual(prompts.splice(0), ["Leave and discard your unsaved changes?"]);
			await body.fill(original);
			await early.goto(beta + "/chat");
			await expect(box).toHaveValue("Unsent thought");
			await exit();
			assert.deepEqual({ prompts, unloads }, { prompts: [], unloads: 0 });
			await early.locator("#sign-in-email").waitFor();
			assert.equal(await early.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1")), null);
			await code(early, mail("listed"), "/sign-in");
			await named(early, "Listed");
			await early.goto(beta + "/coach");
			await expect(box).toHaveValue("");
		});
		const declined = await person();
		await step("declined stays out", declined, async () => {
			// Pre-approved first, then declined, and only then an account.
			await types(admin, admin.getByLabel("Let an email in early"), mail("declined"));
			await button(admin, "Approve email").click();
			await button(admin, `Decline ${mail("declined")}`).click();
			await expect(line(mail("declined"))).toContainText("Declined");
			await types(admin, admin.getByLabel("Let an email in early"), mail("declined"));
			await button(admin, "Approve email").click();
			await admin.getByRole("alert").filter({ hasText: "already has an answer" }).waitFor();
			await code(declined, mail("declined"));
			await declined.getByRole("heading", { name: "Tempo isn’t open for this account" }).waitFor();
			assert.equal(await gate(mail("declined")), "revoked");
			await closed(declined, mail("declined"));
			await refused(declined, "/api/flow/access", "me");
		});
		const many = await person();
		await step("too many tries", many, async () => {
			// The same words for an email that has an account and for one that has none.
			const said: (string | null)[] = [];
			for (const email of [mail("stranger"), mail("nobody")]) {
				for (let i = 0; i < 8; i++) {
					await many.goto(beta + "/sign-up");
					await types(many, many.locator("input[type=email]"), email);
					await statement(many).check();
					await button(many, "Request sign-in code").click();
					const refused = many.getByRole("alert").filter({ hasText: "a lot of tries" });
					await many.locator("#otp-code").or(refused).waitFor();
					if (await refused.count()) {
						said.push(await refused.textContent());
						assert(i >= 5, "too soon");
						break;
					}
				}
			}
			assert.equal(said.length, 2);
			assert.equal(said[0], said[1]);
			// One address with many emails.
			const address = createHmac("sha256", service).update(`tempo:attempt-address:198.51.100.${visitor % 250}`).digest("hex");
			assert.equal((await db`update access_attempts set tries=40 where bucket='code' and key=${address} returning 1`).length, 1);
			await many.goto(beta + "/sign-up");
			await types(many, many.locator("input[type=email]"), mail("other"));
			await statement(many).check();
			await button(many, "Request sign-in code").click();
			await many.getByRole("alert").filter({ hasText: "a lot of tries" }).waitFor();
			assert(!local.inbox.has(mail("other")));
		});

		// ---- The agent account ----
		const secret = randomBytes(15).toString("base64url");
		typed.push(secret);
		const robot = mail("robot");
		const agent = await person();
		await step("admin makes the agent account", admin, async () => {
			await approvals();
			// The other width made one before. There can be more than one, but the screen offers the first only.
			if (await admin.getByLabel("Email", { exact: true }).count()) {
				await types(admin, admin.getByLabel("Email", { exact: true }), robot);
				await types(admin, admin.getByLabel(/^Password, 12/), secret);
				await button(admin, "Make agent account").click();
				await admin.getByRole("status").filter({ hasText: "The agent account is ready" }).waitFor();
			} else assert.equal((await access(admin, "agent_set_password", { email: robot, password: secret })).status, 200);
			await admin.reload();
			await admin.locator(".access-agent").filter({ hasText: robot }).waitFor();
			assert(!(await admin.content()).includes(secret));
			const [row] = await db`select a.password_hash,a.limit_usd::float as cap from agent_accounts a join auth.users x on x.id=a.user_id where x.email=${robot}`;
			assert(row.password_hash.startsWith("scrypt$") && !row.password_hash.includes(secret) && row.cap === 5);
			// InsForge has another secret, so its own door does not know this password.
			assert(local.passwords.get(robot) !== secret);
		});
		const card = admin.locator(".access-agent").filter({ hasText: robot });
		const id = () => local.users.get(robot)!.id;
		async function password(page: Page, email: string, word: string) {
			await page.goto(beta + "/sign-in");
			await button(page, "Sign in as an agent").click();
			await types(page, page.locator("#agent-email"), email);
			await types(page, page.locator("#agent-password"), word);
			await button(page, "Sign in with password").click();
		}
		const visits = () => db`select kind,device from agent_visits where user_id=${id()} order by started_at`;
		await step("a wrong password and a person's account are refused alike", agent, async () => {
			for (const [email, word] of [[robot, secret + "x"], [mail("stranger"), secret], [mail("nobody"), secret]]) {
				await password(agent, email, word);
				await agent.getByRole("alert").filter({ hasText: "don't open an agent account" }).waitFor();
			}
			assert(!(await agent.context().cookies()).some((c) => c.name.startsWith("insforge")));
			assert.equal((await visits()).length, 0);
		});
		await step("agent signs in with email and password", agent, async () => {
			await password(agent, robot, secret);
			await named(agent, "Agent");
			await agent.getByText("Water the office plants").first().waitFor();
			assert.deepEqual([...(await visits())], [{ kind: "sign-in", device: "Chrome on Linux" }]);
			await agent.reload();
			assert.equal((await visits()).length, 1);
		});
		await step("one alert line for the admin", admin, async () => {
			await admin.goto(beta + "/notifications");
			const alert = admin.locator("section").filter({ has: admin.locator("#access-alerts") });
			await expect(alert.locator("li").filter({ hasText: robot }).first()).toContainText("Agent account signed in");
			await expect(alert.locator("li").filter({ hasText: robot }).first()).toContainText("Chrome on Linux");
			await expect(alert.locator("li").filter({ hasText: robot }).first()).toContainText("$0.00 spent");
			await agent.goto(beta + "/notifications");
			await agent.locator(".reach-times").waitFor();
			await expect(agent.locator("#access-alerts")).toHaveCount(0);
		});
		await step("used again after 30 minutes of quiet", admin, async () => {
			await db`update agent_visits set seen_at=seen_at-1800001 where user_id=${id()}`;
			await agent.goto(beta + "/today");
			await agent.goto(beta + "/tasks");
			assert.deepEqual((await visits()).map((v: { kind: string }) => v.kind), ["sign-in", "again"]);
			await admin.reload();
			await admin.locator(".access-list li").filter({ hasText: robot }).filter({ hasText: "Agent account in use again" }).waitFor();
		});
		await step("agent is no admin and sees nobody else", agent, async () => {
			assert.equal((await agent.goto(beta + "/admin/approvals"))?.status(), 404);
			for (const op of ["admin_list", "agent_visits", "agent_switch", "approve"])
				await refused(agent, "/api/flow/access", op, { id: id(), on: true, email: robot });
			const keys = await post(agent, "/api/connect/tokens", { op: "create", name: "x" });
			assert(keys.status >= 400);
			for (const path of ["/rooms", "/settings/ai-keys", "/billing"]) assert.equal((await call(agent, path)).status, 404);
			const [other] = await db`insert into tasks(user_id,title,status,priority,created_at,updated_at)
				values(${local.users.get(mail("stranger"))!.id},'Private to a person','todo','low',1,1) returning id`;
			await agent.goto(beta + "/tasks");
			await agent.getByText("Book a pretend room").first().waitFor();
			await expect(agent.getByText("Private to a person")).toHaveCount(0);
			const rows = await reads((await tokenOf(agent))!);
			assert(rows.length === 3 && !rows.some((row) => row.id === other.id));
		});
		const ask = () => post(agent, "/api/chat", { op: "ask", text: "Hello", intensity: "think" });
		const spent = async () =>
			(await db`select coalesce(sum(cost_usd),0)::float as usd from ai_usage where user_id=${id()}`)[0].usd as number;
		await step("two calls at one moment, room for one", agent, async () => {
			assert.equal((await ask()).status, 200);
			const one = await spent();
			assert(one > 0);
			assert.equal((await access(admin, "agent_switch", { id: id(), limitUsd: Number((one * 2.4).toFixed(4)) })).status, 200);
			const both = await Promise.all([ask(), ask()]);
			assert.deepEqual(both.map((r) => r.status).sort(), [200, 429]);
			assert.equal((await db`select 1 from ai_usage where user_id=${id()}`).length, 2);
		});
		const second = await person();
		await step("two devices at once, each with its own visit", second, async () => {
			assert.equal((await access(admin, "agent_switch", { id: id(), limitUsd: 5 })).status, 200);
			await password(second, robot, secret);
			await second.locator(".tf[data-screen=today]").waitFor();
			const before = await db`select v.id,coalesce(sum(u.cost_usd),0)::float as usd from agent_visits v left join ai_usage u on u.visit_id=v.id where v.user_id=${id()} group by v.id`;
			// The first device asks after the second one came in.
			assert.equal((await ask()).status, 200);
			const after = await db`select v.id,v.started_at,coalesce(sum(u.cost_usd),0)::float as usd from agent_visits v left join ai_usage u on u.visit_id=v.id where v.user_id=${id()} group by v.id order by v.started_at desc`;
			const usd = (one: string) => before.find((v: { id: string }) => v.id === one)?.usd as number;
			assert.equal(after[0].usd, 0);
			assert(after[1].usd > usd(after[1].id));
		});
		await step("limit of one cent", agent, async () => {
			assert.equal((await access(admin, "agent_switch", { id: id(), limitUsd: 5 })).status, 200);
			while ((await spent()) < 0.01) assert.equal((await ask()).status, 200);
			await approvals();
			await types(admin, card.getByLabel("Daily limit in dollars"), "0.01");
			await card.getByRole("button", { name: "Save limit" }).click();
			await admin.getByRole("status").filter({ hasText: "Limit saved" }).waitFor();
			const before = await spent();
			assert.deepEqual((await Promise.all([ask(), ask()])).map((r) => r.status), [429, 429]);
			assert.equal(await spent(), before);
			await agent.goto(beta + "/chat");
			await types(agent, agent.locator("[data-component=Composer] textarea"), "Good morning");
			await button(agent, "Send").click();
			await agent.getByText(/AI budget is used up/).first().waitFor();
			// Everyone else goes on.
			assert.equal((await post(stranger, "/api/chat", { op: "ask", text: "Hello" })).status, 200);
		});
		await step("the approvals screen", admin, async () => {
			await approvals();
			await expect(card).toContainText("On. Signed in.");
			await expect(card).toContainText("of $0.01 used today");
			await admin.keyboard.press("Tab");
			await card.getByRole("button", { name: "Switch off" }).focus();
			await admin.keyboard.press("Shift+Tab");
			await admin.keyboard.press("Tab");
			const ring = await card.getByRole("button", { name: "Switch off" }).evaluate((node) => {
				const style = getComputedStyle(node);
				return style.outlineStyle !== "none" || style.boxShadow !== "none";
			});
			if (!ring) throw Error("focus is not visible");
		});
		await step("reset puts the made-up data back", admin, async () => {
			await db`update tasks set title='Changed by the agent' where user_id=${id()} and title='Book a pretend room'`;
			admin.once("dialog", (dialog) => dialog.accept());
			await card.getByRole("button", { name: "Reset data" }).click();
			await admin.getByRole("status").filter({ hasText: "back to the start" }).waitFor();
			const titles = (await db`select title from tasks where user_id=${id()} and deleted_at is null order by title`).map((t: { title: string }) => t.title);
			assert.deepEqual(titles, ["Book a pretend room", "Water the office plants", "Write the made-up report"]);
			assert.equal((await db`select 1 from tasks where title='Private to a person' and deleted_at is null and user_id=${local.users.get(mail("stranger"))!.id}`).length, 1);
		});
		await step("signed out everywhere", agent, async () => {
			const old = (await tokenOf(agent))!;
			assert((await reads(old)).length > 0);
			admin.once("dialog", async (dialog) => {
				assert.equal(dialog.message(), "Sign this agent account out on every device?");
				await dialog.dismiss();
			});
			await card.getByRole("button", { name: "Sign out everywhere" }).click();
			assert((await reads(old)).length > 0);
			admin.once("dialog", (dialog) => dialog.accept());
			await card.getByRole("button", { name: "Sign out everywhere" }).click();
			await admin.getByRole("status").filter({ hasText: "Signed out everywhere" }).waitFor();
			await closed(agent, robot);
			await password(agent, robot, secret);
			await agent.locator(".tf[data-screen=today]").waitFor();
			// The account is open again. The new session reads the data, and the old one never will.
			assert((await reads((await tokenOf(agent))!)).length > 0);
			assert.deepEqual(await reads(old), []);
		});
		await step("an ordinary sign-out, and InsForge does not answer", agent, async () => {
			const old = (await tokenOf(agent))!;
			assert((await reads(old)).length > 0 && (await reads(old, "notes")).length > 0);
			local.stuck.add(robot);
			await agent.goto(beta + "/today");
			await (await signOutButton(agent)).click();
			await agent.locator("#sign-in-email").waitFor();
			// InsForge still takes this token. The data does not.
			for (const table of ["tasks", "notes"]) assert.deepEqual(await reads(old, table), []);
			assert.equal((await db`select 1 from agent_visits where user_id=${id()} and is_open`).length, 0);
			assert.equal(await tokenOf(agent), undefined);
			local.stuck.delete(robot);
			await password(agent, robot, secret);
			await agent.locator(".tf[data-screen=today]").waitFor();
			assert.deepEqual(await reads(old), []);
		});
		await step("switched off, it is out at once", agent, async () => {
			await card.getByRole("button", { name: "Switch off" }).click();
			await expect(card).toContainText("Off. Nobody can sign in to it.");
			await closed(agent, robot);
			await agent.goto(beta + "/today");
			await button(agent, "Sign in as an agent").waitFor();
			await expect(agent.locator(".tf")).toHaveCount(0);
			await password(agent, robot, secret);
			await agent.getByRole("alert").filter({ hasText: "don't open an agent account" }).waitFor();
		});
		await step("an emailed code is no way into the agent account", agent, async () => {
			await card.getByRole("button", { name: "Switch on" }).click();
			await expect(card).toContainText("On. Signed out.");
			const count = (await visits()).length;
			await password(agent, robot, secret);
			await agent.locator(".tf[data-screen=today]").waitFor();
			assert.equal((await visits()).length, count + 1);
			// The account is open now, and still a session from a code is not one.
			const thief = await person();
			await code(thief, robot, "/sign-in");
			await expect(thief.locator(".tf")).toHaveCount(0);
			await closedToApp(thief);
			assert.deepEqual(await reads((await tokenOf(thief))!), []);
			assert((await reads((await tokenOf(agent))!)).length > 0);
		});
		async function closedToApp(page: Page) {
			await refused(page, "/api/flow/today", "list");
			assert.equal((await call(page, "/today")).status, 307);
		}

		// ---- Deleting an account ----
		const shot = (page: Page, name: string) => page.screenshot({ path: join(output, `${width}-delete-${name}.jpg`), quality: 82 });
		/** Every table that names a person, and what it holds of one. */
		async function rowsOf(id: string) {
			const tables = await db`select c.table_name as name from information_schema.columns c join information_schema.tables t
				on t.table_schema='public' and t.table_name=c.table_name and t.table_type='BASE TABLE'
				where c.table_schema='public' and c.column_name='user_id' order by 1`;
			assert(tables.length > 50);
			const found: Record<string, string> = {};
			for (const { name } of tables) {
				const [row] = await db.unsafe(`select count(*)::int as n, md5(string_agg(to_jsonb(x)::text,'|' order by to_jsonb(x)::text)) as sum from public."${name}" x where user_id::text=$1`, [id]);
				if (row.n) found[name] = `${row.n} ${row.sum}`;
			}
			return found;
		}
		/** Rows a person makes in every part of the app. */
		async function fill(id: string) {
			await db`insert into tasks(user_id,title,status,priority,created_at,updated_at) values(${id},'A task','todo','low',1,1)`;
			await db`insert into habits(user_id,name,cadence,created_at,updated_at) values(${id},'A habit','daily',1,1)`;
			await db`insert into notes(user_id,title,body,created_at,updated_at) values(${id},'A page','Words',1,1)`;
			const [chat] = await db`insert into conversations(user_id,title,created_at,updated_at) values(${id},'A chat',1,1) returning id`;
			await db`insert into messages(user_id,conversation_id,role,content,created_at,updated_at) values(${id},${chat.id},'user','Hello',1,1)`;
			const store = { name: "a.txt", kind: "text", mime: "text/plain", size: 5, status: "ready", conversation_id: chat.id, chunks: ["Words"] };
			await db.begin(async (tx) => {
				await tx`set local role project_admin`;
				await tx`select source_store(${id}::uuid,'add',${JSON.stringify(store)}::text::jsonb)`;
			});
		}
		const parts = ["tasks", "habits", "notes", "conversations", "messages", "sources", "source_chunks", "profiles", "account_gate"];
		const leaver = await person();
		const twin = await leaver.context().newPage();
		const device = await person();
		made.push(twin);
		for (const page of [leaver, twin, device]) keep.add(page);
		const gone = await local.add(mail("leaver"));
		await db`update account_gate set approval_status='approved' where user_id=${gone.id}`;
		const beside = local.users.get(mail("stranger"))!.id;
		const composer = (page: Page) => page.locator("[data-component=Composer] textarea");
		const words = (page: Page) => page.evaluate(() => JSON.stringify(sessionStorage).includes("Nobody else may read this"));
		/** Unsent words, in a tab that also has its ticket. */
		async function drafts(page: Page) {
			await page.goto(beta + "/coach");
			await types(page, composer(page), "Nobody else may read this");
			await page.waitForFunction(() => sessionStorage.getItem("tempo:own-ticket"));
			assert(await words(page));
		}
		const question = leaver.getByRole("alertdialog", { name: "Delete your account?" });
		const kept = question.getByRole("button", { name: "Keep my account" });
		const opener = leaver.getByRole("button", { name: "Delete my account", exact: true });
		let theirs: Record<string, string> = {};
		// Somebody else in the same browser, whose tab stays open.
		const guest = await leaver.context().newPage();
		made.push(guest);
		keep.add(guest);
		const elsewhere = `tempo:flow:sign-out:${crypto.randomUUID()}`;
		await step("another person's tab in the same browser", guest, async () => {
			const user = await local.add(mail("guest"));
			await db`update account_gate set approval_status='approved' where user_id=${user.id}`;
			await code(guest, user.email, "/sign-in");
			await named(guest, "Guest");
			await drafts(guest);
			// A note that a third person signed out here.
			await guest.evaluate((key) => localStorage.setItem(key, "1"), elsewhere);
			await guest.context().clearCookies();
		});
		await step("delete my account is two steps from the menu", leaver, async () => {
			await code(leaver, gone.email, "/sign-in");
			await named(leaver, "Leaver");
			await fill(gone.id);
			await fill(beside);
			const found = await rowsOf(gone.id);
			assert.deepEqual(parts.filter((name) => !found[name]), []);
			// Words that were never sent, in two tabs, and a second device.
			for (const page of [leaver, twin]) await drafts(page);
			await code(device, gone.email, "/sign-in");
			await device.locator(".tf[data-screen=today]").waitFor();
			await drafts(device);
			// The way a person takes. On a phone the menu is behind More.
			if (width === 390) {
				await leaver.locator(".topbar").getByRole("button", { name: "More", exact: true }).click();
				await leaver.getByRole("dialog").getByRole("button", { name: "Settings", exact: true }).click();
			} else await leaver.locator(".rail").getByRole("button", { name: "Settings", exact: true }).click();
			await expect(leaver).toHaveURL(beta + "/settings");
			// A tile on Settings has its arrow in its name.
			await leaver.locator(".content").getByRole("button", { name: /^Privacy( ›)?$/ }).click();
			await opener.waitFor();
			await expect(leaver).toHaveURL(beta + "/settings/privacy");
			await opener.scrollIntoViewIfNeeded();
			await shot(leaver, "path-own");
		});
		await step("one question, and the focus is on keeping", leaver, async () => {
			// By keyboard, to the button and back.
			await opener.focus();
			await leaver.keyboard.press("Enter");
			await expect(kept).toBeFocused();
			await expect(question).toContainText("It can’t be brought back");
			await expect(question).toContainText("Your email address can stay on the list of people who asked to join. Write to us to remove it.");
			assert.equal(await question.locator("input,textarea,select").count(), 0);
			assert.equal(await question.getByRole("button").count(), 2);
			await shot(leaver, "question-light");
			await leaver.keyboard.press("Tab");
			await expect(question.getByRole("button", { name: "Delete my account" })).toBeFocused();
			await leaver.keyboard.press("Tab");
			await expect(kept).toBeFocused();
			await leaver.keyboard.press("Enter");
			await expect(question).toHaveCount(0);
			await expect(opener).toBeFocused();
			await leaver.keyboard.press("Enter");
			await leaver.keyboard.press("Escape");
			await expect(question).toHaveCount(0);
			assert.equal(await gate(gone.email), "approved");
		});
		await step("the question in dark and at 200 percent text", leaver, async () => {
			const dark = (on: boolean) => leaver.locator(".tf").evaluate((node, to) => node.setAttribute("data-zen-theme", to), on ? "dark" : "light");
			// Tempo's text is in px, times one scale (globals.css), and the older parts take the size of the Workspace.
			const large = (on: boolean) => leaver.locator(".tf").evaluate((node, twice) => {
				const { style } = node as HTMLElement;
				const now = Number.parseFloat(getComputedStyle(node).fontSize);
				style.setProperty("--tf-scale", twice ? "2" : null);
				style.fontSize = twice ? `${now * 2}px` : "";
			}, on);
			const size = () => question.locator("p").first().evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));
			await opener.click();
			await dark(true);
			await shot(leaver, "question-dark");
			const once = await size();
			await large(true);
			assert.equal(await size(), once * 2);
			await shot(leaver, "question-dark-200");
			await dark(false);
			await shot(leaver, "question-light-200");
			const box = (await question.boundingBox())!;
			if (box.x < 0 || box.x + box.width > width || box.y < 0) throw Error("overflow of the question");
			for (const button of await question.getByRole("button").all()) {
				await button.scrollIntoViewIfNeeded();
				await expect(button).toBeInViewport({ ratio: 0.9 });
			}
			await large(false);
			await kept.click();
		});
		const deleteOf = async (page: Page, input: Record<string, unknown> = {}) => (await access(page, "delete_me", input)).status;
		/** Both requests of a deletion, as the page sends them. */
		async function deleted(page: Page, id: string, admin = false) {
			const { data } = await access(page, admin ? "delete_ask_person" : "delete_ask", { id });
			return access(page, admin ? "delete_person" : "delete_me", { ticket: data.ticket, ...(admin && { id }) });
		}
		await step("another id in the body deletes nobody", leaver, async () => {
			theirs = await rowsOf(beside);
			assert.equal(await deleteOf(leaver, { id: beside }), 400);
			assert.equal(await deleteOf(leaver, { userIds: [beside] }), 400);
			// A yes that was given for somebody else, and none at all.
			assert.equal((await access(leaver, "delete_ask", { id: beside })).status, 409);
			assert.equal(await deleteOf(leaver), 400);
			await refused(leaver, "/api/flow/access", "delete_person", { id: beside });
			assert.equal(await deleteOf(await person()), 403);
			assert(local.users.has(gone.email) && local.users.has(mail("stranger")));
			assert.deepEqual(await rowsOf(beside), theirs);
		});
		await step("no clear answer is not called deleted", leaver, async () => {
			local.silent.add(gone.id);
			// InsForge gives no answer, and the first look gets lost too.
			await leaver.route("**/api/connect/tokens", (route) => route.abort());
			await opener.click();
			await question.getByRole("button", { name: "Delete my account" }).click();
			await expect(question).toContainText("We could not confirm it yet");
			await shot(leaver, "unsure");
			await leaver.unroute("**/api/connect/tokens");
			const again = question.getByRole("button", { name: "Look again" });
			await again.click();
			await expect(question).toContainText("The account is still here at this moment");
			await expect(question.getByRole("button", { name: "Delete again" })).toBeVisible();
			// The other way out stands there too, and works.
			await expect(again).toBeVisible();
			const looked = leaver.waitForResponse("**/api/connect/tokens");
			await again.click();
			assert.deepEqual(await (await looked).json(), { state: "here" });
			await expect(question).toContainText("The account is still here at this moment");
			await expect(again).toBeVisible();
			await shot(leaver, "still-here");
			assert.equal(await leaver.evaluate((key) => sessionStorage.getItem(key), `tempo:deleting:${gone.id}`), "1");
			// A screen that is drawn anew goes on where it was, and a refusal changes nothing about it.
			await leaver.reload();
			await opener.click();
			await expect(question).toContainText("We could not confirm it yet");
			await leaver.route("**/api/flow/access", (route) => route.fulfill({ status: 403, json: { error: "session" } }));
			await question.getByRole("button", { name: "Delete again" }).click();
			await expect(question).toContainText("The account is still here at this moment");
			await expect(question).not.toContainText("Nothing was deleted");
			await leaver.unroute("**/api/flow/access");
			assert.equal(await gate(gone.email), "approved");
			local.silent.delete(gone.id);
		});
		let token = "";
		await step("try again deletes it, and nothing of them is left", leaver, async () => {
			token = (await tokenOf(device))!;
			assert((await reads(token)).length > 0);
			await question.getByRole("button", { name: "Delete again" }).click();
			const title = leaver.getByRole("heading", { name: "Your account is deleted." });
			await expect(title).toBeFocused();
			assert.deepEqual(await rowsOf(gone.id), {});
			assert.equal((await db`select 1 from auth.users where id=${gone.id}`).length, 0);
			assert.deepEqual(await rowsOf(beside), theirs);
			assert.equal(await tokenOf(leaver), undefined);
			// The other tab heard it.
			await twin.getByRole("heading", { name: "Your account is deleted." }).waitFor();
			for (const page of [leaver, twin]) {
				const left = await page.evaluate(() => [...Object.keys(sessionStorage), ...Object.keys(localStorage)]);
				assert.deepEqual(left.filter((key) => !["tempo-theme", "tempo-dyslexia", "tempo-text-size", "tempo-lang"].includes(key)), [elsewhere]);
			}
			// The other person's tab heard it too, and it is not about them.
			assert(await words(guest));
			assert.equal(await guest.getByText("Your account is deleted.").count(), 0);
			// This browser no longer has the guest's cookies. Only the guest can resume.
			await guest.evaluate(() => window.dispatchEvent(new Event("focus")));
			await expect(guest.locator(".tp-auth").getByRole("alert")).toContainText("Your session ended");
			await expect(composer(guest)).toHaveCount(0);
			assert(await words(guest));
			await code(guest, mail("guest"), "/sign-in");
			await guest.goto(beta + "/coach");
			await expect(composer(guest)).toHaveValue("Nobody else may read this");
			await guest.context().clearCookies();
			keep.delete(guest);
			await shot(leaver, "done-light");
			await leaver.locator(".tf").evaluate((node) => node.setAttribute("data-zen-theme", "dark"));
			await shot(leaver, "done-dark");
		});
		await step("every other tab and device is out", device, async () => {
			assert.equal(await deleteOf(device), 403);
			// The token still counts for InsForge here. The data gives it nothing.
			for (const [table, column] of [["tasks", "id"], ["notes", "id"], ["profiles", "user_id"]]) assert.deepEqual(await reads(token, table, column), []);
			// Leave the device alone through a session check, with no navigation or focus event.
			await device.getByRole("heading", { name: "Your account is deleted." }).waitFor({ timeout: 60_000 });
			assert.deepEqual(await device.evaluate(() => Object.keys(sessionStorage)), []);
			for (const page of [device, twin]) {
				await page.goto(beta + "/tasks");
				await page.locator("#sign-in-email").waitFor();
			}
			// It was sent straight to the sign-in page, and the words of who is gone go there too.
			await device.waitForFunction(() => sessionStorage.length === 0);
			await leaver.getByRole("link", { name: "Back to the start" }).click();
			await leaver.locator("#sign-in-email").waitFor();
			assert.deepEqual(await rowsOf(gone.id), {});
		});
		await step("the same email opens nothing of the old account", twin, async () => {
			await code(twin, gone.email);
			await waiting(twin).waitFor();
			assert.notEqual(local.users.get(gone.email)!.id, gone.id);
			assert.equal((await rowsOf(local.users.get(gone.email)!.id)).tasks, undefined);
			assert.deepEqual(await rowsOf(gone.id), {});
		});
		const lost = await person();
		await step("a reply that gets lost still ends as deleted", lost, async () => {
			const user = await local.add(mail("lost"));
			await db`update account_gate set approval_status='approved' where user_id=${user.id}`;
			await code(lost, user.email, "/sign-in");
			await named(lost, "Lost");
			// A session that only ended keeps its draft for the next sign-in.
			await drafts(lost);
			await lost.context().clearCookies();
			const looked = lost.waitForResponse("**/api/connect/tokens");
			await lost.goto(beta + "/tasks");
			assert.deepEqual(await (await looked).json(), { state: "here" });
			await lost.locator("#sign-in-email").waitFor();
			assert(await words(lost));
			await code(lost, user.email, "/sign-in");
			await lost.goto(beta + "/settings/privacy");
			await lost.route("**/api/flow/access", async (route) => {
				if (route.request().postDataJSON()?.op !== "delete_me") return route.fallback();
				// The server does its work, and this browser never hears of it.
				assert.deepEqual(await deleted(lost, user.id), { status: 200, data: { state: "deleted" } });
				await route.abort();
			});
			await button(lost, "Delete my account").click();
			await lost.getByRole("alertdialog").getByRole("button", { name: "Delete my account" }).click();
			await lost.getByRole("heading", { name: "Your account is deleted." }).waitFor();
			assert.deepEqual(await rowsOf(user.id), {});
		});
		const removed = await person();
		keep.add(removed);
		await step("the admin deletes a person", admin, async () => {
			const email = mail("removed");
			await types(admin, admin.getByLabel("Let an email in early"), email);
			await button(admin, "Approve email").click();
			await expect(line(email)).toContainText("Gets in at sign-up");
			await code(removed, email);
			await named(removed, "Removed");
			const { id } = local.users.get(email)!;
			await fill(id);
			await removed.clock.install();
			await drafts(removed);
			await refused(removed, "/api/flow/access", "delete_person", { id: boss.id });
			await refused(admin, "/api/flow/access", "delete_person", { id: boss.id });
			await approvals();
			await button(admin, `Delete ${email}`).scrollIntoViewIfNeeded();
			await shot(admin, "path-admin");
			await button(admin, `Delete ${email}`).click();
			const ask = admin.getByRole("alertdialog", { name: "Delete this account?" });
			await expect(ask).toContainText(email);
			await expect(ask.getByRole("button", { name: "Keep the account" })).toBeFocused();
			await shot(admin, "admin-question");
			// Model a suspended tab so the sign-out message arrives before its next session check.
			await removed.clock.pauseAt(new Date(Date.now() + 1000));
			await ask.getByRole("button", { name: "Delete the account" }).click();
			await admin.getByRole("status").filter({ hasText: "The account is deleted." }).waitFor();
			await expect(admin.locator("#access-people")).toBeFocused();
			assert.deepEqual(await rowsOf(id), {});
			assert.deepEqual(await rowsOf(beside), theirs);
			// A yes for the address is kept, and the line says so.
			await expect(line(email)).toContainText("Gets in at sign-up");
			assert.deepEqual(await deleted(admin, id, true), { status: 200, data: { state: "deleted" } });
			assert(await words(removed));
			// A sign-out from another tab arrives as well. It says less, and does not hide what happened.
			await removed.evaluate((who) => new BroadcastChannel("tempo:flow:sign-out").postMessage(who), id);
			await removed.getByText("We couldn’t verify access.").waitFor();
			await removed.clock.resume();
			await removed.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
			await removed.getByRole("heading", { name: "Your account is deleted." }).waitFor();
			assert.deepEqual(await removed.evaluate(() => Object.keys(sessionStorage)), []);
			await removed.goto(beta + "/today");
			await removed.locator("#sign-in-email").waitFor();
		});
		await step("the agent account goes only by the admin", admin, async () => {
			await agent.goto(beta + "/settings/privacy");
			await button(agent, "Delete my account").waitFor();
			await expect(button(agent, "Download my things")).toHaveCount(0);
			await button(agent, "Delete my account").click();
			await agent.getByRole("alertdialog").getByRole("button", { name: "Delete my account" }).click();
			await expect(agent.getByRole("alertdialog")).toContainText("Only the admin can delete this account");
			const robotId = id();
			await card.getByRole("button", { name: `Delete ${robot}` }).click();
			await admin.getByRole("alertdialog").getByRole("button", { name: "Delete the account" }).click();
			await expect(card).toHaveCount(0);
			assert.deepEqual(await rowsOf(robotId), {});
		});
		for (const page of made) await page.context().close();
	}

	let db: SQL | undefined;
	let local: Local | undefined;
	let child: Bun.Subprocess | undefined;
	let browser: Browser | undefined;
	try {
		if (Bun.version !== "1.3.9") throw Error("requires Bun 1.3.9");
		for (const name of [".env", ".env.local", ".env.production", ".env.production.local"])
			if (existsSync(join("apps/web", name))) throw Error("use a checkout without apps/web/" + name);
		run("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", root + "/local.key", "-out", env.NODE_EXTRA_CA_CERTS,
			"-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1,DNS:localhost");
		if (!process.env.TEMPO_WALK_KEEP_BUILD) run("bun", "run", "--cwd", "apps/web", "build");
		db = await database();
		local = await insforge(db);
		child = Bun.spawn(["apps/web/node_modules/.bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "-p", String(ports.web)], {
			env: { ...env, INSFORGE_API_KEY: service },
			stdout: Bun.file(join(root, "web.log")),
			stderr: Bun.file(join(root, "web.log")),
		});
		for (let i = 0; !(await fetch(beta + "/api/health").then((r) => r.ok, () => false)); i++) {
			if (child.exitCode !== null || i > 100) throw Error("the web server did not start");
			await Bun.sleep(300);
		}
		report("servers");
		browser = await chromium.launch({ executablePath: Bun.which("chromium") ?? undefined });
		// Both widths at once. Each has its own people, so neither can see the other's.
		await Promise.all([1280, 390].map((width) => walk(width, db!, local!, browser!)));
		// Nothing secret was written down on the way.
		const log = await Bun.file(join(root, "web.log")).text();
		const words = [service, ...local.everPassword, ...typed];
		// Both agents are deleted by now, and their passwords still have to be looked for.
		report("the log is searched for every password", local.everPassword.length >= 2 && local.everPassword.length > local.passwords.size ? "" : "some are missing");
		report("no secret in the server's log", words.some((word) => log.includes(word)) ? "found one" : "");
		// The walk asks for one refusal by the database itself: a token for the agent account.
		const errors = local.errors.filter((line) => line !== "POST /api/database/rpc/connect_tokens PostgresError");
		report("no database errors", [...new Set(errors)].join("; "));
	} catch (error) {
		report("walk", (error as Error).message.split("\n")[0].slice(0, 160));
	} finally {
		await Bun.write(join(output, "results.json"), JSON.stringify(results, null, 2));
		console.log(output);
		await browser?.close();
		child?.kill();
		await child?.exited;
		local?.server.stop(true);
		await db?.close();
		if (existsSync(root + "/data/postmaster.pid")) run(pg("pg_ctl"), "-D", root + "/data", "-m", "fast", "stop");
		rmSync(root, { recursive: true });
	}
	process.exit(failed ? 1 : 0);
}
