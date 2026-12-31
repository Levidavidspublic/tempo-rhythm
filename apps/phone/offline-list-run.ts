import { expect, type Page } from "@playwright/test";

const reason = "This task can’t open until your day loads.";
export async function offlineList(page: Page, variant: string) {
	await page.context().setOffline(true);
	// Native scroll views do not provide Chromium's automatic scroll anchoring.
	if (variant === "native")
		await page.addStyleTag({ content: "#root * { overflow-anchor:none }" });
	let checks = 0;
	for (const [width, height] of [
		[360, 640],
		[320, 568],
		[412, 915],
	]) {
		await page.setViewportSize({ width, height });
		for (const colorScheme of ["light", "dark"] as const) {
			await page.emulateMedia({ colorScheme });
			for (const scale of [1, 1.3]) {
				const css = await page.addStyleTag({
					content:
						scale === 1
							? " "
							: `
 #root [aria-live=polite],#root [style*="font-size: 19px"] {font-size:24.7px!important;line-height:37.7px!important}
 #root [style*="font-size: 40px"] {font-size:52px!important;line-height:65px!important}
 `,
				});
				for (const he of [false, true])
					for (const count of [5, 1, 12, 30]) {
						const tasks = Array.from({ length: count }, (_, i) => ({
							id: crypto.randomUUID(),
							title: (he ? "להשקות את הצמח " : "Water plant ") + (i + 1),
							done: false,
						}));
						await page.evaluate(
							async ({ tasks, he }) => {
								document.documentElement.dir = he ? "rtl" : "ltr";
								document.documentElement.lang = he ? "he" : "en";
								Reflect.set(window, "cachedTasks", tasks);
								await Reflect.get(window, "start")("cached");
							},
							{ tasks, he },
						);
						const buttons = page.getByRole("button", {
							name: /^Open (Water plant|להשקות את הצמח)/,
						});
						await expect(buttons).toHaveCount(count);
						const message = page.getByText(reason, { exact: true });
						const mid = Math.floor(count / 2);
						for (const [index, edge] of [
							[count - 1, "start"],
							[0, "start"],
							[mid, "start"],
							[mid, "end"],
						] as const) {
							const context = [
								variant,
								width,
								height,
								colorScheme,
								scale,
								he,
								count,
								index,
								edge,
							].join(" ");
							const button = buttons.nth(index);
							await expect(button).toBeEnabled();
							const middle = index !== 0 && index !== count - 1;
							const focused = middle ? buttons.nth(index - 1) : button;
							await focused.evaluate((node) =>
								node.focus({ preventScroll: true }),
							);
							await button.evaluate(
								(node, block) => node.scrollIntoView({ block }),
								edge,
							);
							await button.tap();
							await expect(message, context).toBeVisible();
							await expect
								.poll(
									() =>
										message.evaluate((node, scale) => {
											if (
												Math.abs(
													parseFloat(getComputedStyle(node).fontSize) -
														19 * scale,
												) > 0.01
											)
												return "wrong text size";
											const r = node.getBoundingClientRect();
											if (
												r.top < 0 ||
												r.left < 0 ||
												r.right > innerWidth ||
												r.bottom > innerHeight
											)
												return "off screen " + JSON.stringify(r);
											for (const y of [r.top + 1, r.bottom - 2])
												for (const x of [r.left + 2, r.right - 2]) {
													const hit = document.elementFromPoint(x, y);
													if (!hit || !node.contains(hit))
														return "covered " + JSON.stringify(r);
												}
											if (
												!node.closest(
													"[role=status],[role=alert],[aria-live=polite],[aria-live=assertive]",
												)
											)
												return "not announced";
											return "";
										}, scale),
									{ message: context },
								)
								.toBe("");
							await expect(focused, context).toBeFocused();
							await expect(
								page.getByRole("checkbox", { checked: true }),
								context,
							).toHaveCount(0);
							await expect(buttons, context).toHaveCount(count);
							checks++;
						}
					}
				await css.evaluate((node) => node.parentNode?.removeChild(node));
			}
		}
	}
	console.log(variant, checks, "offline task taps");
}
