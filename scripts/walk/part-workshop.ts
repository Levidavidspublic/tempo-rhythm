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
	await draft.fill("My week and energy\nTea for my sister");
	await button("Make and save").click();
	const paper = page.locator(".wkPaper");
	await expect(paper).toContainText("Tea for my sister");
	await draft.fill("Add Pack a book");
	await button("Save change").click();
	await expect(paper).toContainText("Pack a book");
	await button("Undo").click();
	await expect(paper).not.toContainText("Pack a book");
	await button("Back to workshop").click();
	await page.reload();
	await button("My week and energy").first().click();
	await expect(paper).toContainText("Tea for my sister");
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
	await button("Preview a link").click();
	await button("Share only this preview").click();
	const url = await page.getByLabel("Read-only link").inputValue();
	const tab = await page.context().newPage();
	try {
		await tab.goto(url);
		await expect(tab.locator(".wkPaper")).toContainText("Tea for my sister");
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
                values(${user.id},'Pick up tea','todo','high','low',${now},${now},${now})`;
			await flow("workshop");
			await tour(page, width, process.env.TEMPO_WALK_PICTURES);
			await expect(page.locator(".wkPaper")).toContainText("Pick up tea");
		},
	},
];
