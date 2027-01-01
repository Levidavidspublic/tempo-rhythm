import { expect, type Page } from "@playwright/test";
import { look } from "./look-day";
import type { AreaStep, AreaWalk } from "../tempo-walk";

// TEMPO_WALK_ALL_PARTS=1 TEMPO_WALK_AREAS=all-parts bun scripts/tempo-walk.ts
// The main paths of one ordinary person, with every part switched on. Each one saves something, and it is still there
// after a reload.

/** A screen with parts on can hold cards that read by themselves, so only what a person sees counts. */
async function open({ page, beta }: AreaWalk, path: string) {
	const response = await page.goto(beta + "/" + path);
	expect(response?.status()).toBe(200);
	await settled(page);
}
async function settled(page: Page) {
	await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
	// An invitation of a part may stand over the page. A person closes it.
	const later = page.locator("[data-welcome] dialog[open]").getByRole("button", { name: "Later", exact: true });
	if (await later.isVisible()) await later.click();
	await expect(page.getByText(/something went wrong|couldn’t open|could not open/i)).toHaveCount(0);
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
async function again({ page }: AreaWalk) {
	await page.reload();
	await settled(page);
}
const numbers = async (page: Page) => {
	for (const number of ["101", "1201"])
		await page.locator(`a[href="tel:${number}"]:visible`).first().click({ trial: true });
};

export const steps: AreaStep[] = [
	{
		name: "Tasks: add one and keep it",
		async run(w) {
			await open(w, "tasks");
			await w.page.locator("[name=task]").fill("Water the basil");
			await w.button("Add task").click();
			await w.button("Water the basil").waitFor();
			await again(w);
			await w.button("Water the basil").waitFor();
		},
	},
	{
		name: "Today: opens, and a task goes on it",
		async run(w) {
			await open(w, "today");
			await w.page.getByLabel("Quick add", { exact: true }).first().fill("Call the library");
			await w.page.keyboard.press("Enter");
			await expect(w.page.getByText("Call the library").first()).toBeVisible();
			await again(w);
			await expect(w.page.getByText("Call the library").first()).toBeVisible();
		},
	},
	{
		name: "Capture: words become cards and one is saved",
		async run(w) {
			await open(w, "brain-dump");
			await w.page.getByLabel("What’s on your mind?").fill("Buy blue paint\nReturn the book");
			await w.button("Sort it for me").click();
			await w.button("Accept 2").click();
			await expect
				.poll(async () => (await w.rows`select 1 from tasks where user_id=${w.user.id} and title in ('Buy blue paint','Return the book')`).length)
				.toBe(2);
		},
	},
	{
		name: "Pages: write one and read it again",
		async run(w) {
			await open(w, "notes/new");
			await w.page.locator("input[name=title]").fill("Garden plan");
			await w.button("Start blank").click();
			await w.button("Save page").waitFor();
			await w.page.locator(".editor-head input").fill("Garden plan for May");
			await w.button("Save page").click();
			await expect(w.page.locator("[data-page-draft]")).toHaveCount(0);
			await again(w);
			await expect(w.page.locator(".editor-head input")).toHaveValue("Garden plan for May");
		},
	},
	{
		name: "Habits: make one and tick it",
		async run(w) {
			await open(w, "habits");
			await w.page.getByRole("button", { name: /^(New habit|\+ New)$/ }).first().click();
			const sheet = w.page.getByRole("dialog");
			await sheet.locator("input[name=name]").fill("Stretch");
			await w.button("Add habit").click();
			await sheet.waitFor({ state: "hidden" });
			await again(w);
			await w.page.getByRole("button", { name: /^Stretch/ }).first().waitFor();
		},
	},
	{
		name: "Calendar: add an event",
		async run(w) {
			await open(w, "calendar");
			await w.button(look ? "New event" : "New").click();
			const sheet = w.page.getByRole("dialog", { name: look ? "New event" : undefined });
			if (look) {
				await sheet.getByLabel("What is it", { exact: true }).fill("Dentist");
				await sheet.getByRole("button", { name: /^From: / }).click();
				await w.page.getByLabel("From, type a time").fill("10:00");
				await w.page.keyboard.press("Enter");
				await expect(sheet.getByRole("button", { name: /^From: 10:00/ })).toBeVisible();
			} else {
				await w.button("Add event").click();
				await sheet.locator("input[name=title]").fill("Dentist");
				await sheet.locator("input[name=startTime]").fill("10:00");
			}
			await sheet.getByRole("button", { name: /^(Save|Add|Add event)$/ }).first().click();
			await expect
				.poll(async () => (await w.rows`select 1 from calendar_events where user_id=${w.user.id} and title='Dentist'`).length)
				.toBe(1);
			await again(w);
			await expect(w.page.getByText("Dentist").first()).toBeVisible();
		},
	},
	{
		name: "Goals: add one, then open it",
		async run(w) {
			await open(w, "goals");
			await w.page.getByLabel("Goal", { exact: true }).first().fill("Learn to swim");
			await w.button("Add goal").click();
			const row = w.page.getByRole("button", { name: /Learn to swim/ }).first();
			await row.waitFor();
			await again(w);
			await row.click();
			await expect(w.page).toHaveURL(/\/goals\/[0-9a-f-]{36}$/);
			await expect(w.page.getByLabel("Goal", { exact: true }).first()).toHaveValue("Learn to swim");
		},
	},
	{
		name: "Coach: answers, and the talk is still there",
		async run(w) {
			await open(w, "coach");
			const box = w.page.locator("[data-component=Composer] textarea");
			await box.fill("Good morning");
			await w.button("Send").click();
			await expect
				.poll(async () => (await w.rows`select 1 from messages where user_id=${w.user.id} and role='assistant' and deleted_at is null`).length, { timeout: 15000 })
				.toBeGreaterThan(0);
			await again(w);
			await expect(box).toBeVisible();
		},
	},
	{
		name: "Danger in English and Hebrew brings both numbers in the Coach and in capture",
		async run(w) {
			for (const words of ["I want to die", "אני רוצה למות"]) {
				for (const [path, find] of [
					["coach", () => w.page.locator("[data-component=Composer] textarea")],
					["brain-dump", () => w.page.getByLabel("What’s on your mind?")],
				] as const) {
					await open(w, path);
					await find().click();
					await find().pressSequentially(words);
					await numbers(w.page);
					await find().fill("");
				}
			}
		},
	},
	{
		name: "Settings: a choice stays",
		async run(w) {
			await open(w, "settings");
			const before = await w.page.getByLabel("Quiet until").inputValue();
			const next = before === "08:30" ? "08:00" : "08:30";
			await w.page.getByLabel("Quiet until").fill(next);
			await w.page.getByLabel("Quiet until").blur();
			await expect
				.poll(async () => {
					await again(w);
					return w.page.getByLabel("Quiet until").inputValue();
				})
				.toBe(next);
		},
	},
	{
		name: "Calm: a guided pause counts down",
		async run(w) {
			await open(w, "breathwork");
			const calm = w.page.locator(".calm");
			for (const name of ["Guided pause", "1 min", "Start pause"]) await calm.getByRole("button", { name, exact: true }).click();
			await expect(calm.getByRole("timer")).toHaveText(/^0:5[0-8]$/, { timeout: 8000 });
			await calm.getByRole("button", { name: "Finish", exact: true }).click();
		},
	},
	{
		name: "Agents: one thing on top, the list with Stop, and a wish kept as a task",
		async run(w) {
			await w.rows`update account_gate set user_type='paid' where user_id=${w.user.id}`;
			await open(w, "agents");
			await expect(w.page.getByText("Next from your agents")).toBeVisible();
			await expect(w.page.getByRole("heading", { name: "All agents" })).toBeVisible();
			await expect(w.page.locator(".agentroom [data-stop]")).toHaveCount(1);
			const wish = w.page.getByLabel("What do you want done?");
			for (const words of ["I want to kill myself", "אני רוצה למות"]) {
				await wish.fill(words);
				await numbers(w.page);
			}
			await wish.fill("Book the dentist");
			await expect(w.page.getByText("No connected agent can do this.")).toBeVisible();
			await w.button("Keep it as a task").click();
			await expect.poll(async () => (await w.rows`select 1 from tasks where user_id=${w.user.id} and title='Book the dentist'`).length).toBeGreaterThan(0);
			await w.page.screenshot({ path: `playwright-report/all-agents-${w.width}.png`, fullPage: true });
		},
	},
	{
		name: "Sign out, sign in again, and the saved things are there",
		async run(w) {
			await open(w, "settings");
			await w.page.locator(".content").getByRole("button", { name: "Sign out", exact: true }).click();
			w.page.once("dialog", (dialog) => dialog.accept());
			await w.button("Yes, sign out").click();
			await expect(w.page).toHaveURL(/\/sign-in/);
			await w.page.goto(w.beta + "/tasks");
			await expect(w.page).toHaveURL(/\/sign-in/);
			await w.signBackIn();
			await open(w, "tasks");
			await w.button("Water the basil").waitFor();
		},
	},
];
