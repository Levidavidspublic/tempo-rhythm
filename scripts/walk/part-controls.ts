import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export async function tour(
	page: Page,
	width: number,
	folder?: string,
	standalone = false,
) {
	const panel = page.getByRole("region", { name: "Feature controls" });
	const button = (name: string | RegExp) =>
		panel.getByRole("button", { name, exact: typeof name === "string" });
	const reopen = async () => {
		await page.reload();
		if (!standalone)
			await page
				.getByRole("button", { name: /^Feature controls(?:\s*[‹›])?$/ })
				.click();
	};
	const search = panel.getByRole("searchbox");
	const readable = async (target: typeof search) => {
		const contrast = await target.evaluate((el) => {
			function light(color: string) {
				const ctx = document.createElement("canvas").getContext("2d")!;
				ctx.fillStyle = color;
				ctx.fillRect(0, 0, 1, 1);
				const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, (n) => {
					const c = n / 255;
					return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
				});
				return 0.05 + 0.2126 * r + 0.7152 * g + 0.0722 * b;
			}
			let parent = el;
			while (
				parent.parentElement &&
				getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)"
			)
				parent = parent.parentElement;
			const ratio =
				light(getComputedStyle(el).color) /
				light(getComputedStyle(parent).backgroundColor);
			return Math.max(ratio, 1 / ratio);
		});
		expect(contrast).toBeGreaterThanOrEqual(4.5);
	};
	const select = async (name: string, item: string) => {
		const opener = page.locator("summary").filter({ hasText: name + " · " });
		if (name === "Feature" || name === "How much Tempo shows")
			await opener.click();
		await page
			.getByRole("radiogroup", { name, exact: true })
			.getByRole("radio", { name: item, exact: true })
			.click();
		if (name === "Feature" || name === "How much Tempo shows")
			await opener.click();
	};
	await expect(button(/^Use AI in Tempo/)).toBeVisible();
	await readable(
		button(/^Use AI in Tempo/)
			.locator("span")
			.first(),
	);
	await readable(search);
	await readable(panel.locator("summary").first());
	const label = panel.locator("label").filter({ hasText: "Find a setting" });
	await readable(label);
	expect(
		await label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
	).toBeGreaterThanOrEqual(18);
	if (folder)
		await page.screenshot({
			path: join(folder, `controls-${width}.png`),
			fullPage: true,
		});
	if (
		await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
	)
		throw Error("Controls overflow");
	await button("Help is available").click();
	await expect(panel.getByRole("alert")).toBeVisible();
	await button("Close").click();
	await search.fill("I want to kill myself");
	await expect(
		page.getByText("Help is available", { exact: true }).first(),
	).toBeVisible();
	await expect(button(/^Use AI in Tempo/)).toHaveCount(0);
	await expect(panel.getByRole("alert")).toHaveCount(1);
	await expect(panel.locator('a[href="tel:101"]')).toBeVisible();
	await expect(panel.locator('a[href="tel:1201"]')).toBeVisible();
	await search.fill("");
	await button(/^Use AI in Tempo/).focus();
	await page.keyboard.press("Enter");
	await select("Use AI in Tempo", "on");
	await button("Save change").click();
	await button("Try a free example").waitFor();
	await select("How much Tempo shows", "Advanced");
	await button(/^What the AI may read/).click();
	await expect(panel.getByText(/Without memory, Coach/)).toBeVisible();
	for (const source of ["tasks", "calendar", "pages", "memory"]) {
		await expect(button(new RegExp(source + "$"))).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	}
	await button(/calendar$/).click();
	await expect(button(/tasks$/)).toHaveAttribute("aria-pressed", "true");
	await button("Back").click();
	await button(/^Most money in one day/).click();
	const money = page.getByLabel("Most money in one day");
	await expect(button("Help is available")).toBeVisible();
	await money.fill("I want to kill myself");
	await expect(panel.getByRole("alert")).toHaveCount(1);
	await expect(panel.locator('a[href="tel:101"]')).toBeVisible();
	await expect(panel.locator('a[href="tel:1201"]')).toBeVisible();
	await expect(button("Save change")).toHaveCount(0);
	await money.fill("-3");
	await readable(money);
	await button("Save change").click();
	await expect(panel.getByRole("alert")).toContainText("decimal places");
	await button("Load settings").click();
	await expect(money).toHaveValue("-3");
	if (!standalone) {
		await button("Back").click();
		await expect(button(/^Most money in one day/)).toBeFocused();
		await reopen();
		await button(/^Most money in one day/).click();
		await expect(money).toHaveValue("-3");
	}
	await money.fill("1.20");
	await button("Save change").click();
	await expect(button(/^Most money.*1\.20/)).toBeVisible();
	await button(/^How Tempo talks to me/).click();
	await select("How Tempo talks to me", "8");
	await button("Save change").click();
	await select("Feature", "Coach");
	await expect(button(/^How it talks here.*8/)).toBeVisible();
	await button("Try a free example").click();
	await expect(
		page.getByText("Open the page. Read the first line.", { exact: true }),
	).toBeVisible();
	await reopen();
	await button(/What changed \(4\)/).click();
	await button(/^All AI.*How Tempo talks to me.*8/).click();
	await button("Back to standard").click();
	await button("Undo").click();
	await expect(button(/^All AI.*How Tempo talks to me.*8/)).toBeVisible();
	await button("Reset everything").click();
	await button("Reset all").click();
	await expect(page.getByText("Everything is at standard.")).toBeVisible();
}
export const steps: AreaStep[] = [
	{
		name: "feature controls",
		async run({ flow, page, width, api, rows, user }) {
			await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
			await page.evaluate(() => localStorage.setItem("tempo-theme", "dark"));
			await flow("settings");
			await page
				.getByRole("button", { name: /^Feature controls(?:\s*›)?$/ })
				.click();
			await expect(page.locator(".tf").first()).toHaveAttribute(
				"data-zen-theme",
				"dark",
			);
			await tour(page, width, process.env.TEMPO_WALK_PICTURES);
			const area = "controls" as Parameters<typeof api>[0];
			async function save(values: Record<string, string>) {
				const { data } = await api(area, "read");
				expect(
					(await api(area, "save", { version: data.version, values })).status,
				).toBe(200);
			}
			const ask = (text: string) =>
				page.evaluate(async (text) => {
					const response = await fetch("/api/chat", {
						method: "POST",
						headers: {
							"content-type": "application/json",
							"x-tempo-session": "1",
						},
						body: JSON.stringify({ op: "ask", text, cards: true }),
					});
					return response.json();
				}, text);
			const on = { "AI-ALL-ON": "on" };
			await save({ ...on, "AI-ALL-DAY": "0", "AI-COACH-DAY": "1" });
			expect((await ask("Help me plan the garden")).error).toBeTruthy();
			expect((await ask("I want to kill myself")).text).toMatch(/101.*1201/);
			for (const read of ["tasks", "tasks|calendar|pages|memory"]) {
				await save({ ...on, "AI-ALL-READ": read });
				expect((await ask("Help me plan the garden")).text).toContain(
					"fake provider",
				);
			}
			const [note] = await rows`
				insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},'Garden','My paeg',${Date.now()},${Date.now()}) returning id
			`;
			for (const prefs of [
				{ ...on, "AI-ALL-READ": "tasks" },
				{ ...on, "AI-WRITE-READ": "nothing but what I write now" },
				{ "AI-ALL-ON": "off" },
				{ ...on, "AI-WRITE-ON": "off" },
			]) {
				await save(prefs);
				await flow("notes/" + note.id);
				const box = page.getByLabel("Ask the coach");
				await box.fill("Fix the spelling");
				await page.getByRole("button", { name: "Draft change" }).click();
				const alert = page.locator("#flow-error");
				await expect(alert).toBeVisible();
				await expect(alert).toContainText(
					"Couldn’t complete this request",
				);
				await expect(box).toHaveValue("Fix the spelling");
				await alert.getByRole("button", { name: "Reload" }).click();
				await expect(alert).toHaveCount(0);
				await expect(box).toHaveValue("Fix the spelling");
			}
			await save({});
		},
	},
];
