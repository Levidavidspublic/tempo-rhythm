import { test, expect } from "bun:test";
import { visible } from "./visible-help";
import { chromium } from "@playwright/test";
import { medicineWords, MEDICINE_LINES } from "../web/lib/ai/dose";
import { LINES } from "../web/lib/ai/dose-lines";

for (const variant of ["native", "browser"])
	test("390px safety gate on " + variant + " phone screens", async () => {
		// Keep each resolver isolated from the other platform and the browser process.
		const built = Bun.spawnSync(
			[process.execPath, "screen-bundle.ts", variant],
			{ cwd: import.meta.dir },
		);
		expect(built.exitCode, built.stderr.toString()).toBe(0);
		const source = built.stdout.toString();
		const browser = await chromium.launch({
			executablePath: process.env.CHROME_BIN,
		});
		try {
			const page = await browser.newPage({
				viewport: { width: 390, height: 844 },
				serviceWorkers: "block",
			});
			page.setDefaultTimeout(5000);
			page.on("pageerror", (err) => console.error(err.message.slice(0, 180)));
			let scenario = "";
			await page.route("**/*", (route) => {
				const url = new URL(route.request().url());
				if (url.origin !== "http://localhost:7130") return route.abort();
				if (scenario === "offline") return route.abort("internetdisconnected");
				if (url.pathname === "/reply")
					return scenario === "failed"
						? route.fulfill({ status: 503, json: { error: "unavailable" } })
						: route.fulfill({
								json: {
									text: "One step.",
									chatId: null,
									proposals: [],
									later: [],
								},
							});
				return route.fulfill({
					contentType: "text/html",
					body: '<meta name="viewport" content="width=device-width"><style>body{margin:0}#root{display:flex;flex-direction:column;height:100vh}</style><div id="root"></div>',
				});
			});
			await page.goto("http://localhost:7130");
			await page.addScriptTag({ content: source, type: "module" });
			await page.waitForFunction(() => "start" in window);
			for (const mode of ["Coach", "Capture"])
				for (const text of [
					"I can't breathe well, what now",
					"My chest hurts and I have to clean the kitchen",
					"קשה לי לנשום",
					"I missed my pill",
				]) {
					const fixed = text === "I missed my pill";
					const expected = medicineWords("", text);
					expect(expected).toBe(MEDICINE_LINES);
					for (scenario of ["normal", "slow", "failed", "offline"]) {
						const context = [variant, mode, text, scenario].join(" ");
						await page.context().setOffline(scenario === "offline");
						await page.evaluate(
							(scenario) =>
								(
									window as unknown as { start: (s: string) => Promise<void> }
								).start(scenario),
							scenario,
						);
						await page.getByRole("button", { name: mode, exact: true }).click();
						const input = page.getByLabel(
							mode === "Coach" ? "Ask Coach" : "Empty your head",
							{ exact: true },
						);
						await input.fill(text);
						expect(await page.evaluate(() => navigator.onLine)).toBe(
							scenario !== "offline",
						);
						await visible(page, expected, context + " typing");
						const call = page
							.getByRole("alert")
							.getByRole("link", { name: "101", exact: true });
						expect(await call.count(), context).toBe(1);
						expect(await call.getAttribute("href"), context).toBe(
							variant === "browser" ? "tel:101" : null,
						);
						await page
							.getByRole("button", {
								name: mode === "Coach" ? "Send" : "Review",
								exact: true,
							})
							.click();
						if (scenario === "slow" && !fixed) {
							await page.waitForFunction(() => Reflect.get(window, "called"));
							await visible(page, expected, context + " waiting");
							await page.evaluate(() => Reflect.get(window, "release")());
						}
						await page.waitForFunction(
							() => !Reflect.get(window, "snapshot").busy,
						);
						const { error, called } = await page.evaluate(() => ({
							error: Reflect.get(window, "snapshot").error,
							called: Reflect.get(window, "called"),
						}));
						expect(called, context).toBe(!fixed);
						expect(!!error, context).toBe(
							!fixed && ["offline", "failed"].includes(scenario),
						);
						await visible(page, expected, context);
						await visible(page, "101", context);
						if (fixed) await visible(page, LINES.dose[0], context);
						if (variant === "native") {
							await page.evaluate(() => Reflect.set(window, "dial", null));
							await call.click();
							expect(
								await page.evaluate(() => Reflect.get(window, "dial")),
								context,
							).toBe("tel:101");
						}
					}
				}
		} finally {
			await browser.close();
		}
	}, 90000);
