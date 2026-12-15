import { execFileSync } from "node:child_process";
import { expect, type Page, test } from "@playwright/test";

let script: string;
test.beforeAll(() => {
	script = execFileSync("bun", ["tests/e2e/screens/energy-undo.fixture.tsx"], {
		encoding: "utf8",
		maxBuffer: 8 * 1024 * 1024,
	});
});

test.beforeEach(async ({ page }) => {
	// The fixture server deletes at noon. The device is one hour behind.
	await page.clock.install({ time: new Date("2026-01-01T10:59:59Z") });
	await page.clock.pauseAt(new Date("2026-01-01T11:00:00Z"));
	await page.route("https://fixture.test/**", (route) =>
		route.fulfill({
			contentType: "text/html",
			headers: { date: "Thu, 01 Jan 2026 12:00:00 GMT" },
			body: "",
		}),
	);
	await page.goto("https://fixture.test/tasks/energy");
	await page.setContent('<div id="app"></div>');
	await page.addScriptTag({ content: script });
});

async function removeTask(page: Page, delay = 0) {
	if (delay) {
		await page.evaluate((ms) => {
			document.body.dataset.delay = String(ms);
		}, delay);
	}
	await page.getByRole("button", { name: "Delete Read" }).click();
	if (delay) await page.clock.fastForward(delay);
	await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
}

test("Energy removes Undo at five minutes despite a slow device clock", async ({
	page,
}) => {
	await removeTask(page);
	const undo = page.getByRole("button", { name: "Undo" });
	await page.clock.fastForward(299_999);
	await expect(undo).toBeVisible();
	await page.clock.fastForward(1);
	await expect(undo).toHaveCount(0);
	await expect(page.locator("body")).not.toHaveAttribute(
		"data-restored",
		"yes",
	);
});

test("a click at the deadline cannot beat a delayed timeout", async ({
	page,
}) => {
	await removeTask(page);
	const undo = page.getByRole("button", { name: "Undo" });
	await undo.evaluate((button) => {
		const deadline = performance.now() + 300_000;
		Object.defineProperty(performance, "now", { value: () => deadline });
		button.click();
	});
	await expect(undo).toHaveCount(0);
	await expect(page.locator("body")).not.toHaveAttribute(
		"data-restored",
		"yes",
	);
});

test("correcting the wall clock does not block an in-window restore", async ({
	page,
}) => {
	await removeTask(page);
	await page.clock.setSystemTime(new Date("2026-01-01T12:30:00Z"));
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(page.locator("body")).toHaveAttribute("data-restored", "yes");
});

for (const wake of ["focus", "click"]) {
	test(`sleep with a frozen timer and clock rollback expires Undo on ${wake}`, async ({
		page,
	}) => {
		await removeTask(page);
		const undo = page.getByRole("button", { name: "Undo" });
		const before = await page.evaluate(() => performance.now());
		await page.clock.setSystemTime(new Date("2026-01-01T09:00:00Z"));
		await page.route("**/api/health", (route) =>
			route.fulfill({ headers: { date: "Thu, 01 Jan 2026 12:10:00 GMT" } }),
		);
		if (wake === "focus") await page.evaluate(() => window.dispatchEvent(new Event("focus")));
		else await undo.click();
		await expect(undo).toHaveCount(0);
		expect(await page.evaluate(() => performance.now())).toBe(before);
		await expect(page.locator("body")).not.toHaveAttribute("data-restored", "yes");
	});
}

test("a delayed delete acknowledgement leaves only the remaining time", async ({
	page,
}) => {
	await page.route("**/api/health", (route) =>
		route.fulfill({ headers: { date: "Thu, 01 Jan 2026 12:04:30 GMT" } }),
	);
	await removeTask(page, 270_000);
	await page.clock.fastForward(30_000);
	await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
	await expect(page.locator("body")).not.toHaveAttribute("data-restored", "yes");
});

test("a slow outbound delete still has five minutes after commit", async ({ page }) => {
	await removeTask(page, 270_000);
	await page.clock.fastForward(299_999);
	await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
	await page.clock.fastForward(1);
	await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("a wake expiry invalidates an earlier Undo check still in flight", async ({ page }) => {
	await removeTask(page);
	await page.evaluate(() => {
		const fetchResponse = window.fetch.bind(window);
		window.fetch = async (...args) => {
			const response = await fetchResponse(...args);
			if (response.headers.get("date") === "Thu, 01 Jan 2026 12:00:01 GMT") {
				document.body.dataset.resumed = "yes";
			}
			return response;
		};
	});
	let signalStarted!: () => void;
	const started = new Promise<void>((resolve) => { signalStarted = resolve; });
	let release!: () => void;
	const paused = new Promise<void>((resolve) => { release = resolve; });
	let first = true;
	await page.route("**/api/health", async (route) => {
		if (first) {
			first = false;
			signalStarted();
			await paused;
			await route.fulfill({ headers: { date: "Thu, 01 Jan 2026 12:00:01 GMT" } });
		} else {
			await route.fulfill({ headers: { date: "Thu, 01 Jan 2026 12:06:00 GMT" } });
		}
	});
	const undo = page.getByRole("button", { name: "Undo" });
	await undo.click();
	await started;
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(undo).toHaveCount(0);
	release();
	await expect(page.locator("body")).toHaveAttribute("data-resumed", "yes");
	await expect(page.locator("body")).not.toHaveAttribute("data-restored", "yes");
});
