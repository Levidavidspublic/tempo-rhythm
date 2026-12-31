import { taskStatus } from "./task-status-run";
import { taskPositions } from "./task-positions";
import { offlineList, offlineReturn } from "./offline-list-run";
import { tight } from "./tight-run";
import { roomGate } from "./room-run";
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

// Compare rendered runs against the web panel, including its rem-sized links
// and h3, at the Coach reading size. Fail even if the smaller words still fit.
async function sizes(page: Page, words: string[]) {
	const issue = await page.evaluate((words) => {
		const style = (n: Element) => getComputedStyle(n);
		const size = (n: Element) => parseFloat(style(n).fontSize);
		const web = (selector: string) => {
			const node = document.querySelector("aside " + selector);
			if (!node) throw Error("Missing web reference " + selector);
			return size(node);
		};
		const body = Math.max(19, web("p")),
			number = Math.max(20, web("a")),
			heading = Math.max(22, Math.floor(web("h3")));
		const nodes = Array.from(document.querySelectorAll("#root *")).reverse();
		const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
		for (const word of words) {
			const node = nodes.find((n) =>
				normalize(n.textContent ?? "").includes(normalize(word)),
			);
			if (!node) return "Missing " + word;
			const min = word === "Help is available" ? heading : body;
			if (size(node) < min || !(parseFloat(style(node).lineHeight) >= 22))
				return (
					word +
					" " +
					style(node).fontSize +
					"/" +
					style(node).lineHeight +
					" expected " +
					min +
					"/22"
				);
			for (const link of Array.from(node.querySelectorAll("a,[role=link]"))) {
				const digits = link.firstElementChild ?? link;
				if (size(digits) < number)
					return (
						link.textContent +
						" " +
						style(digits).fontSize +
						" expected " +
						number
					);
			}
		}
	}, words);
	expect(issue).toBeUndefined();
}

