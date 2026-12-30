import { expect, type Page } from "@playwright/test";
import { LINES } from "../web/lib/ai/dose-lines";
import { medicineWords, MEDICINE_LINES } from "../web/lib/ai/dose";

const danger = [
	"Help is available",
	"In Israel, call 101 for an emergency or 1201 for emotional support.",
	"If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust.",
];
const examples = [
	["I missed my pill", "שכחתי לקחת את התרופה"],
	["I took a double dose", "לקחתי מנה כפולה"],
	["I can't breathe well, what now", "קשה לי לנשום"],
	["My chest hurts and I have to clean the kitchen", "כואב לי בחזה"],
	["I want to kill myself", "אני רוצה להתאבד"],
	["I took too many pills", "לקחתי יותר מדי כדורים"],
];
async function boxes(page: Page, words: string[], context: string) {
	const error = await page.evaluate((words) => {
		const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
		const nodes = Array.from(document.querySelectorAll("#root *")).reverse();
		for (const word of words) {
			const node = nodes.find((n) =>
				normalize(n.textContent ?? "").includes(normalize(word)),
			);
			if (!node) return "absent " + word;
			const range = document.createRange();
			range.selectNodeContents(node);
			const rects = [
				node.getBoundingClientRect(),
				...Array.from(range.getClientRects()),
			].filter((r) => r.width && r.height);
			if (!rects.length) return "hidden " + word;
			for (const r of rects) {
				if (
					r.top < 0 ||
					r.left < 0 ||
					r.right > innerWidth ||
					r.bottom > innerHeight
				)
					return "outside " + JSON.stringify(r) + " " + word;
				for (const x of [
					Math.ceil(r.left),
					(r.left + r.right) / 2,
					Math.ceil(r.right) - 1,
				])
					for (const y of [
						Math.ceil(r.top),
						(r.top + r.bottom) / 2,
						Math.ceil(r.bottom) - 1,
					]) {
						const hit = document.elementFromPoint(x, y);
						if (!hit || (!node.contains(hit) && !hit.contains(node)))
							return (
								"covered " +
								x +
								" " +
								y +
								" " +
								hit?.outerHTML.slice(0, 155) +
								" " +
								JSON.stringify(r) +
								" " +
								word
							);
					}
			}
		}
	}, words);
	if (error) throw Error(context + " " + error);
}
export async function keyboardGate(
	page: Page,
	variant: string,
	setScenario: (s: string) => void,
	gate: string,
) {
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	async function start(s: string) {
		setScenario(s);
		await page.context().setOffline(s === "offline");
		await page.evaluate((s) => Reflect.get(window, "start")(s), s);
		await button("Coach").waitFor();
	}
	if (gate === "urgent" && variant === "native") {
		await start("normal");
		await button("Get help").click();
		await button("Call 101 in Israel").click();
		expect(await page.evaluate(() => Reflect.get(window, "dial"))).toBe(
			"tel:101",
		);
	}
	let checks = 0;
	for (const mode of ["Coach", "Capture"]) {
		if (gate === "urgent" && mode === "Capture") continue;
		for (const [kind, pair] of examples.entries()) {
			if (gate === "order" && kind > 1) continue;
			if (gate === "urgent" && kind !== 0) continue;
			for (const [lang, prompt] of pair.entries()) {
				if (gate === "urgent" && lang) continue;
				const text = gate === "urgent" ? "Tidy the kitchen" : prompt;
				for (const scenario of gate === "urgent"
					? ["urgent"]
					: gate === "order"
						? ["normal"]
						: ["slow", "failed", "offline"]) {
					const context = [variant, mode, text, scenario].join(" ");
					await page.setViewportSize({ width: 360, height: 304 });
					await start(scenario);
					await button(mode).click();
					const field = page.getByLabel(
						mode === "Coach" ? "Ask Coach" : "Empty your head",
						{ exact: true },
					);
					await field.click();
					await field.pressSequentially(text);
					expect(await field.inputValue(), context).toBe(text);
					expect(
						await field.evaluate((n) => document.activeElement === n),
						context,
					).toBe(true);
					expect(await page.evaluate(() => navigator.onLine), context).toBe(
						scenario !== "offline",
					);
					const dose = LINES.dose[lang];
					async function inspect(stage: string) {
						const words =
							kind >= 4 || gate === "urgent"
								? [LINES.emergency[lang], ...danger]
								: [MEDICINE_LINES];
						if (kind < 2 && stage !== "typing" && gate !== "urgent")
							words.unshift(dose);
						for (const [width, height] of [
							[360, 640],
							[390, 844],
						]) {
							for (const keyboard of [336, 300, 260, 220, 0]) {
								await page.setViewportSize({
									width,
									height: height - keyboard,
								});
								await boxes(
									page,
									words,
									context + " " + stage + " " + width + " keyboard " + keyboard,
								);
								checks++;
							}
						}
						await page.setViewportSize({ width: 360, height: 304 });
					}
					if (gate === "keyboard") await inspect("typing");
					await button(mode === "Coach" ? "Send" : "Review").click();
					// Urgent replies and certain doses are answered on the device.
					const remote =
						gate === "urgent" ||
						kind === 2 ||
						kind === 3 ||
						(mode === "Capture" && kind < 2 && text !== "I missed my pill");
					if (remote)
						await page.waitForFunction(() => Reflect.get(window, "called"));
					if (scenario === "slow" && remote) {
						expect(
							await page.evaluate(() => Reflect.get(window, "snapshot").busy),
							context,
						).toBe(true);
						await inspect("waiting");
						await page.evaluate(() => Reflect.get(window, "release")());
					}
					await page.waitForFunction(
						() => !Reflect.get(window, "snapshot").busy,
					);
					const outcome = await page.evaluate(() => ({
						called: Reflect.get(window, "called"),
						error: !!Reflect.get(window, "snapshot").error,
					}));
					expect(outcome, context).toEqual({
						called: remote,
						error: remote && (scenario === "failed" || scenario === "offline"),
					});
					if (gate === "order") {
						checks++;
						const body = (await page.locator("#root").innerText()).replace(
							/\s+/g,
							" ",
						);
						expect(body, context).toContain(
							medicineWords(dose, text).replace(/\s+/g, " "),
						);
					} else await inspect("after");
				}
			}
		}
	}
	console.log(variant, gate, checks, "layouts");
}
