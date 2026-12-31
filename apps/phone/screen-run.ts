import { keyboardGate } from "./keyboard-run";
import { execFileSync } from "node:child_process";
import { visible } from "./visible-help";
import { chromium, expect } from "@playwright/test";
import { medicineWords, MEDICINE_LINES } from "../web/lib/ai/dose";
import { LINES } from "../web/lib/ai/dose-lines";

const [, , bun, variant] = process.argv;
const source = execFileSync(
	bun,
	["screen-bundle.ts", variant, process.argv[4] ?? ""],
	{
		encoding: "utf8",
		maxBuffer: 16 * 1024 * 1024,
	},
);
let checked = 0;
const browser = await chromium.launch({
	executablePath: process.env.CHROME_BIN,
	args: !/^(room|tight)/.test(process.argv[4])
		? []
		: [
				"--font-render-hinting=" +
					(process.argv[4]?.endsWith("Plain") ? "none" : "full"),
			],
});
try {
	const page = await browser.newPage({
		hasTouch: process.argv[4]?.startsWith("offline-"),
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
							text: scenario === "urgent" ? LINES.emergency[0] : "One step.",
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
	if (process.argv[4] === "opening") {
		for (const urgent of [true, false]) {
			const actual = await page.evaluate(
				(urgent) => Reflect.get(window, "start")(urgent),
				urgent,
			);
			// Center the measured box in 152 points and again after the keyboard shrinks.
			// Panel center is 141 + 35 + 43. Dose center is 174 + 2 + 14.5.
			expect(actual).toEqual({
				first: 1,
				positions: [
					{ y: urgent ? 143 : 115, animated: false },
					{ y: urgent ? 115 : 86, animated: false },
				],
				signs: ["↕", "↕"],
			});
		}
	} else if (process.argv[4])
		await keyboardGate(
			page,
			variant,
			(s) => {
				scenario = s;
			},
			process.argv[4],
		);
	else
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
					checked++;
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
if (!process.argv[4]) expect(checked).toBe(32);
if (!process.argv[4]) console.log(variant, checked, "screen cases passed");
