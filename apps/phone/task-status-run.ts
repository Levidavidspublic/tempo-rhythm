import { expect, type Page } from "@playwright/test";

const reason = "This task can’t open until your day loads.";
type Host = Window & {
	cachedTasks: { id: string; title: string; done: boolean }[];

	start: (kind: string) => Promise<void>;
	completeTick: null | (() => void);
	writes: string[];
	unsent: string;
	announcements: string[];
};

export async function taskStatus(page: Page, variant: string, gate: string) {
	const pending = gate.endsWith("reason");
	const area = page.getByTestId("task-status");
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const box = (n: number) =>
		page.getByRole("checkbox", { name: "Plant " + n, exact: true });
	const busy = page.getByText("One moment…", { exact: true });
	await page.context().setOffline(true);
	if (variant !== "browser")
		await page.addStyleTag({ content: "#root *{overflow-anchor:none}" });
	async function start(count: number, words = "", tasks = false) {
		await page.evaluate(
			async ({ count, words }) => {
				const w = window as unknown as Host;
				w.announcements = [];
				w.completeTick = null;
				w.unsent = words;
				w.cachedTasks = Array.from({ length: count }, (_, i) => ({
					id: crypto.randomUUID(),
					title: "Plant " + (i + 1),
					done: false,
				}));
				const previous = document.querySelector("[data-testid=task-status]");
				await w.start(words ? "partial" : "rows");
				while (previous?.isConnected) await new Promise(requestAnimationFrame);
			},
			{ count, words },
		);
		await area.waitFor({ state: "attached" });
		await busy.waitFor({ state: "hidden" });
		if (words) await button("Reload").waitFor();
		if (tasks) {
			await button("More").tap();
			await button("Tasks").tap();
			await button("Add task").waitFor();
		}
		await expect(page.getByRole("checkbox")).toHaveCount(count);
	}
	async function buttons(context: string) {
		const values = await area.evaluate((node) => {
			const bounds = node.getBoundingClientRect();
			return {
				height: bounds.height,
				controls: Array.from(
					node.querySelectorAll("[role=button]"),
					(child) => {
						const b = child.getBoundingClientRect();
						return [
							child.getAttribute("aria-label"),
							b.height,
							b.top - (bounds.bottom - 50),
						];
					},
				),
			};
		});
		expect(values.height, context).toBeGreaterThanOrEqual(50);
		for (const [name, height, fromRow] of values.controls) {
			expect(height, context + " " + name).toBeGreaterThanOrEqual(48);
			expect(fromRow, context + " " + name).toBeGreaterThanOrEqual(0);
		}
	}
	async function reasonAtTop(context: string, words: string) {
		await start(30, words);
		await expect(page.getByText("Still on this phone")).toBeVisible();
		const text = page.getByText(reason, { exact: true });
		for (const n of [1, 2]) {
			await area.evaluate((node) => {
				node.scrollTop = node.scrollHeight;
			});
			await expect(button("Retry save")).toBeInViewport({ ratio: 1 });
			const [moved, range] = await area.evaluate((node) => [
				node.scrollTop,
				node.scrollHeight - node.clientHeight,
			]);
			expect(moved, context).toBe(range);
			// A single button row lets some short drafts fit without scrolling.
			// Force real overflow as well, including a 126-character multiline draft.
			if (
				words.includes("\n") ||
				(words.length === 315 && context.includes("320"))
			)
				expect(moved, context).toBeGreaterThan(0);
			await button("Open Plant 1").tap();
			await expect(text).toBeVisible();
			await expect
				.poll(() => area.evaluate((node) => node.scrollTop), {
					message: context,
				})
				.toBe(0);
			await expect(text, context).toBeInViewport({ ratio: 1 });
			if (variant === "ios")
				await expect
					.poll(() =>
						page.evaluate(
							(line) =>
								(window as unknown as Host).announcements.filter(
									(t) => t === line,
								).length,
							reason,
						),
					)
					.toBe(n);
			else await expect(text).toHaveAttribute("aria-live", "polite");
		}
		await buttons(context);
		if (words.includes("\n")) {
			// Scroll away separately before the busy state and the delayed error.
			const bottom = () =>
				area.evaluate((node) => {
					node.scrollTop = node.scrollHeight;
				});
			await bottom();
			await page.evaluate(() => Reflect.set(window, "failNext", true));
			await box(1).tap();
			await expect(busy, context).toBeInViewport({ ratio: 1 });
			expect(await area.evaluate((node) => node.scrollTop), context).toBe(0);
			await bottom();
			await page.evaluate(() => (window as unknown as Host).completeTick!());
			await expect(
				page.getByText("We couldn’t confirm the change. Reload to check."),
				context,
			).toBeInViewport({ ratio: 1 });
			expect(await area.evaluate((node) => node.scrollTop), context).toBe(0);
			await buttons(context + " pending and failed");
		}
	}
	async function lowest(count: number, tasks: boolean, context: string) {
		await start(count, "", tasks);
		if (!count) {
			await buttons(context);
			return;
		}
		const second = count === 30 ? 21 : count;
		const first = Math.max(1, second - 1);
		const point = await box(second).evaluate(async (node) => {
			let list = node.parentElement!;
			while (!["scroll", "auto"].includes(getComputedStyle(list).overflowY))
				list = list.parentElement!;
			const row = node.closest("label") ?? node;
			list.scrollTop += Math.ceil(
				row.getBoundingClientRect().bottom -
					list.getBoundingClientRect().bottom,
			);
			await new Promise(requestAnimationFrame);
			const b = node.getBoundingClientRect();
			return {
				x: b.x + b.width / 2,
				y: b.y + b.height / 2,
				gap:
					list.getBoundingClientRect().bottom -
					row.getBoundingClientRect().bottom,
			};
		});
		if (count === 30) {
			expect(point.gap, context).toBeGreaterThanOrEqual(0);
			expect(point.gap, context).toBeLessThan(1);
		}
		await expect(box(first), context).toBeInViewport({ ratio: 1 });
		const before = await area.evaluate((node) => node.clientHeight);
		const b = await box(first).boundingBox();
		if (!b) throw Error(context);
		await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
		await busy.waitFor();
		await page.evaluate(() => (window as unknown as Host).completeTick!());
		await button("Undo last change").waitFor();
		await expect(box(first)).toBeChecked();
		if (count > 1) {
			await page.touchscreen.tap(point.x, point.y);
			await busy.waitFor({ state: "hidden" });
			await expect(
				box(first),
				context + " first task after second tap",
			).toBeChecked();
			await expect(box(second), context + " second task").toBeChecked();
			expect(
				await page.evaluate(() => (window as unknown as Host).writes.length),
				context,
			).toBe(2);
		}
		expect(before, context).toBeGreaterThanOrEqual(50);
		await buttons(context);
		if (count === 30) {
			await page.evaluate(() => Reflect.set(window, "failNext", true));
			await box(first).tap();
			await button("Reload").waitFor();
			await expect(button("Undo last change")).toBeVisible();
			await buttons(context + " after error");
		}
	}
	for (const [width, height] of pending
		? [
				[320, 568],
				[360, 640],
				[390, 844],
				[412, 915],
			]
		: [
				[360, 640],
				[320, 568],
				[390, 844],
				[412, 915],
			]) {
		await page.setViewportSize({ width, height });
		for (const scale of [1, 1.15, 1.3]) {
			const css = await page.addStyleTag({
				content: `#root [style*="font-size: 19px"]{font-size:${19 * scale}px!important;line-height:${29 * scale}px!important} #root [style*="font-size: 40px"]{font-size:${40 * scale}px!important;line-height:${50 * scale}px!important}`,
			});
			const context = [variant, width, scale].join(" ");
			if (pending)
				for (const words of [
					"Buy milk. ".repeat(13).slice(0, 126),
					"Bread\n".repeat(21),
					"Buy milk. ".repeat(32).slice(0, 315),
					"Buy milk",
				])
					await reasonAtTop(context + " " + words.length, words);
			else
				for (const tasks of [true, false])
					for (const count of [30, 10, 3, 1, 0])
						await lowest(
							count,
							tasks,
							[context, tasks ? "Tasks" : "Today", count].join(" "),
						);
			await css.evaluate((node) => node.parentNode?.removeChild(node));
		}
	}
}
