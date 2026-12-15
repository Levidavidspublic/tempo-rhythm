import { expect, test } from "@playwright/test";

if (process.env.TEMPO_E2E_STORAGE_STATE) {
	test.use({ storageState: process.env.TEMPO_E2E_STORAGE_STATE });
}

for (const viewport of [
	{ width: 1440, height: 900, lang: "en" },
	{ width: 390, height: 844, lang: "he" },
]) {
	const he = viewport.lang === "he";
	test.describe(`task boards at ${viewport.width}px`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height } });

		for (const route of ["energy", "checklists"]) {
			test(route, async ({ page }, testInfo) => {
				await page.goto(`/tasks/${route}?lang=${viewport.lang}`);
				const main = page.getByRole("main");
				const heading =
					route === "energy"
						? he
							? "אנרגיה"
							: "Energy"
						: he
							? "רשימות לביצוע"
							: "Checklists";
				await expect(
					main.getByRole("heading", { level: 1, name: heading }),
				).toBeVisible();
				await expect(page.locator("html")).toHaveAttribute(
					"dir",
					he ? "rtl" : "ltr",
				);

				if (route === "energy") {
					const label = he ? "אנרגיה בינונית" : "Medium energy";
					const level = main.getByRole("button", { name: label, exact: true });
					await level.focus();
					await page.keyboard.press("Space");
					await expect(level).toHaveAttribute("aria-pressed", "true");
					await expect(page).toHaveURL(/now=medium/);
					await page.reload();
					await expect(
						main.getByRole("heading", { level: 2 }).first(),
					).toHaveText(label);
					await expect(level).toHaveAttribute("aria-pressed", "true");
				} else {
					await expect(
						main.getByRole("heading", { level: 2 }).first(),
					).toBeVisible();
					const empty = main.getByRole("link", {
						name: he ? "למשימות" : "Go to tasks",
					});
					if (await empty.isVisible()) {
						await expect(empty).toHaveAttribute("href", "/tasks");
					} else {
						await expect(main.getByRole("textbox").first()).toBeVisible();
					}
				}

				await page.evaluate(() => document.fonts.ready.then(() => undefined));
				expect(
					await main.evaluate((el) => el.scrollWidth <= el.clientWidth),
				).toBe(true);
				await testInfo.attach(`${route}-${viewport.width}`, {
					body: await page.screenshot({ animations: "disabled" }),
					contentType: "image/png",
				});
			});
		}
	});
}
