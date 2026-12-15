import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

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
	await page.getByRole("button", { name: "Delete Read" }).click();
	await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
});

test("Energy removes Undo at five minutes despite a slow device clock", async ({
	page,
}) => {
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
	await page.clock.setSystemTime(new Date("2026-01-01T12:30:00Z"));
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(page.locator("body")).toHaveAttribute("data-restored", "yes");
});

for (const wake of ["focus", "click"]) {
	test(`sleep with a frozen timer and clock rollback expires Undo on ${wake}`, async ({
		page,
	}) => {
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
