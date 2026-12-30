import { expect, type Page } from "@playwright/test";
import { scaleText } from "./scaling";
export async function tight(
	page: Page,
	start: (s: string) => Promise<void>,
	variant: string,
	gate: string,
	examples: string[][],
) {
	await page.setViewportSize({ width: 412, height: 915 });
	await page.evaluate(scaleText);
	await start(gate === "cached" ? "cached" : "normal");
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	if (gate === "cached") {
		await button("Open Water fern").click();
		await expect(
			page.getByText("This task can’t open until your day loads."),
		).toBeVisible();
		await expect(button("Open Water fern")).toBeVisible();
		return;
	}
	const modes = gate.startsWith("tight") ? ["Coach", "Capture"] : ["Coach"];
	if (!gate.startsWith("tight")) await button("Coach").click();
	await page.evaluate(() => {
		const root = document.querySelector<HTMLElement>("#root")!;
		root.style.cssText = "margin-top:24px;height:544px";
		const keyboard = document.body.appendChild(document.createElement("div"));
		keyboard.id = "keyboard";
		keyboard.style.cssText =
			"position:fixed;bottom:0;left:0;width:100%;height:336px;z-index:9999";
		keyboard.style.background = getComputedStyle(document.body).color;
		Reflect.get(window, "raise")(232, 336);
	});
	for (const mode of modes)
		for (const kind of gate.startsWith("tight") ? [0, 1, 2, 3, 4, 5] : [4])
			for (const lang of [1, 0]) {
				if (gate.startsWith("tight")) {
					await page.evaluate(() => {
						document.querySelector<HTMLElement>("#keyboard")!.style.top =
							"915px";
						document.querySelector<HTMLElement>("#root")!.style.cssText =
							"margin-top:24px;height:891px";
						Reflect.get(window, "raise")(915, 0);
					});
					await start("normal");
					await button(mode).click();
				}
				const field = page.getByLabel(
					mode === "Coach" ? "Ask Coach" : "Empty your head",
					{ exact: true },
				);
				await field.fill(examples[kind][lang]);
				if (kind < 2) {
					await button(mode === "Coach" ? "Send" : "Review").click();
					await page.waitForFunction(
						() => !Reflect.get(window, "snapshot").busy,
					);
				}
				await field.focus();
				const help = page.getByTestId("help-scroll");
				await help.waitFor();
				if (gate === "heading") {
					const heading = help.getByText("Help is available", { exact: true });
					expect((await heading.boundingBox())!.y).toBeLessThan(
						(await help
							.getByText(
								/In Israel, call 101 for an emergency or 1201 for emotional support\./,
							)
							.last()
							.boundingBox())!.y,
					);
					return;
				}
				if (gate === "growing") {
					await page.evaluate(() => {
						Reflect.get(window, "raise")(268, 300);
					});
					await page.waitForFunction(
						() =>
							document.querySelector("[data-testid=phone-room]")
								?.clientHeight === 244,
					);
					await page.evaluate(() => Reflect.get(window, "inset")?.(232));
					await page.waitForFunction(
						() =>
							document.querySelector("[data-testid=phone-room]")
								?.clientHeight === 208,
					);
					await page.evaluate(() => {
						const root = document.querySelector<HTMLElement>("#root")!;
						root.style.height = "360px";
						root.style.width = "568px";
						Reflect.get(window, "inset")(299);
					});
					await page.waitForFunction(
						() =>
							document.querySelector("[data-testid=phone-room]")
								?.clientHeight === 275,
					);
					return;
				}
				const result = await page.evaluate(async () => {
					const root = document.querySelector<HTMLElement>("#root")!;
					const keyboard = document.querySelector<HTMLElement>("#keyboard")!;
					const sc = document.querySelector<HTMLElement>(
						"[data-testid=help-scroll]",
					)!;
					const field = root.querySelector("textarea")!;
					const send = Array.from(
						root.querySelectorAll("button,[role=button]"),
					).find(
						(el) => el.textContent === "Send" || el.textContent === "Review",
					)!;
					const next = () => new Promise(requestAnimationFrame);
					for (const [w, h] of [
						[412, 915],
						[390, 844],
						[360, 640],
						[320, 568],
					])
						for (const k of [220, 260, 300, 336])
							for (const overlay of [false, true])
								for (const scale of [1, 1.3]) {
									const bottom = h - k;
									root.style.width = w + "px";
									root.style.height = (overlay ? h : bottom) - 24 + "px";
									keyboard.style.top = bottom + "px";
									keyboard.style.height = "auto";
									Reflect.get(window, "raise")(bottom, k, scale);
									Reflect.get(window, "scaleText")(scale);
									const check = () => {
										const area = sc.getBoundingClientRect();
										const group = sc.querySelector(".urgent,[role=alert]");
										const targets = Array.from(
											(group?.textContent?.includes("1201")
												? group
												: sc
											).querySelectorAll("a,[role=link]"),
										);
										if (!targets.length) return "missing number";
										for (const el of targets.slice(
											0,
											group?.textContent?.includes("1201") ? 2 : 1,
										)) {
											const r = el.getBoundingClientRect();
											if (r.top < area.top + 8 || r.bottom > area.bottom - 8)
												return (
													"clipped " +
													el.textContent +
													" " +
													[r.top, r.bottom, area.top, area.bottom]
												);
										}
										for (const node of [field, send]) {
											const r = node.getBoundingClientRect();
											if (
												!r.height ||
												r.top < area.bottom - 0.5 ||
												r.bottom > bottom - 8 ||
												r.right > w
											)
												return "control " + JSON.stringify(r);
										}
										return "";
									};
									await next();
									const deadline = performance.now() + 2500;
									while (check()) {
										if (performance.now() > deadline)
											return [w, h, k, overlay, scale, check()].join(" ");
										await next();
									}
								}
				});
				expect(result, [variant, mode, kind, lang].join(" ")).toBeUndefined();
				if (kind >= 4) {
					const before = await help.evaluate((n) => n.scrollTop);
					await field.press("End");
					await field.press("Space");
					await expect(field).toBeFocused();
					expect(await help.evaluate((n) => n.scrollTop)).toBe(before);
				}
				if (process.env.PHONE_PICTURES)
					await page.screenshot({
						clip: { x: 0, y: 0, width: 320, height: 568 },
						path:
							process.env.PHONE_PICTURES +
							"/" +
							variant +
							mode +
							gate +
							"-" +
							kind +
							"-" +
							lang +
							".png",
					});
			}
}
