import { firstUse } from "../walk/first-words";
// `--check`, at 390 and 1280: a new person signs up with a code from the inbox page and waits, the admin approves them
// and they get in; an agent account signs in with its password; account A signs in and opens the Workspace.
// The browser may use the link's own origin and nothing else.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import { FAKE_MODEL, REAL_MODEL } from "./ai";
import { INBOX_PATH, isInsforgeCall } from "./front";

type CheckOptions = {
	origin: string;
	inboxUrl: string;
	/** Account A. */
	email: string;
	admin: string;
	/** The approval saved in the database for this email. */
	gate: (email: string) => Promise<string | undefined>;
	shots: string;
	real: boolean;
};

/** The status of a call this page makes to the app, with its own session. */
const ask = (page: Page, path: string, body: Record<string, unknown>) =>
	page.evaluate(
		async ([path, body]) => (await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" }, body })).status,
		[path, JSON.stringify(body)] as const,
	);

export async function check({ origin, inboxUrl, email, admin, gate, shots, real }: CheckOptions, onBrowser: (close: () => Promise<void>) => void) {
	mkdirSync(shots, { recursive: true });
	const pass = (line: string) => console.log("PASS " + line);
	assert.equal((await fetch(origin + INBOX_PATH)).status, 403);
	assert.equal((await fetch(origin + INBOX_PATH + "?key=wrong")).status, 403);
	pass("the inbox refuses without its key");

	const inboxKey = new URL(inboxUrl).searchParams.get("key") ?? "";

	const browser = await chromium.launch({
		executablePath: Bun.which("chromium") ?? undefined,
		// The browser gets no settings from this process: a key's name could be among them.
		env: Object.fromEntries(["PATH", "HOME", "DISPLAY", "TMPDIR"].flatMap((name) => (process.env[name] ? [[name, process.env[name]!]] : []))),
		handleSIGINT: false,
		handleSIGTERM: false,
		handleSIGHUP: false,
	});
	onBrowser(() => browser.close());
	for (const width of [390, 1280]) {
		const blocked = new Set<string>();
		let dataCalls = 0;
		/** A browser of its own for each person. */
		async function person() {
			const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, serviceWorkers: "block" });
			context.setDefaultTimeout(20_000);
			await context.route("**/*", (route) => {
				const url = new URL(route.request().url());
				if (url.origin === origin) return route.continue();
				blocked.add(url.origin);
				return route.abort();
			});
			await context.routeWebSocket("**/*", (socket) => {
				blocked.add(new URL(socket.url()).origin);
				socket.close();
			});
			await context.grantPermissions(["clipboard-read", "clipboard-write"]);
			const page = await context.newPage();
			page.on("response", (response) => {
				if (isInsforgeCall(response.request().method(), new URL(response.url()).pathname) && response.ok()) dataCalls++;
			});
			return page;
		}
		const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first();
		const shoot = async (page: Page, name: string) => {
			const path = join(shots, `${width}-${name}.png`);
			await page.screenshot({ path, mask: [page.locator("input[type=password]")] });
			console.log("SHOT " + path);
		};
		const mail = await person();
		async function signIn(page: Page, path: string, address: string) {
			await page.goto(origin + path);
			await page.locator("input[type=email]").fill(address);
			if (path.startsWith("/sign-up")) await page.getByRole("checkbox", { name: "I am at least 13 years old." }).check();
			await press(page, "Request sign-in code").click();
			await page.locator("#otp-code").waitFor();
			await mail.goto(inboxUrl);
			const code = await mail.locator("li").filter({ hasText: address }).locator("strong").innerText();
			await page.locator("#otp-code").fill(code);
			await press(page, "Verify code").click();
			await page.waitForURL((url) => url.pathname !== "/sign-in/verify");
		}
		/** The first sign-in asks for a name. A kept account goes straight to its day. */
		async function reachesToday(page: Page) {
			await firstUse(page);
			const name = page.locator(".tf input[name=name]");
			const today = page.locator(".tf[data-screen=today]");
			await name.or(today).first().waitFor();
			if (await name.isVisible()) {
				await name.fill("Link check");
				await press(page, "Start my day").click();
			}
			await today.waitFor();
		}

		const run = crypto.randomUUID().slice(0, 8);
		const testerA = `mail-a-${run}@example.invalid`;
		const testerB = `mail-b-${run}@example.invalid`;
		const adminMail = await person();
		const personalLink = async (email: string) => {
			await adminMail.goto(inboxUrl);
			await adminMail.getByRole("link", { name: "Make a personal mailbox", exact: true }).click();
			const field = adminMail.locator("input[name=email]");
			await field.click();
			const started = Date.now();
			await field.pressSequentially(email, { delay: Math.max(220, Math.ceil(6100 / email.length)) });
			assert.ok(Date.now() - started > 6000, "the form was typed in under six seconds");
			assert.equal(await field.inputValue(), email);
			await adminMail.getByRole("button", { name: "Make a personal link", exact: true }).click();
			assert.equal(new URL(adminMail.url()).searchParams.get("key"), null);
			const copy = adminMail.locator("#copy");
			await copy.click();
			await expect(copy).toHaveText("Copied");
			const shown = (await adminMail.locator("#full").innerText()).trim();
			assert.ok(shown.startsWith(origin + INBOX_PATH + "?email="), shown);
			assert.equal((await adminMail.evaluate(() => navigator.clipboard.readText())) === shown, true);
			assert.equal(await adminMail.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
			return shown;
		};
		const linkA = await personalLink(testerA);
		const linkB = await personalLink(testerB);
		await adminMail.context().close();
		const pageA = await person();
		const pageB = await person();
		for (const [page, address] of [
			[pageA, testerA],
			[pageB, testerB],
		] as const) {
			await page.goto(origin + "/sign-up?lang=en");
			await page.locator("input[type=email]").fill(address);
			await page.getByRole("checkbox", { name: "I am at least 13 years old." }).check();
			await press(page, "Request sign-in code").click();
			await page.locator("#otp-code").waitFor();
		}
		const boxA = await person();
		const boxB = await person();
		await boxA.goto(linkA);
		await boxB.goto(linkB);
		const codeA = await boxA.locator("li").filter({ hasText: testerA }).locator("strong").innerText();
		const codeB = await boxB.locator("li").filter({ hasText: testerB }).locator("strong").innerText();
		assert.equal(await boxA.getByText(testerB).count(), 0);
		assert.equal(await boxB.getByText(testerA).count(), 0);
		assert.equal((await boxA.content()).includes(codeB), false);
		assert.equal((await boxB.content()).includes(codeA), false);
		const stolen = new URL(linkA);
		stolen.searchParams.set("email", testerB);
		assert.equal((await fetch(stolen)).status, 403);
		await pageA.locator("#otp-code").fill(codeA);
		await press(pageA, "Verify code").click();
		await pageA.waitForURL((url) => url.pathname !== "/sign-in/verify");
		await pageB.locator("#otp-code").fill(codeB);
		await press(pageB, "Verify code").click();
		await pageB.waitForURL((url) => url.pathname !== "/sign-in/verify");
		await pageA.getByTestId("approval-waiting").waitFor();
		await pageB.getByTestId("approval-waiting").waitFor();
		pass(`${width} two new addresses signed up, each read only its own code, and A's link with B's address answered 403`);
		for (const one of [pageA, pageB, boxA, boxB]) await one.context().close();

		const newcomer = `new-${run}@example.invalid`;
		const newPage = await person();
		await signIn(newPage, "/sign-up?lang=en", newcomer);
		await newPage.getByTestId("approval-waiting").waitFor();
		assert.equal(await gate(newcomer), "pending");
		await newPage.goto(origin + "/today");
		await newPage.getByTestId("approval-waiting").waitFor();
		await expect(newPage.locator(".tf")).toHaveCount(0);
		await shoot(newPage, "waiting");
		pass(`${width} a new address signed up with the inbox code and sees the waiting screen`);

		const adminPage = await person();
		await signIn(adminPage, "/sign-in?lang=en", admin);
		await reachesToday(adminPage);
		await adminPage.goto(origin + "/admin/approvals");
		await adminPage.getByRole("heading", { name: "People" }).waitFor();
		const line = adminPage.locator(".access-list li").filter({ hasText: newcomer });
		await expect(line).toContainText("Waiting");
		await press(adminPage, `Approve ${newcomer}`).click();
		await expect(line).toContainText("Approved");
		assert.equal(await gate(newcomer), "approved");
		await shoot(adminPage, "approvals");
		// The waiting screen looks again when the person comes back to it.
		await newPage.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
		await reachesToday(newPage);
		await shoot(newPage, "new-person-today");
		pass(`${width} the admin approved them, and they reached Today`);

		const robot = `agent-${run}@example.invalid`;
		const password = crypto.randomUUID();
		// The screen offers the form for the first agent account only. After that the admin's own call makes one.
		const form = adminPage.getByLabel("Email", { exact: true });
		if (await form.count()) {
			await form.fill(robot);
			await adminPage.getByLabel(/^Password, 12/).fill(password);
			await press(adminPage, "Make agent account").click();
			await adminPage.getByRole("status").filter({ hasText: "The agent account is ready" }).waitFor();
		} else assert.equal(await ask(adminPage, "/api/flow/access", { op: "agent_set_password", email: robot, password }), 200);
		const agentPage = await person();
		const refused = agentPage.getByRole("alert").filter({ hasText: "don't open an agent account" });
		for (const word of [password + "x", password]) {
			await agentPage.goto(origin + "/sign-in?lang=en");
			await press(agentPage, "Sign in as an agent").click();
			await agentPage.locator("#agent-email").fill(robot);
			await agentPage.locator("#agent-password").fill(word);
			await press(agentPage, "Sign in with password").click();
			if (word !== password) await refused.waitFor();
		}
		await reachesToday(agentPage);
		// Its own made-up tasks. The database shows them only to a token it knows.
		await agentPage.getByText("Water the office plants").first().waitFor();
		await shoot(agentPage, "agent-today");
		assert.equal((await agentPage.goto(origin + "/admin/approvals"))?.status(), 404);
		await agentPage.goto(origin + "/today");
		assert.equal(await ask(agentPage, "/api/flow/access", { op: "admin_list" }), 403);
		assert.equal(await ask(agentPage, "/api/ai-keys", { op: "list" }), 404);
		pass(`${width} an agent account signed in with its password only, and is no admin`);
		for (const page of [newPage, adminPage, agentPage]) await page.context().close();

		const page = await person();
		const button = (name: string) => press(page, name);
		const shot = (name: string) => shoot(page, name);
		await signIn(page, "/sign-in?lang=en", email);
		await reachesToday(page);
		await page.goto(origin + "/today");
		await page.locator(".tf[data-screen=today] .content > fieldset[aria-busy=false]").waitFor();
		await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
		await shot("today");
		pass(`${width} account A signed in with the inbox code and opened the Workspace`);

		const title = `Link check ${crypto.randomUUID().slice(0, 8)}`;
		await page.goto(origin + "/tasks");
		// Real key presses, as a person types.
		await page.locator("input[name=task]").pressSequentially(title, { delay: 20 });
		await button("Add task").click();
		await button(title).waitFor();
		await page.reload();
		await button(title).waitFor();
		await shot("tasks");
		pass(`${width} a task is still there after a reload`);

		// Reads the model name. It asks a question only on the fake, so a check never spends. The second answer cites the first chat.
		await page.goto(origin + "/chat");
		const label = real ? REAL_MODEL.split("/").at(-1)! : FAKE_MODEL;
		await expect(page.locator(".tp-model-picker select")).toContainText(label);
		if (!real) {
			await page.locator("[data-component=Composer] textarea").pressSequentially("Good morning", { delay: 20 });
			await button("Send").click();
			await page.getByText(/Start with one small step\. Based on (?:Tempo guide|file|link|past chat)\b|This is a test answer from the fake provider/).first().waitFor();
		}
		await shot("chat");
		pass(`${width} the chat names its model: ${label}`);

		assert(dataCalls > 0, "the browser made no InsForge call through the link");
		assert.deepEqual([...blocked], [], "the browser tried another origin: " + [...blocked].join(", "));
		pass(`${width} the browser used ${origin} only (${dataCalls} InsForge calls through it)`);
		for (const one of [page, mail]) await one.context().close();
	}
}
