import { expect, type Page } from "@playwright/test";

const reason = "This task can’t open until your day loads.";
export async function offlineList(page: Page, variant: string) {
	await page.context().setOffline(true);
	// Native scroll views do not provide Chromium's automatic scroll anchoring.
	if (variant !== "browser")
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

export async function offlineReturn(page: Page, variant: string) {
	await page.context().setOffline(true);
	await page.addStyleTag({ content: "#root * {overflow-anchor:none}" });
	expect(await page.evaluate(() => Reflect.get(window, "dayPlatform"))).toBe(
		variant,
	);
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const titles = page.getByRole("button", { name: /^Open Plant / });
	const message = page.getByText(reason, { exact: true });
	async function start(count: number) {
		await page.evaluate(async (count) => {
			Reflect.set(
				window,
				"cachedTasks",
				Array.from({ length: count }, (_, i) => ({
					id: crypto.randomUUID(),
					title: "Plant " + (i + 1),
					done: false,
				})),
			);
			await Reflect.get(window, "start")("cached");
		}, count);
		await expect(titles).toHaveCount(count);
		await expect(titles.first()).toBeEnabled();
		await titles.first().evaluate((node) => {
			let list = node.parentElement;
			while (
				list &&
				getComputedStyle(list).overflowY !== "auto" &&
				getComputedStyle(list).overflowY !== "scroll"
			)
				list = list.parentElement;
			if (!list) throw Error("missing Today list");
			Reflect.set(window, "list", list);
		});
	}
	async function down() {
		return page.evaluate(async () => {
			const list: HTMLElement = Reflect.get(window, "list");
			if (list.scrollHeight > list.clientHeight && list.scrollTop === 0) {
				const moved = new Promise<void>((resolve) =>
					list.addEventListener("scroll", () => resolve(), { once: true }),
				);
				list.scrollTop = 120;
				await moved;
			}
			return list.scrollTop;
		});
	}
	async function visible(context: string) {
		await expect(message, context).toBeVisible();
		await expect
			.poll(
				() =>
					message.evaluate((node) => {
						const view = Reflect.get(window, "list").getBoundingClientRect(),
							box = node.getBoundingClientRect();
						return Math.max(0, view.top - box.top, box.bottom - view.bottom);
					}),
				{ message: context + " hidden points" },
			)
			.toBe(0);
	}
	async function lowest(context: string) {
		await expect(titles.first()).toBeEnabled();
		const point = await titles.evaluateAll((nodes) => {
			const view = Reflect.get(window, "list").getBoundingClientRect();
			const boxes = nodes.map((n) => n.getBoundingClientRect());
			for (let i = boxes.length - 1; i >= 0; i--) {
				const b = boxes[i],
					top = Math.max(view.top, b.top),
					bottom = Math.min(view.bottom, b.bottom);
				if (bottom - top > 4)
					return { x: b.x + b.width / 2, y: (top + bottom) / 2, index: i };
			}
		});
		if (!point) throw Error(context + " no task visible");
		await page.touchscreen.tap(point.x, point.y);
		await visible(context);
		const title = await titles.nth(point.index).getAttribute("aria-label");
		expect(
			await message.evaluate(
				(node) => node.previousElementSibling?.textContent,
			),
		).toContain(title?.slice(5));
		await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
		if (variant === "ios")
			expect(await page.evaluate(() => Reflect.get(window, "announced"))).toBe(
				reason,
			);
	}
	for (const [width, height] of [
		[360, 640],
		[412, 915],
		[320, 568],
	]) {
		await page.setViewportSize({ width, height });
		for (const count of [5, 1, 12, 30]) {
			await start(count);
			const offset = await down();
			if (width === 360 && count === 5)
				expect(offset).toBeGreaterThanOrEqual(80);
			await button("Capture").tap();
			await page.getByLabel("Empty your head", { exact: true }).waitFor();
			await button("Today").tap();
			await expect(titles).toHaveCount(count);
			await lowest([variant, width, count, offset].join(" "));
		}
	}

	await page.setViewportSize({ width: 360, height: 640 });
	for (const destination of [
		"Coach",
		"More",
		"Notes",
		"Tasks",
		"Calendar",
		"Focus",
		"Calm",
		"Reminders",
		"Settings",
		"Get help",
	]) {
		await start(12);
		await down();
		if (!["Coach", "More", "Get help"].includes(destination))
			await button("More").tap();
		await button(destination).tap();
		await expect(titles).toHaveCount(0);
		await button(destination === "Get help" ? "Close" : "Today").tap();
		await expect(titles).toHaveCount(12);
		await lowest(destination);
	}
	await start(12);
	await down();
	await lowest("before rotation");
	await page.setViewportSize({ width: 640, height: 360 });
	await visible("landscape");
	await page.setViewportSize({ width: 360, height: 640 });
	await visible("portrait");
	await page.evaluate(() => Reflect.get(window, "raise")(390, 250));
	await page.waitForFunction(
		() =>
			document.querySelector("[data-testid=phone-room]")?.clientHeight === 390,
	);
	await visible("keyboard open");
	await page.evaluate(() => Reflect.get(window, "raise")(640, 0));
	await page.waitForFunction(
		() =>
			document.querySelector("[data-testid=phone-room]")?.clientHeight === 640,
	);
	await visible("keyboard closed");
	const css = await page.addStyleTag({
		content:
			'#root [aria-live=polite],#root [style*="font-size: 19px"]{font-size:24.7px!important;line-height:37.7px!important}',
	});
	await visible("larger text");
	await css.evaluate((n) => n.parentNode?.removeChild(n));
	await visible("normal text");

	// Keep Day mounted for changes to the cached list, including a removed row.
	await page.getByRole("checkbox", { name: "Plant 1", exact: true }).tap();
	await expect(titles).toHaveCount(11);
	await lowest("after completion");
	await page.evaluate(() => {
		Reflect.get(window, "lifecycle")("background");
		Reflect.set(
			window,
			"cachedTasks",
			Reflect.get(window, "cachedTasks").slice(0, 5),
		);
		Reflect.get(window, "lifecycle")("active");
	});
	await expect(titles).toHaveCount(5);
	await lowest("foreground");
	await page.evaluate(async () => {
		const more = Array.from({ length: 25 }, (_, i) => ({
			id: crypto.randomUUID(),
			title: "Plant " + (20 + i),
			done: false,
		}));
		Reflect.set(window, "cachedTasks", [
			...Reflect.get(window, "cachedTasks"),
			...more,
		]);
		await Reflect.get(window, "syncTasks")();
	});
	await expect(titles).toHaveCount(30);
	await down();
	await lowest("sync");
	await page.evaluate(() =>
		Reflect.set(
			window,
			"cachedTasks",
			Reflect.get(window, "cachedTasks").slice(0, 1),
		),
	);
	await button("Reload").tap();
	await expect(titles).toHaveCount(1);
	await lowest("reload");
	await start(5);
	await expect(message).toHaveCount(0);
	await expect(button("Open Plant 1")).toBeVisible();
	await lowest("new account");
}
