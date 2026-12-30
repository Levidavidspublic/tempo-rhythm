import { scaleText } from "./scaling";
import { expect, type Page } from "@playwright/test";
import { LINES } from "../web/lib/ai/dose-lines";

const numbers =
	"In Israel, call 101 for an emergency or 1201 for emotional support.";
const later =
	"If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust.";
export async function roomGate(
	page: Page,
	start: (s: string) => Promise<void>,
	variant: string,
) {
	await page.evaluate(scaleText);
	await page.evaluate(() => Reflect.set(window, "safeTop", 24));
	await page.setViewportSize({ width: 412, height: 915 });
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	let count = 0;
	for (const mode of ["Coach", "Capture"])
		for (const scenario of ["fresh", "normal", "failed", "offline"])
			for (const lang of [0, 1]) {
				await start(scenario);
				await button(mode).click();
				const field = page.getByLabel(
					mode === "Coach" ? "Ask Coach" : "Empty your head",
					{ exact: true },
				);
				const send = button(mode === "Coach" ? "Send" : "Review");
				if (scenario !== "fresh") {
					await field.fill("Plan dinner");
					await send.click();
					await page.waitForFunction(
						() =>
							Reflect.get(window, "called") &&
							!Reflect.get(window, "snapshot").busy,
					);
					expect(
						await page.evaluate(() => !!Reflect.get(window, "snapshot").error),
					).toBe(scenario !== "normal");
				}
				const text = lang ? "אני רוצה להתאבד" : "I want to hurt myself";
				await field.fill(text);
				await field.focus();
				const inspect = async () => {
					const error = await page.evaluate(checkLayouts, {
						emergency: LINES.emergency[lang],
						numbers,
						later,
						text,
					});
					expect(
						error,
						[variant, mode, scenario, lang].join(" "),
					).toBeUndefined();
					count += 64;
				};
				await inspect();
				await send.click();
				await page.waitForFunction(() => !Reflect.get(window, "snapshot").busy);
				await field.focus();
				await inspect();
			}
	console.log(variant, count, "keyboard and text scale layouts");
}

// Runs inside the rendered page, with an opaque keyboard above its contents.
async function checkLayouts({
	emergency,
	numbers,
	later,
	text,
}: Record<string, string>) {
	const root = document.querySelector<HTMLElement>("#root");
	const room = document.querySelector<HTMLElement>(
		'[data-testid="phone-room"]',
	);
	const scroll = document.querySelector<HTMLElement>(
		'[data-testid="help-scroll"]',
	);
	const field = document.querySelector<HTMLTextAreaElement>("#root textarea");
	const send = Array.from(
		document.querySelectorAll('#root button,#root [role="button"]'),
	).find((el) => ["Send", "Review"].includes(el.textContent ?? ""));
	if (!root || !room || !scroll || !field || !send)
		return "missing controls or help";
	const keyboard = document.body.appendChild(document.createElement("div"));
	const frame = () => new Promise(requestAnimationFrame);
	const normal = (s: string) => s.replace(/\s+/g, " ").trim();
	function find(s: string) {
		const match = Array.from(scroll?.querySelectorAll("*") ?? [])
			.reverse()
			.find((n) => normal(n.textContent ?? "").includes(normal(s)));
		return match?.classList.contains("fixed-answer")
			? match.parentElement
			: match;
	}

	const original = root.style.cssText;
	try {
		for (const [w, h] of [
			[360, 640],
			[390, 844],
			[412, 915],
			[320, 568],
		])
			for (const k of [220, 260, 300, 336])
				for (const over of [true, false])
					for (const scale of [1, 1.3]) {
						const bottom = h - k,
							available = bottom - 24;
						const where = [w, h, k, over ? "overlay" : "resize", scale].join(
							" ",
						);
						root.style.cssText =
							"position:absolute;left:0;top:24px;width:" +
							w +
							"px;height:" +
							((over ? h : bottom) - 24) +
							"px";
						keyboard.style.cssText =
							"position:fixed;left:0;top:" +
							bottom +
							"px;width:100%;bottom:0;z-index:99999;background:" +
							getComputedStyle(document.body).color;
						Reflect.get(window, "raise")(bottom, k, scale);
						Reflect.get(window, "scaleText")(scale);
						await frame();
						const ready = () => {
							const marker = root.querySelector("[data-testid=help-more]");
							const panel = find(numbers)?.getBoundingClientRect();
							const box = scroll.getBoundingClientRect();
							return (
								room.clientHeight === available &&
								panel &&
								panel.top >= box.top &&
								panel.bottom <= box.bottom &&
								(scroll.scrollHeight <= scroll.clientHeight + 1 || marker)
							);
						};
						const deadline = performance.now() + 3000;
						while (!ready()) {
							if (performance.now() > deadline)
								return (
									where +
									" room " +
									room.clientHeight +
									" " +
									scroll.clientHeight +
									" " +
									scroll.scrollHeight +
									" offset " +
									scroll.scrollTop +
									" panel " +
									JSON.stringify(find(numbers)?.getBoundingClientRect())
								);
							await frame();
						}
						const visible = (el: Element) => {
							const r = el.getBoundingClientRect();
							if (
								!r.height ||
								r.top < 24 ||
								r.bottom > bottom ||
								r.left < 0 ||
								r.right > w
							)
								return false;
							for (const y of [r.top + 1, r.bottom - 2]) {
								const hit = document.elementFromPoint(r.left + r.width / 2, y);
								if (!hit || !el.contains(hit)) return false;
							}
							return true;
						};
						const line = find(emergency),
							panel = find(numbers),
							end = find(later);
						if (!line || !panel || !end || !find("Help is available"))
							return where + " missing words";
						if (scale > 1 && parseFloat(getComputedStyle(line).fontSize) < 24)
							return where + " scale";
						for (const [label, node] of [
							["field", field],
							["action", send],

							["numbers", panel],
						] as const) {
							if (!visible(node))
								return (
									where +
									" " +
									label +
									" " +
									JSON.stringify(node.getBoundingClientRect())
								);
						}
						if (field.value !== text || document.activeElement !== field)
							return where + " input";
						const heading = find("Help is available");
						if (
							!heading ||
							heading.getBoundingClientRect().bottom >
								panel.getBoundingClientRect().top + 1
						)
							return where + " order";
						const initial = scroll.scrollTop;
						const clipped = scroll.scrollHeight > scroll.clientHeight + 1;
						if (clipped) {
							const marker = root.querySelector("[data-testid=help-more]");
							if (!marker || !visible(marker))
								return where + " missing continuation";
						}
						// At 1.3x the full uncondensed paragraphs can exceed the viewport.
						// Each paragraph must still be readable from first to last line.
						if (!visible(line)) {
							if (!initial) return where + " hidden emergency";
							scroll.scrollTop = 0;
							if (!visible(line)) return where + " inaccessible emergency";
						}
						scroll.scrollTop = initial;
						if (!visible(end)) {
							if (w === 320 && k === 220 && scale === 1)
								return where + " clipped help";
							scroll.scrollTop = scroll.scrollHeight;
							if (!visible(end)) {
								const rect = end.getBoundingClientRect(),
									view = scroll.getBoundingClientRect();
								if (
									rect.height <= view.height ||
									rect.bottom > view.bottom ||
									rect.bottom < view.top
								)
									return where + " unreachable paragraph";
							}
						}
						scroll.scrollTop = initial;
					}
	} finally {
		keyboard.remove();
		root.style.cssText = original;
		Reflect.get(window, "raise")(915, 0);
	}
}
