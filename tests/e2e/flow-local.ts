// Run with bash tests/e2e/flow-local.sh against the disposable SQL harness.
// Only use a disposable tempo_test and temporary loopback TLS certificate.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";
import { firstUse } from "../../scripts/walk/first-words";
import { fixture } from "./flow-insforge";
import { exercisePlan } from "./flow-plan";
import { checkFacade } from "./flow-facade";

const cert = process.env.NODE_EXTRA_CA_CERTS!;
const server = await fixture(
	readFileSync(cert, "utf8"),
	readFileSync(cert.replace(/\.crt$/, ".key"), "utf8"),
	undefined,
	process.env.INSFORGE_API_KEY,
);
const browser = await chromium.launch();
const page = await browser.newPage({
	ignoreHTTPSErrors: true,
	viewport: { width: 1366, height: 900 },
	timezoneId: "UTC",
});
page.setDefaultTimeout(12000);
const app = "http://localhost:3219";
const errors = server.errors;
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
	if (m.type() === "error") errors.push(m.text());
});
page.on("websocket", (s) => errors.push("unexpected socket " + s.url()));
await page.route("**/*", (route) => {
	const url = new URL(route.request().url());
	if (![app, "https://127.0.0.1:47119"].includes(url.origin)) {
		errors.push("unexpected network " + url.origin);
		return route.abort();
	}
	return route.continue();
});
const button = (name: string) =>
	page.getByRole("button", { name, exact: true }).first();
async function open(path: string) {
	const response = await page.goto(app + path);
	assert.equal(response?.status(), 200, path);
	await page.locator(".tf fieldset").first().waitFor();
	await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
}
async function layout() {
	const width = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	assert(width <= 0, page.url() + " overflow " + width);
}
async function login(name: string, lang = "en") {
	await page.goto(app + "/sign-in?lang=" + lang);
	await page.locator("input[type=email]").fill(server.users.get(name)!.email);
	await button("Request sign-in code").click();
	const code = page.locator("#otp-code");
	await code.waitFor();
	await code.fill(server.inbox.get(server.users.get(name)!.email)!);
	await page.locator("form button[type=submit]").click();
	if (name === "pending") {
		await page.getByText(/not on the list yet/).waitFor();
		await page.goto(app + "/tasks");
		await expect(page).toHaveURL(/\/sign-in\?/);
		await expect(page.locator(".tf")).toHaveCount(0);
		await button("Use a different email").click();
		await page.locator("input[type=email]").waitFor();
		return;
	}
	await firstUse(page);
	await page.locator(".tf input[name=name]").fill("Owner " + name);
	await expect(page.locator(".tf :is([name=locale], [data-name=locale])")).toHaveCount(0);
	await page.locator(".tf button[type=submit]").click();
	await page.locator("[data-screen=today] fieldset").waitFor();
}
async function logout() {
	await page.locator(".topbar .exit").click();
	await page.locator("input[type=email]").waitFor();
	await page.goto(app + "/today");
	await expect(page).toHaveURL(/\/sign-in\?/);
	await expect(page.locator(".tf")).toHaveCount(0);
}
const screens = [
	"/today",
	"/brain-dump",
	"/tasks",
	"/notes",
	"/daily-note",
	"/week",
	"/projects",
	"/calendar",
	"/plan",
	"/habits",
	"/routines",
	"/goals",
	"/templates",
	"/search",
	"/settings",
];
try {
	await checkFacade(server);
	await login("pending");
	console.log("PASS pending email refused after verification");
	await login("a");
	console.log("PASS approved OTP and onboarding");
	await open("/tasks");
	await page.locator("input[name=task]").fill("Private task");
	await button("Add task").click();
	await page.getByText("Private task", { exact: true }).first().waitFor();
	const plannedDay = await exercisePlan(page, open);
	await open("/notes/new");
	await page.locator("input[name=title]").fill("Private note");
	await button("Start blank").click();
	await button("Save page").waitFor();
	await open("/habits");
	await page.locator("input[name=name]").fill("Private habit");
	await button("Add habit").click();
	const tick = page.locator('button[aria-label^="Private habit "]').last();
	await tick.click();
	await expect(tick).toHaveAttribute("aria-pressed", "true");
	await open("/calendar");
	await button("Add event").click();
	await page.locator("input[name=title]").fill("Private event");
	await button("Save").click();
	await page.getByText("Private event", { exact: true }).first().waitFor();
	await page.reload();
	await page.getByText("Private event", { exact: true }).first().waitFor();
	for (const path of screens) {
		await open(path);
		await layout();
		if (["/tasks", "/notes", "/calendar", "/habits"].includes(path)) {
			const label = path === "/calendar" ? "event" : path.slice(1, -1);
			await page
				.getByText("Private " + label, { exact: true })
				.first()
				.waitFor();
			if (path === "/habits")
				await expect(tick).toHaveAttribute("aria-pressed", "true");
		}
	}
	await logout();
	console.log(
		"PASS task, note, habit check-in and event persisted after reload, sign-out closed Today",
	);
	await page.setViewportSize({ width: 375, height: 812 });
	await login("b", "he");
	await open("/plan");
	await page.locator('input[type="date"]').fill(plannedDay);
	await expect(page.locator("[name=aim]")).toHaveValue("");
	await expect(page.locator(".plan-layout input[type=checkbox]")).toHaveCount(0);
	await expect(page.getByText("No plans yet.")).toBeVisible();
	for (const path of screens) {
		await open(path);
		await expect(page.locator(".tf")).toHaveAttribute("dir", "ltr");
		await layout();
		await expect(page.locator(".tf")).not.toContainText("Private ");
	}
	await logout();
	assert.deepEqual(errors, []);
	console.log(
		"PASS account isolation, 15 screens in English 1366px and English 375px, no overflow, console errors or Convex requests",
	);
} catch (error) {
	console.error(
		page.url(),
		(await page.locator("body").innerText()).slice(-450),
		errors.slice(0, 4),
	);
	throw error;
} finally {
	await browser.close();
	await server.close();
}