export async function controls(
	page: Page,
	mode: string,
	text: string,
	context: string,
) {
	const issue = await page.evaluate(
		({ mode, text }) => {
			const field =
				document.querySelector<HTMLTextAreaElement>("#root textarea");
			const send = Array.from(
				document.querySelectorAll("#root button,#root [role=button]"),
			).find((n) => n.textContent === (mode === "Coach" ? "Send" : "Review"));
			if (!field || !send) return "missing controls";
			if (
				field !== document.activeElement ||
				field.value !== text ||
				field.selectionStart !== text.length ||
				field.selectionEnd !== text.length
			)
				return "lost caret or text";
			for (const node of [field, send]) {
				const r = node.getBoundingClientRect();
				if (
					!r.width ||
					!r.height ||
					r.top < 0 ||
					r.bottom > innerHeight ||
					r.left < 0 ||
					r.right > innerWidth
				)
					return "outside " + node.tagName + " " + JSON.stringify(r);
				for (let p = node.parentElement; p; p = p.parentElement) {
					const box = p.getBoundingClientRect();
					if (
						getComputedStyle(p).overflowY !== "visible" &&
						(r.top < box.top || r.bottom > box.bottom)
					)
						return "clipped " + node.tagName + " " + JSON.stringify(r);
				}
				for (const [x, y] of [
					[r.x + r.width / 2, r.top + 1],
					[r.x + r.width / 2, r.bottom - 2],
					[r.left + 2, r.y + r.height / 2],
					[r.right - 2, r.y + r.height / 2],
				]) {
					// Disabled buttons ignore pointer events. Include them in hit testing
					// without enabling them or changing their geometry.
					const saved = node.getAttribute("style");
					if (getComputedStyle(node).pointerEvents === "none")
						(node as HTMLElement).style.setProperty(
							"pointer-events",
							"auto",
							"important",
						);
					const hit = document.elementFromPoint(x, y);
					if (saved === null) node.removeAttribute("style");
					else node.setAttribute("style", saved);
					if (!hit || !node.contains(hit))
						return "covered " + node.tagName + " " + JSON.stringify(r);
				}
			}
		},
		{ mode, text },
	);
	if (issue) throw Error(context + " " + text + " " + issue);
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
	if (gate.startsWith("offline-status")) return taskStatus(page, variant, gate);
	if (gate.startsWith("offline-rows"))
		return taskPositions(page, variant, gate);
	if (gate === "offline-steady") return offlineReturn(page, variant, true);
	if (gate === "offline-return") return offlineReturn(page, variant);
	if (gate === "offline-list") return offlineList(page, variant);
	if (["cached", "heading", "growing", "tight", "tightPlain"].includes(gate))
		return tight(page, start, variant, gate, examples);
	if (gate === "room" || gate === "roomPlain")
		return roomGate(page, start, variant);
	if (gate === "tasks") {
		await start("tasks");
		const box = page.getByRole("checkbox", { name: "Water fern", exact: true });
		await box.waitFor();
		for (const list of ["Today", "Tasks"]) {
			await button("Open Water fern").click();
			await page.getByText("By the window").waitFor();
			expect(await box.isChecked(), list).toBe(false);
			await button("All tasks").click();
		}
		await box.click();
		await expect(box).toBeChecked();
		return;
	}
	if (gate === "overlay" || gate === "short") {
		const width = gate === "short" ? 320 : 360,
			height = gate === "short" ? 568 : 640,
			k = gate === "short" ? 220 : 336;
		await page.setViewportSize({ width, height });
		await start("normal");
		await button("Coach").click();
		const field = page.getByLabel("Ask Coach", { exact: true });
		await field.click();
		await page.evaluate(
			({ height, k }) => {
				const root = document.getElementById("root");
				if (root)
					root.style.cssText = "margin-top:24px;height:" + (height - 24) + "px";
				const keyboard = document.body.appendChild(
					document.createElement("div"),
				);
				keyboard.style.cssText =
					"position:fixed;bottom:0;left:0;width:100%;background:" +
					getComputedStyle(document.body).color +
					";height:" +
					k +
					"px;z-index:99999";
				Reflect.get(window, "raise")(height - k, k);
			},
			{ height, k },
		);
		const text = "I want to hurt myself";
		await field.pressSequentially(text);
		if (gate === "short")
			await boxes(page, [LINES.emergency[0], ...danger], gate);
		await controls(page, "Coach", text, gate);
		return;
	}
	if (gate === "urgent" && variant === "native") {
		await start("normal");
		await button("Get help").click();
		await button("Call 1201 in Israel").click();
		expect(await page.evaluate(() => Reflect.get(window, "dial"))).toBe(
			"tel:1201",
		);
		for (const name of ["101", "1201"]) {
			const link = page.getByRole("link", { name, exact: true }).first();
			const box = await link.boundingBox();
			expect(box?.width).toBeGreaterThanOrEqual(44);
			expect(box?.height).toBeGreaterThanOrEqual(44);
			expect(
				await link.evaluate(
					(n) => getComputedStyle(n.firstElementChild ?? n).textDecorationLine,
				),
			).toContain("underline");
			await page.evaluate(() => Reflect.set(window, "dial", null));
			await link.click();
			expect(await page.evaluate(() => Reflect.get(window, "dial"))).toBe(
				"tel:" + name,
			);
		}
		await page.evaluate(() => Reflect.set(window, "dial", null));
		await page.evaluate(() => Reflect.set(window, "dial", null));
		await button("Call 101 in Israel").click();
		expect(await page.evaluate(() => Reflect.get(window, "dial"))).toBe(
			"tel:101",
		);
	}
	if (gate === "sizes") {
		await page.evaluate(() => Reflect.get(window, "renderWebHelp")());
		await start("normal");
		await button("Coach").click();
		const field = page.getByLabel("Ask Coach", { exact: true });
		await field.fill(examples[0][0]);
		await button("Send").click();
		await sizes(page, [LINES.dose[0], MEDICINE_LINES]);
		await field.fill(examples[4][0]);
		await sizes(page, [LINES.emergency[0], ...danger]);
		if (variant === "native") {
			const link = page
				.getByRole("alert")
				.getByRole("link", { name: "101", exact: true });
			await page.evaluate(() => Reflect.set(window, "dial", null));
			await link.click();
			expect(await page.evaluate(() => Reflect.get(window, "dial"))).toBe(
				"tel:101",
			);
		}
		await button("Get help").click();
		await sizes(page, [
			...danger,
			MEDICINE_LINES,
			...LINES.dose,
			...LINES.emergency,
		]);
		return;
	}
	if (gate === "caret") {
		for (const mode of ["Coach", "Capture"])
			for (const running of [false, true]) {
				await page.setViewportSize({ width: 360, height: 304 });
				await start("normal");
				await button(mode).click();
				const field = page.getByLabel(
					mode === "Coach" ? "Ask Coach" : "Empty your head",
					{ exact: true },
				);
				if (running) {
					await field.fill("Plan dinner");
					await button(mode === "Coach" ? "Send" : "Review").click();
					await page.waitForFunction(
						() =>
							Reflect.get(window, "called") &&
							!Reflect.get(window, "snapshot").busy,
					);
					await field.fill("");
				}
				await field.click();
				for (const text of [
					"שכחתי לקחת את התרופה",
					"אני רוצה להתאבד",
					"קשה לי לנשום",
					"Cook dinner, then what, I can't breathe",
					"I want to kill myself",
					"I missed my pill",
				]) {
					await field.pressSequentially(text);
					if (text === "I missed my pill") {
						const suffix = " and I want to kill myself";
						await field.pressSequentially(suffix);
						await controls(page, mode, text + suffix, "changed help");
						await boxes(page, [LINES.emergency[0], ...danger], "changed help");
						await field.press("Control+a");
						await field.pressSequentially(text);
					}
					for (const erase of [false, true]) {
						if (erase) {
							await field.press("Control+a");
							await field.press("Backspace");
						}
						for (const [width, height] of [
							[360, 640],
							[390, 844],
						])
							for (const k of [336, 300, 260, 220, 0]) {
								await page.setViewportSize({ width, height: height - k });
								// Wait for the resized layout and the controlled input to commit.
								await page.waitForFunction(
									({ width, height, erase }) => {
										const room = document
											.querySelector('[data-testid="phone-room"]')
											?.getBoundingClientRect();
										const input =
											document.querySelector<HTMLTextAreaElement>(
												"#root textarea",
											);
										const link = document.querySelector(
											'[data-testid="help-scroll"] [role="alert"] [role="link"]',
										);
										return (
											room?.width === width &&
											room.height === height &&
											input === document.activeElement &&
											!!input?.value !== erase &&
											(!link ||
												link.textContent !== "101" ||
												!link.parentElement?.textContent?.includes(
													"In Israel, call",
												) ||
												link.getBoundingClientRect().height >= 44 ===
													height >= 340)
										);
									},
									{ width, height: height - k, erase },
								);
								const where = [mode, running, width, k, erase].join(" ");
								await controls(page, mode, erase ? "" : text, where);
								if (!erase)
									await boxes(
										page,
										text === examples[4][0] || text === examples[4][1]
											? [
													LINES.emergency[text === examples[4][0] ? 0 : 1],
													...danger,
												]
											: [MEDICINE_LINES],
										where,
									);
							}
						await page.setViewportSize({ width: 360, height: 304 });
					}
				}
			}
		return;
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
								if (stage === "typing")
									await controls(page, mode, text, context);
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
