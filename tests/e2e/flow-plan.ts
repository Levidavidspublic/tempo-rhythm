import { expect, type Page } from "@playwright/test";

// Uses the approved OTP session and disposable PostgreSQL backend from flow-local.
export async function exercisePlan(
	page: Page,
	open: (path: string) => Promise<void>,
) {
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const field = (name: string) => page.locator(`[name="${name}"]`);
	const check = (name: string) =>
		page.getByRole("checkbox", { name, exact: true });
	const block = (title: string) =>
		page.getByRole("button").filter({ hasText: title });
	const date = page.locator('input[type="date"]');
	const ready = async () => {
		await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
		await expect(page.locator(".content > fieldset")).toHaveAttribute(
			"aria-busy",
			"false",
		);
	};
	const reload = async () => {
		await page.reload();
		await expect(button("Commit plan")).toBeEnabled();
		await ready();
	};
	const savePlan = async () => {
		await button("Commit plan").click();
		await expect(page.locator(".saved")).toHaveText("Saved");
		await ready();
	};
	const tasks = [
		"Private task",
		"Draft proposal",
		"Review notes",
		"Call supplier",
	];
	for (const title of tasks.slice(1)) {
		await field("task").fill(title);
		await button("Add task").first().click();
		await page.getByText(title, { exact: true }).first().waitFor();
	}
	await open("/command");
	await expect(
		page.locator(".palette-list").getByRole("button", { name: "Plan my day" }),
	).toBeVisible();
	await open("/today");
	await page
		.locator("main")
		.getByRole("button", { name: "Plan my day" })
		.click();
	await expect(page).toHaveURL(/\/plan$/);
	await expect(field("aim")).toHaveValue("");
	await expect(page.getByText("No plans yet.")).toBeVisible();
	const day = await date.inputValue();
	const intention = "Private plan for the launch";
	await field("aim").fill(intention);
	await page.locator("[data-slot=select-trigger][data-name=energy]").click();
	await page.getByRole("option", { name: "High", exact: true }).click();
	for (const title of tasks.slice(0, 3)) await check(title).check();
	await expect(check(tasks[3])).toBeDisabled();
	await savePlan();
	await reload();
	await expect(field("aim")).toHaveValue(intention);
	await expect(page.locator("[data-slot=select-trigger][data-name=energy]")).toHaveAttribute("data-value", "high");
	for (const title of tasks.slice(0, 3))
		await expect(check(title)).toBeChecked();

	await open("/tasks");
	const deleted = page.locator("[data-task]").filter({ hasText: tasks[1] });
	await deleted.getByRole("button", { name: "Remove" }).click();
	await expect(deleted).toHaveCount(0);
	await open("/plan");
	await expect(check(tasks[1])).toHaveCount(0);
	await check(tasks[3]).check();
	await savePlan();
	await reload();
	for (const title of [tasks[0], tasks[2], tasks[3]])
		await expect(check(title)).toBeChecked();

	const dialog = page.getByRole("dialog");
	const action = async (name: string) => {
		await dialog.getByRole("button", { name, exact: true }).click();
		await expect(dialog).toHaveCount(0);
		await ready();
	};
	const add = async (title: string, time: string) => {
		await button("Schedule block").click();
		await dialog.getByLabel("Title").fill(title);
		await dialog.getByLabel("Start (UTC)").fill(time);
		await action("Save");
		await expect(block(title)).toContainText("Planned");
	};
	await add("Private focus", "09:00");
	await block("Private focus").click();
	await field("time").fill("10:30");
	await action("Save");
	await expect(block("Private focus")).toContainText("10:30");
	await block("Private focus").click();
	await action("Finish");
	await add("Private break", "12:00");
	await block("Private break").click();
	await action("Skip");
	await add("Private spare", "15:00");
	await block("Private spare").click();
	page.once("dialog", (prompt) => prompt.accept());
	await action("Remove");
	await reload();
	await expect(block("Private focus")).toContainText("10:30");
	await expect(block("Private focus")).toContainText("Done");
	await expect(block("Private break")).toContainText("Skipped");
	await expect(block("Private spare")).toHaveCount(0);

	await button("Next").click();
	const tomorrow = await date.inputValue();
	await expect(field("aim")).toHaveValue("");
	await expect(
		page.locator(".plan-layout :checked[type=checkbox]"),
	).toHaveCount(0);
	await expect(page.getByText("No plans yet.")).toBeVisible();
	await add("Private tomorrow", "08:00");
	await open("/calendar");
	await date.fill(tomorrow);
	await block("Private tomorrow").click();
	await expect(page).toHaveURL(/\/plan/);
	await expect(date).toHaveValue(tomorrow);
	await expect(block("Private tomorrow")).toBeVisible();

	const changeZone = async (zone: string) => {
		await open("/settings/preferences");
		await field("zone").fill(zone);
		await field("zone").blur();
		await expect(page.locator("[data-setting]").filter({ has: field("zone") }).locator("output")).toHaveText("Saved");
		await expect(field("zone")).toHaveValue(zone);
		await ready();
	};
	await changeZone("America/Los_Angeles");
	await open("/plan");
	await date.fill(day);
	await expect(field("aim")).toHaveValue(intention);
	await add("Private early", "01:30");
	await reload();
	await date.fill(day);
	await expect(block("Private early")).toContainText("01:30");
	await block("Private early").click();
	await expect(dialog.getByLabel("Start (UTC)")).toHaveValue("01:30");

	for (const width of [360, 390, 1366]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(dialog).toBeVisible();
		const issues = await page
			.locator(".plan-layout, .date-nav, [role=dialog]")
			.evaluateAll((roots) =>
				roots.flatMap((root) =>
					Array.from(root.querySelectorAll("button, input, select:not([aria-hidden=true])")).flatMap(
						(el) => {
							const target = el.matches("[type=checkbox]")
								? el.closest("label")!
								: el;
							const box = target.getBoundingClientRect();
							return box.width < 44 ||
								box.height < 44 ||
								box.x < 0 ||
								box.right > innerWidth ||
								target.scrollWidth > target.clientWidth + 1
								? [target.outerHTML.slice(0, 125)]
								: [];
						},
					),
				),
			);
		expect(issues, `Plan controls at ${width}px`).toEqual([]);
		await dialog.getByRole("button", { name: "Close" }).click();
		await expect(dialog).toHaveCount(0);
		if (process.env.PLAN_SCREENSHOTS) {
			// Include the entire agenda above the fixed mobile navigation.
			await page.setViewportSize({
				width,
				height: await page.evaluate(
					() => document.documentElement.scrollHeight,
				),
			});
			await page.screenshot({
				path: `${process.env.PLAN_SCREENSHOTS}/plan-${width}.png`,
			});
		}
		if (width !== 1366) await block("Private early").click();
	}
	await open("/calendar");
	await date.fill(day);
	await button("Previous").click();
	await block("Private early").click();
	await expect(date).toHaveValue(day);
	await expect(field("aim")).toHaveValue(intention);
	await changeZone("UTC");
	console.log(
		"PASS Plan persistence, task deletion, block lifecycle, calendar dates and zone changes",
	);
	return day;
}
