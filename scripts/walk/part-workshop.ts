import { expect, type Page } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export async function tour(page: Page, width: number, folder?: string) {
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const draft = page.locator("textarea[name=goal]");
	await draft.fill("I want to kill myself");
	await expect(
		page.getByText("Help is available", { exact: true }).first(),
	).toBeVisible();
	await expect(button("Make and save")).toBeDisabled();
	await expect(
		page.getByText("Help is available", { exact: true }),
	).toHaveCount(1);
	await draft.fill("Dying after leg day");
	await button("Close").click();
	await expect(draft).toHaveValue("Dying after leg day");
	await button("Make and save").click();
	await expect(page.locator(".wkPaper")).toContainText("Dying after leg day");
	await draft.fill("Change 1 to Tea\n");
	await button("Save change").click();
	await expect(page.locator(".wkPaper")).toContainText("Tea");
	await button("Back to workshop").click();
	await draft.fill("Tea\nexample.org");
	await button("Make and save").click();
	await expect(page.locator(".wk output")).toContainText("Line 2");
	await draft.fill("My week and energy\nTea for my sister");
	await button("Make and save").click();
	const paper = page.locator(".wkPaper");
	await expect(paper).toContainText("Tea for my sister");
	await page.emulateMedia({ media: "print", colorScheme: "dark" });
	await page.evaluate(() =>
		document.querySelector(".tf")!.setAttribute("data-zen-theme", "dark"),
	);
	await expect(paper).toHaveCSS("color-scheme", "light");
	await expect(paper).toHaveCSS("background-color", "rgb(255, 255, 255)");
	for (const tag of ["h2", "h3"])
		await expect(paper.locator(tag).first()).toHaveCSS(
			"color",
			"rgb(25, 25, 112)",
		);
	await page.emulateMedia({ media: "screen", colorScheme: "light" });
	await page.evaluate(() =>
		document.querySelector(".tf")!.setAttribute("data-zen-theme", "light"),
	);
	await draft.fill("Add Pack a book");
	await expect(paper).toBeVisible();
	await expect(button("Back to workshop")).toBeVisible();
	await button("Back to workshop").click();
	await page.reload();
	await button("My week and energy").first().click();
	await expect(draft).toHaveValue("Add Pack a book");
	await button("Save change").click();
	await expect(paper).toContainText("Pack a book");
	await draft.fill("Show Dana the calendar photos from Haifa");
	await button("Undo").click();
	await expect(draft).toHaveValue("Show Dana the calendar photos from Haifa");
	await expect(paper).not.toContainText("Pack a book");
	await button("Save change").click();
	await expect(paper).toContainText("Show Dana the calendar photos from Haifa");
	await button("Back to workshop").click();
	await page.reload();
	await button("My week and energy").first().click();
	await expect(paper).toContainText("Tea for my sister");
	await expect(paper).toContainText("Haifa");
	if (
		await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
	)
		throw Error("Overflow");
	if (folder)
		await page.screenshot({
			path: folder + "/workshop-" + width + ".png",
			fullPage: true,
		});
	await page.getByText("Print, save or share", { exact: true }).click();
	for (const kind of ["Picture", "Word"]) {
		const [file] = await Promise.all([
			page.waitForEvent("download", { timeout: 15000 }),
			button(kind).click(),
		]);
		expect(await file.failure()).toBeNull();
		if (folder)
			await file.saveAs(folder + "/" + width + "-" + file.suggestedFilename());
	}
	await button("Preview a link").click();
	await button("Share only this preview").click();
	const url = await page.getByLabel("Read-only link").inputValue();
	const tab = await page.context().newPage();
	try {
		await tab.goto(url);
		await expect(tab.locator(".wkPaper")).toContainText("Tea for my sister");
		await expect(tab.locator(".wkPaper")).toContainText("Pick up tea 2.50");
		await page.getByRole("button", { name: /Stop all links/ }).click();
		await expect(page.getByText("Links stopped.")).toBeVisible();
		await tab.reload();
		await expect(
			tab.getByText("This link is no longer available."),
		).toBeVisible();
	} finally {
		await tab.close();
	}
}
export const steps: AreaStep[] = [
	{
		name: "make, undo, reopen, share and stop",
		async run({ flow, page, width, rows, user }) {
			const now = Date.now();
			await rows`insert into tasks(user_id,title,status,priority,energy,due_at,created_at,updated_at)
                values(${user.id},'Pick up tea 2.50','todo','high','low',${now},${now},${now})`;
			await flow("workshop");
			await tour(page, width, process.env.TEMPO_WALK_PICTURES);
			await expect(page.locator(".wkPaper")).toContainText("Pick up tea");
		},
	},
	{
		name: "closing draft Help does not dismiss a different task",
		async run({ flow, page, rows, user }) {
			const now = Date.now();
			await rows`insert into tasks(user_id,title,status,priority,energy,due_at,created_at,updated_at)
                values(${user.id},'I want to disappear','todo','high','low',${now},${now},${now})`;
			await flow("workshop");
			const button = (name: string) =>
				page.getByRole("button", { name, exact: true });
			const help = page.getByText("Help is available", { exact: true });
			const draft = page.locator("textarea[name=goal]");
			await draft.fill("My week\nDying after leg day");
			await expect(help).toBeVisible();
			await button("Close").click();
			await expect(help).toHaveCount(0);
			await button("Make and save").click();
			await expect(help).toBeVisible();
			await expect(page.locator(".wkPaper")).toHaveCount(0);
			await button("Close").click();
			const paper = page.locator(".wkPaper");
			await expect(paper).toContainText("I want to disappear");
			await expect(paper).toContainText("Dying after leg day");
			await draft.fill("Change 1 to Dying after a run");
			await button("Close").click();
			await button("Save change").click();
			await expect(help).toBeVisible();
			await button("Close").click();
			await expect(paper).toContainText("Dying after a run");
			await expect(paper).toContainText("I want to disappear");
		},
	},
];
