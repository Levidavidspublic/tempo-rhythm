// Run from the repo root with Bun 1.3.9. No persisted browser state or external credentials.
import { SQL } from "bun";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, type Browser } from "@playwright/test";
import { betaScreens, routes, type Screen } from "../apps/web/components/flow/routes";
import { fixture } from "../tests/e2e/flow-insforge";

const root = mkdtempSync(join(tmpdir(), "tempo-walk-"));
const output = join("playwright-report", root.split("/").at(-1)!);
mkdirSync(output, { recursive: true });
const pg = (tool: string) => (process.env.PG_BIN ? join(process.env.PG_BIN, tool) : tool);
const service = crypto.randomUUID();
const env = {
	PATH: process.env.PATH,
	HOME: root,
	NEXT_TELEMETRY_DISABLED: "1",
	TEMPO_SURFACE: "invite-beta",
	BETA_ALLOWLIST_EMAILS: "local@example.invalid",
	NEXT_PUBLIC_DATA_BACKEND: "insforge",
	NEXT_PUBLIC_INSFORGE_URL: "https://127.0.0.1:47119",
	NEXT_PUBLIC_INSFORGE_ANON_KEY: "local-test",
	NEXT_PUBLIC_CONVEX_URL: "http://127.0.0.1:47120",
	AI_PROVIDER: "fake",
	NODE_EXTRA_CA_CERTS: join(root, "local.crt"),
};
function run(...cmd: string[]) {
	const result = Bun.spawnSync(cmd, { env, stdout: "pipe", stderr: "pipe" });
	if (!result.success)
		throw Error(cmd.slice(0, cmd[0] === "bun" ? 5 : 1).join(" ") + " exited " + result.exitCode);
}

