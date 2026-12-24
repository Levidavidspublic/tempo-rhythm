// `--check`: account A signs in with a code from the inbox page and opens the Workspace, at 390 and 1280.
// The browser may use the link's own origin and nothing else.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
import { FAKE_MODEL, REAL_MODEL } from "./ai";
import { INBOX_PATH, isInsforgeCall } from "./front";

type CheckOptions = { origin: string; inboxUrl: string; email: string; shots: string; real: boolean };

export async function check({ origin, inboxUrl, email, shots, real }: CheckOptions, onBrowser: (close: () => Promise<void>) => void) {
	mkdirSync(shots, { recursive: true });
	const pass = (line: string) => console.log("PASS " + line);
	assert.equal((await fetch(origin + INBOX_PATH)).status, 403);
	assert.equal((await fetch(origin + INBOX_PATH + "?key=wrong")).status, 403);
	pass("the inbox refuses without its key");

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
		const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, serviceWorkers: "block" });
		context.setDefaultTimeout(20_000);
		const blocked = new Set<string>();
		let dataCalls = 0;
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
		const page = await context.newPage();
		page.on("response", (response) => {
			if (isInsforgeCall(response.request().method(), new URL(response.url()).pathname) && response.ok()) dataCalls++;
		});
		const mail = await context.newPage();
		const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
		const shot = async (name: string) => {
			const path = join(shots, `${width}-${name}.png`);
			await page.screenshot({ path });
			console.log("SHOT " + path);
		};

		const stranger = `stranger-${crypto.randomUUID()}@example.invalid`;
		for (const address of [stranger, email]) {
			await page.goto(origin + "/sign-in?lang=en");
			await page.locator("input[type=email]").fill(address);
			await button("Request sign-in code").click();
			await page.locator("#otp-code").waitFor();
			await mail.goto(inboxUrl);
			if (address === stranger) {
				await expect(mail.locator("li")).toHaveCount(4);
				await expect(mail.getByText(stranger)).toHaveCount(0);
			}
		}
		pass(`${width} the inbox shows nothing for an address outside the test accounts`);
		const code = await mail.locator("li").filter({ hasText: email }).locator("strong").innerText();
		await page.locator("#otp-code").fill(code);
		await button("Verify code").click();
		// The first sign-in asks for a name. A kept account goes straight to its day.
		const name = page.locator(".tf input[name=name]");
		const today = page.locator(".tf[data-screen=today]");
		await name.or(today).first().waitFor();
		if (await name.isVisible()) {
			await name.fill("Link check");
			await button("Start my day").click();
		}
		await today.waitFor();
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
			await page.getByText(/From your notes: start with one small step|This is a test answer from the fake provider/).first().waitFor();
		}
		await shot("chat");
		pass(`${width} the chat names its model: ${label}`);

		assert(dataCalls > 0, "the browser made no InsForge call through the link");
		assert.deepEqual([...blocked], [], "the browser tried another origin: " + [...blocked].join(", "));
		pass(`${width} the browser used ${origin} only (${dataCalls} InsForge calls through it)`);
		await context.close();
	}
}