async function database() {
	run(pg("initdb"), "-D", root + "/data", "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
	run(
		pg("pg_ctl"),
		"-D",
		root + "/data",
		"-l",
		root + "/pg.log",
		"-o",
		`-k '${root}' -h '' -p 55432`,
		"-w",
		"start",
	);
	const connect = (database: string) =>
		new SQL({
			adapter: "postgres",
			path: root + "/.s.PGSQL.55432",
			username: "postgres",
			database,
			max: 1,
		});
	const admin = connect("postgres");
	await admin`create database tempo_test`;
	await admin.close();
	const db = connect("tempo_test");
	try {
		await db.unsafe(await Bun.file("scripts/insforge-local/stub.sql").text()).simple();
		await db`set role project_admin`;
		for (const name of readdirSync("insforge/migrations")
			.filter((n) => n.endsWith(".sql"))
			.sort()) {
			try {
				await db.unsafe(await Bun.file("insforge/migrations/" + name).text()).simple();
			} catch {
				throw Error("migration " + name);
			}
		}
	} finally {
		await db.close();
	}
}

const beta = "http://localhost:3219",
	app = "http://localhost:3220";
// Visit every fixed destination in the member palette, including the desktop rail.
const destinations = [...betaScreens].filter(
	(key) => key !== "onboarding" && !routes[key].path.includes(":"),
);
const screens = destinations.map((key) => routes[key].path.slice(1));
const steps = [
	"pending",
	"replay form",
	"sign-in",
	"verify",
	"wrong code",
	"login",
	"used code",
	"onboarding",
	"add task",
	"edit task",
	"plan",
	"reload plan",
	"add note",
	"edit note",
	...screens,
	"beta chat",
	"beta rooms",
	"beta needs-you",
	"beta settings/ai-keys",
	"OTP alone",
	"paired identity",
	"chat",
	"upload",
	"fake answer",
	"citation",
	"read aloud",
	"history reopen",
	"archive",
	"rooms",
	"create room",
	"approval rule",
	"mention",
	"needs-you",
	"approve",
	"decline",
	"settings/ai-keys",
	"enter key",
	"remove key",
	"logout",
	"protected page",
	"diagnostics",
];
const reports = new Map<string, string>();
const diagnostics: string[] = [];
function report(key: string, status: string) {
	reports.set(key, status);
	const [state, reason] = status.split(" | ");
	console.log(state + " " + key + (reason ? " — " + reason : ""));
}
type LocalServer = Awaited<ReturnType<typeof fixture>>;
let server: LocalServer | undefined;
let browser: Browser | undefined;
async function walk(width: number, name: string, server: LocalServer, browser: Browser) {
	const prefix = width + " ";
	const start = diagnostics.length;
	let current = "setup";
	const context = async () => {
		const ctx = await browser.newContext({
			ignoreHTTPSErrors: true,
			viewport: { width, height: width === 390 ? 844 : 900 },
			serviceWorkers: "block",
		});
		ctx.setDefaultTimeout(15000);
		await ctx.route("**/*", (r) =>
			[app, beta, "http://localhost:47120", env.NEXT_PUBLIC_INSFORGE_URL].includes(
				new URL(r.request().url()).origin,
			)
				? r.continue()
				: r.abort(),
		);
		const record = (event: string) => diagnostics.push(`${prefix}${current} ${event}`);
		await ctx.routeWebSocket("**/*", (ws) => {
			record("blocked socket");
			ws.close();
		});
		const p = await ctx.newPage();
		// Never persist bodies, query strings, credential values or arbitrary console text.
		const path = (url: string) => (url.startsWith("http") ? new URL(url).pathname : "inline");
		p.on("console", (m) => {
			if (m.type() === "error") {
				const status = m.text().match(/status of \d+/)?.[0] ?? "error";
				record(`console ${path(m.location().url)} ${status}`);
			}
		});
		p.on("pageerror", () => record(`page error ${path(p.url())}`));
		p.on("response", (r) => {
			if (r.status() >= 400) record(`${r.status()} ${path(r.url())}`);
		});
		p.on("requestfailed", (r) => record(`failed ${path(r.url())} ${r.failure()?.errorText}`));
		return p;
	};
	const page = await context();
	const replay = await context();
	const button = (name: string, p = page) => p.getByRole("button", { name, exact: true }).first();
	const step = async (label: string, action: () => Promise<unknown>, ...required: string[]) => {
		const depends = required.find((key) => reports.get(prefix + key) !== "PASS");
		if (depends) return report(prefix + label, "NOT RUN | requires " + depends);
		current = label;
		let result = "PASS";
		try {
			await action();
		} catch (e) {
			const message = e instanceof Error ? e.message : "";
			result =
				"FAIL | " +
				(/^(HTTP |redirect |diagnostics |missing |overflow )/.test(message)
					? message
					: message.includes("Timeout")
						? "timed out waiting for UI"
						: "UI assertion failed");
		}
		const shot = label === "used code" || label === "replay form" ? replay : page;
		try {
			await shot.screenshot({
				path: join(output, prefix.trim() + "-" + label.replaceAll(/[ /]/g, "-") + ".jpg"),
				mask: [shot.locator("#otp-code,#aik-key,[data-testid=aik-hint]")],
				quality: 82,
				timeout: 10000,
			});
		} catch {
			result += " | screenshot unavailable";
			if (result.startsWith("PASS")) result = "FAIL | screenshot unavailable";
		}
		report(prefix + label, result);
	};
	async function open(path: string, origin = beta) {
		const response = await page.goto(origin + "/" + path);
		if (response?.status() !== 200) throw Error("HTTP " + response?.status());
		const actual = new URL(page.url()).pathname;
		if (actual !== "/" + path) throw Error("redirect " + actual);
	}
	async function ready() {
		await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
		await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
	}
	async function flow(path: string) {
		await open(path);
		await ready();
	}
	async function request(p: typeof page, user: string) {
		const email = server.users.get(user)!.email;
		await p.goto(beta + "/sign-in?lang=en");
		await p.locator("input[type=email]").fill(email);
		await button("Request sign-in code", p).click();
		await p.locator("#otp-code").waitFor();
		await expect(p).toHaveURL(/\/sign-in\/verify/);
		const otp = server.inbox.get(email);
		assert(otp && /^\d{6}$/.test(otp));
		return otp;
	}
	async function submit(p: typeof page, code: string) {
		await p.locator("#otp-code").fill(code);
		await button("Verify code", p).click();
	}
	async function reject(p: typeof page, code: string) {
		await submit(p, code);
		await p.locator("#otp-error").filter({ hasText: "That code didn't work" }).waitFor();
		assert(!(await p.context().cookies()).some((c) => c.name === "insforge_access_token"));
	}
	await step("pending", async () => {
		await submit(page, await request(page, "pending"));
		await page.getByText(/not on the list yet/).waitFor();
		await page.goto(beta + "/tasks");
		await expect(page).toHaveURL(/\/sign-in\?/);
		await expect(page.locator(".tf")).toHaveCount(0);
		await button("Use a different email").click();
		await page.locator("input[type=email]").waitFor();
	});
	await page.context().clearCookies();
	// Keep an independent verification form open before requesting the final code.
	await step("replay form", () => request(replay, name));
	await step("sign-in", async () => {
		await page.goto(beta + "/sign-in");
		await page.locator("input[type=email]").waitFor();
	});
	let code = "";
	await step("verify", async () => {
		code = await request(page, name);
	});
	await step("wrong code", () => reject(page, (code[0] === "0" ? "1" : "0") + code.slice(1)), "verify");
	await step(
		"login",
		async () => {
			await submit(page, code);
			await page.locator(".tf input[name=name]").waitFor();
			assert(!server.inbox.has(server.users.get(name)!.email));
		},
		"verify",
	);
	await step("used code", () => reject(replay, code), "login", "replay form");
	await replay.context().close();
	await step(
		"onboarding",
		async () => {
			await page.locator(".tf input[name=name]").fill("Walk");
			await button("Start my day").click();
			await page.locator("[data-screen=today] fieldset").waitFor();
		},
		"login",
	);
	if (reports.get(prefix + "onboarding") !== "PASS") {
		await page.context().close();
		return;
	}
	await step("add task", async () => {
		await flow("tasks");
		await page.locator("input[name=task]").fill("Draft outline");
		await button("Add task").click();
		await button("Draft outline").waitFor();
	});
	await step(
		"edit task",
		async () => {
			await button("Draft outline").click();
			await page.locator("input[name=title]").fill("Review outline");
			await button("Save").click();
			await button("Review outline").waitFor();
			await page.reload();
			await button("Review outline").waitFor();
		},
		"add task",
	);
	await step("plan", async () => {
		await flow("plan");
		await page.locator("[name=aim]").fill("Finish outline");
		await button("Commit plan").click();
		await expect(page.locator(".saved")).toHaveText("Saved");
	});
	await step(
		"reload plan",
		async () => {
			await page.reload();
			await ready();
			await expect(page.locator("[name=aim]")).toHaveValue("Finish outline");
		},
		"plan",
	);
	await step("add note", async () => {
		await flow("notes/new");
		await page.locator("input[name=title]").fill("Outline");
		await button("Start blank").click();
		await button("Save page").waitFor();
	});
	await step(
		"edit note",
		async () => {
			await page.locator(".editor-head input").fill("Outline revised");
			await button("Save page").click();
			await expect(page.getByText("Unsaved changes")).toHaveCount(0);
			await flow("notes");
			await page.getByText("Outline revised", { exact: true }).first().waitFor();
		},
		"add note",
	);
	async function navigate(key: Screen) {
		const item = routes[key];
		const nav = page.locator(width === 390 ? ".dock" : ".rail nav");
		const link = (name: string) => nav.getByRole("button", { name, exact: true });
		if (await link(item.en).isVisible()) await link(item.en).click();
		else {
			await link(width === 390 ? "More" : routes.command.en).click();
			if (key !== "command")
				await page.locator(".palette-list").getByRole("button", { name: item.en, exact: true }).click();
		}
		await expect(page).toHaveURL(beta + item.path);
		await page.locator(`.tf[data-screen="${key}"]`).waitFor();
		await ready();
		await expect(page.locator(".page-head h1")).toHaveText(item.en);
		if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
			throw Error("overflow " + item.path);
	}
	for (const key of destinations) await step(routes[key].path.slice(1), () => navigate(key));
	for (const path of ["chat", "rooms", "needs-you", "settings/ai-keys"])
		await step("beta " + path, () => open(path));
	await step("OTP alone", () => open("chat", app));
	await step("paired identity", async () => {
		await page.goto("http://localhost:47120/pair");
		await page.getByText("Local identity paired").waitFor();
	});
	const prototype = (path: string) => open(path, app);
	await step("chat", async () => {
		await prototype("chat");
		await page.locator("[data-component=Composer] textarea").waitFor();
	});
	await step(
		"upload",
		async () => {
			await page.locator("input[type=file]").setInputFiles({
				name: "outline.txt",
				mimeType: "text/plain",
				buffer: Buffer.from("Cobalt outline for Thursday"),
			});
			await page
				.locator("[data-component=UploadChips]")
				.getByText(/outline.txt/)
				.waitFor();
		},
		"chat",
	);
	await step(
		"fake answer",
		async () => {
			await page.locator("[data-component=Composer] textarea").fill("Cobalt outline");
			await button("Send").click();
			await page
				.getByText(/From your notes: start with one small step|This is a test answer from the fake provider/)
				.waitFor();
		},
		"chat",
	);
	await step(
		"citation",
		() =>
			page
				.locator(".tp-source-chips")
				.getByText(/outline.txt/)
				.waitFor(),
		"fake answer",
	);
	await step("read aloud", () => button("Read aloud").waitFor(), "fake answer");
	await step(
		"history reopen",
		async () => {
			await page.reload();
			await page.locator('button[title="Cobalt outline"]').click();
			await page
				.getByText(/From your notes: start with one small step|This is a test answer from the fake provider/)
				.waitFor();
		},
		"fake answer",
	);
	await step(
		"archive",
		async () => {
			await button("Archive: Cobalt outline").click();
			await page.locator("summary").filter({ hasText: "Archived (1)" }).click();
			await page.locator("[data-list=archived]").getByText("Cobalt outline").waitFor();
		},
		"history reopen",
	);
	await step("rooms", async () => {
		await prototype("rooms");
		await button("New room").waitFor();
	});
	await step(
		"create room",
		async () => {
			await button("New room").click();
			await page.getByLabel("Room name").fill("Outline room");
			await page.getByRole("checkbox", { name: /Coach/ }).check();
			await button("Create room").click();
			await expect(page).toHaveURL(/\/rooms\/.+/);
		},
		"rooms",
	);
	await step(
		"approval rule",
		async () => {
			await server.requireApproval(
				server.users.get(name)!.id,
				new URL(page.url()).pathname.split("/").at(-1)!,
			);
		},
		"create room",
	);
	await step(
		"mention",
		async () => {
			for (const message of ["@coach send the summary", "@coach send the outline"]) {
				await page.locator("main textarea").last().fill(message);
				await button("Send").click();
				await page.locator('[data-sender="human"]').filter({ hasText: message }).first().waitFor();
			}
		},
		"create room",
	);
	await step("needs-you", async () => {
		await prototype("needs-you");
		await page.locator("[data-component=NeedsYou] h1").waitFor();
		await expect(page.locator("[data-component=ApprovalCard]")).toHaveCount(2);
	});
	for (const decision of ["Approve", "Decline"])
		await step(
			decision.toLowerCase(),
			async () => {
				const cards = page.getByRole("button", { name: decision, exact: true });
				await cards.first().waitFor();
				const before = await cards.count();
				await cards.first().click();
				await expect(cards).toHaveCount(before - 1);
				await page
					.getByText(decision === "Approve" ? "Approved." : "Declined. The agent was told.", { exact: true })
					.waitFor();
			},
			"mention",
			"needs-you",
		);
	await step("settings/ai-keys", async () => {
		await prototype("settings/ai-keys");
		await page.locator("#aik-key").waitFor();
	});
	await step(
		"enter key",
		async () => {
			const field = page.locator("#aik-key");
			await expect(field).toHaveAttribute("type", "password");
			await field.fill(crypto.randomUUID());
			assert(await field.evaluate((node: HTMLInputElement) => node.value.length === 36));
			await page.locator("#aik-label").fill("Disposable");
			await page.locator("#aik-models").fill("walk-model");
			await button("Add key").click();
			// The hidden names on Test and Remove also contain this label.
			await expect(page.getByTestId("aik-list").locator(".tp-setting-row__label bdi")).toHaveText(
				"Disposable",
			);
			await field.clear();
		},
		"settings/ai-keys",
	);
	await step(
		"remove key",
		async () => {
			await page
				.getByTestId("aik-list")
				.getByRole("button", { name: /^Remove/ })
				.click();
			await page.getByTestId("aik-empty").waitFor();
		},
		"enter key",
	);
	await step("logout", async () => {
		await flow("today");
		await page.locator(".topbar .exit").click();
		await page.locator("input[type=email]").waitFor();
	});
	await step(
		"protected page",
		async () => {
			await page.goto(beta + "/today");
			await expect(page).toHaveURL(/\/sign-in\?/);
			await expect(page.locator(".tf")).toHaveCount(0);
		},
		"logout",
	);
	await page.context().close();
	const count = diagnostics.length - start;
	report(prefix + "diagnostics", count ? "FAIL | diagnostics " + count + " events" : "PASS");
}
const children: Bun.Subprocess[] = [];
let stage = "build";
try {
	if (Bun.version !== "1.3.9") throw Error("requires Bun 1.3.9");
	for (const binary of ["openssl", pg("initdb"), pg("pg_ctl")]) {
		if (!Bun.which(binary)) throw Error("missing " + binary);
	}
	for (const filename of [".env", ".env.local", ".env.production", ".env.production.local"]) {
		if (existsSync(join("apps/web", filename)))
			throw Error("use a clean checkout without apps/web/" + filename);
	}
	run(
		"openssl",
		"req",
		"-x509",
		"-newkey",
		"rsa:2048",
		"-nodes",
		"-keyout",
		root + "/local.key",
		"-out",
		env.NODE_EXTRA_CA_CERTS,
		"-days",
		"1",
		"-subj",
		"/CN=localhost",
		"-addext",
		"subjectAltName=IP:127.0.0.1,DNS:localhost",
	);
	run("bun", "run", "--cwd", "apps/web", "build");
	report(stage, "PASS");
	stage = "database";
	await database();
	server = await fixture(
		await Bun.file(env.NODE_EXTRA_CA_CERTS).text(),
		await Bun.file(root + "/local.key").text(),
		root,
		service,
	);
	report(stage, "PASS");
	stage = "servers";
	for (const [url, surface] of [
		[beta, "invite-beta"],
		[app, "app"],
	]) {
		const child = Bun.spawn(
			[
				"apps/web/node_modules/.bin/next",
				"start",
				"apps/web",
				"--hostname",
				"127.0.0.1",
				"-p",
				new URL(url).port,
			],
			{
				env: {
					...env,
					TEMPO_SURFACE: surface,
					INSFORGE_API_KEY: service,
					BYOK_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
				},
				stdout: "ignore",
				stderr: "ignore",
			},
		);
		children.push(child);
		for (let i = 0; ; i++) {
			await Bun.sleep(300);
			if (child.exitCode !== null || i > 100) throw Error("start");
			if (
				await fetch(url + "/api/health", { redirect: "manual" }).then(
					(r) => r.ok,
					() => false,
				)
			)
				break;
		}
	}
	report(stage, "PASS");
	stage = "browser";
	browser = await chromium.launch({
		executablePath: Bun.which("chromium") ?? undefined,
	});
	report(stage, "PASS");
	for (const [width, name] of [
		[1280, "a"],
		[390, "b"],
	] as const) {
		stage = width + " walk";
		await walk(width, name, server, browser);
	}
} catch (e) {
	const message = (e as Error).message.split("\n")[0];
	const missing = /^(missing |requires |use a clean|.*Executable doesn't exist)/.test(message);
	report(
		stage,
		(missing ? "NOT RUN" : "FAIL") +
			" | " +
			(stage.endsWith("walk") ? "browser interrupted" : message.slice(0, 130)),
	);
} finally {
	for (const key of [
		"build",
		"database",
		"servers",
		"browser",
		...[1280, 390].flatMap((w) => steps.map((s) => w + " " + s)),
	])
		if (!reports.has(key))
			report(key, "NOT RUN | " + (reports.has(stage) ? stage + " unavailable" : "onboarding unavailable"));
	await Bun.write(join(output, "diagnostics.txt"), [...diagnostics, ...(server?.errors ?? [])].join("\n"));
	await Bun.write(join(output, "results.json"), JSON.stringify(Object.fromEntries(reports), null, 2));
	console.log(output);
	if ([...reports.values()].some((r) => r !== "PASS")) process.exitCode = 1;
	await browser?.close();
	for (const child of children) {
		child.kill();
		await child.exited;
	}
	await server?.close();
	if (existsSync(root + "/data/postmaster.pid"))
		run(pg("pg_ctl"), "-D", root + "/data", "-m", "fast", "stop");
	rmSync(root, { recursive: true });
}
