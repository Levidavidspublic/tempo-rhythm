import { expect, type Page } from "@playwright/test";

type Task = { id: string; title: string; done: boolean };
type Fixture = Window & {
	outcome: string;
	completeTick: null | (() => void);
	cachedTasks: Task[];
	start(scenario: string): Promise<void>;
	snapshot?: { tasks: Task[] };
	writes: string[];
	position: () => unknown;
};

export async function taskPositions(page: Page, variant: string, gate: string) {
	const end = gate.includes("-end-"),
		cached = gate.endsWith("partial"),
		tasks = gate.endsWith("tasks");
	await page.context().setOffline(true);
	if (variant !== "browser")
		await page.addStyleTag({ content: "#root *{overflow-anchor:none}" });
	let checks = 0;
	for (const [width, height] of [
		[320, 568],
		[412, 915],
		[360, 640],
		[390, 844],
	]) {
		await page.setViewportSize({ width, height });
		for (const scale of [1.3, 1.15, 1]) {
			const style = await page.addStyleTag({
				content: `#root [style*="font-size: 19px"]{font-size:${19 * scale}px!important;line-height:${29 * scale}px!important} #root [style*="font-size: 40px"]{font-size:${40 * scale}px!important;line-height:${50 * scale}px!important}`,
			});
			for (const count of [30, 12, 5])
				for (const outcome of ["confirmed", "uncertain", "failed"]) {
					const context = [
						variant,
						gate,
						width,
						scale,
						count,
						end ? "end" : "middle",
						outcome,
					].join(" ");
					await page.evaluate(
						async ({ cached, count, outcome, context }) => {
							const w = window as unknown as Fixture;
							w.outcome = outcome;
							w.completeTick = null;
							w.cachedTasks = Array.from({ length: count }, (_, i) => ({
								id: crypto.randomUUID(),
								title: "Plant " + (i + 1),
								done: false,
							}));
							await w.start(cached ? "partial" : "rows");
							const frame = () => new Promise(requestAnimationFrame);
							const checkboxes = () =>
								Array.from(
									document.querySelectorAll<HTMLElement>(
										"[role=checkbox],input[type=checkbox]",
									),
								);
							const button = (label: string) =>
								document.querySelector<HTMLElement>(
									'[aria-label="' + label + '"]',
								);
							async function until(test: () => unknown) {
								for (let i = 0; i < 90; i++) {
									await frame();
									if (test()) return;
								}
								throw Error(
									context +
										" missing screen state " +
										document.body.innerText.slice(0, 210),
								);
							}
							await until(
								() =>
									w.snapshot?.tasks[0]?.id === w.cachedTasks[0].id &&
									checkboxes().length === count &&
									!document.body.innerText.includes("One moment"),
							);
							if (cached) await until(() => button("Reload"));
						},
						{ cached, count, outcome, context },
					);
					const tap = async (name: string) =>
						page.getByRole("button", { name, exact: true }).tap();
					if (tasks) {
						await tap("More");
						await tap("Tasks");
						await page.getByRole("checkbox").first().waitFor();
					}
					if (cached) {
						await tap("Open Plant 1");
						await page
							.getByText("This task can’t open until your day loads.")
							.waitFor();
					}
					const pair = await page.evaluate(
						async ({ count, end, context }) => {
							const w = window as unknown as Fixture;
							const frame = () => new Promise(requestAnimationFrame);
							const checkboxes = () =>
								Array.from(
									document.querySelectorAll<HTMLElement>(
										"[role=checkbox],input[type=checkbox]",
									),
								);
							await frame();
							const boxes = checkboxes();
							let list = boxes[0].parentElement!;
							while (
								!["auto", "scroll"].includes(getComputedStyle(list).overflowY)
							)
								list = list.parentElement!;
							const rect = () => list.getBoundingClientRect();
							const target = Math.floor((count * 2) / 3) - 1;
							list.scrollTop = end
								? list.scrollHeight
								: boxes[target].getBoundingClientRect().top -
									rect().top +
									list.scrollTop -
									4;
							await frame();
							const visible = boxes.filter((node) => {
								const b = node.getBoundingClientRect();
								return b.top >= rect().top && b.bottom <= rect().bottom;
							});
							if (visible.length < 2)
								throw Error(
									context +
										" fewer than two checkboxes " +
										JSON.stringify([
											rect().height,
											visible.length,
											list.scrollTop,
										]),
								);
							const first =
								!end &&
								visible.includes(boxes[target]) &&
								visible.includes(boxes[target + 1])
									? boxes[target]
									: visible.at(-2)!;
							const second = boxes[boxes.indexOf(first) + 1];
							const point = (node: HTMLElement) => {
								const b = node.getBoundingClientRect();
								return {
									x: b.x + b.width / 2,
									y: b.y + b.height / 2,
									name: node.getAttribute("aria-label")!,
								};
							};
							const status = document.querySelector<HTMLElement>(
								'[data-testid="task-status"]',
							)!;
							if (list.contains(status))
								throw Error(context + " status inside list");
							let floor = 0;
							const checkStatus = () => {
								const bounds = status.getBoundingClientRect();
								if (
									bounds.height < floor ||
									bounds.bottom > innerHeight ||
									bounds.top < rect().bottom
								)
									throw Error(
										context +
											" status moved " +
											JSON.stringify([
												floor,
												bounds.height,
												bounds.top,
												rect().bottom,
											]),
									);
								floor = bounds.height;
								for (const child of Array.from(
									status.querySelectorAll<HTMLElement>(
										"[aria-live],[role=alert],[role=button]",
									),
								)) {
									const b = child.getBoundingClientRect();
									if (
										b.top < bounds.top ||
										b.bottom > bounds.bottom ||
										b.left < 0 ||
										b.right > innerWidth ||
										(child.matches("[role=button]") && b.height < 48)
									)
										throw Error(
											context +
												" clipped " +
												child.innerText +
												" " +
												JSON.stringify([bounds, b]),
										);
								}
							};
							checkStatus();
							const before = point(second);
							w.position = () => {
								checkStatus();
								const after = point(
									checkboxes().find(
										(n) => n.getAttribute("aria-label") === before.name,
									)!,
								);
								const hit = document
									.elementFromPoint(before.x, before.y)
									?.closest("[role=checkbox],input[type=checkbox]")
									?.getAttribute("aria-label");
								return {
									after,
									hit,
									offset: list.scrollTop,
									covered: status.contains(
										document.elementFromPoint(before.x, before.y),
									),
								};
							};
							return { first: point(first), before, offset: list.scrollTop };
						},
						{ count, end, context },
					);
					await page.touchscreen.tap(pair.first.x, pair.first.y);
					await page.waitForFunction(
						() =>
							Reflect.get(window, "completeTick") &&
							document.body.innerText.includes("One moment"),
					);
					const busy = await page.evaluate(() =>
						Reflect.get(window, "position")(),
					);
					await page.evaluate(() => Reflect.get(window, "completeTick")());
					await page.waitForFunction(
						() => !document.body.innerText.includes("One moment"),
					);
					const result = await page.evaluate(() =>
						Reflect.get(window, "position")(),
					);
					for (const p of [result, busy]) {
						expect(p.after, context).toEqual(pair.before);
						expect(p.offset, context).toEqual(pair.offset);
						if (!p.hit) expect(p.covered, context).toBe(true);
						else expect(p.hit, context).toBe(pair.before.name);
					}
					await page.touchscreen.tap(pair.before.x, pair.before.y);
					await page.evaluate(async () => {
						await new Promise(requestAnimationFrame);
						await new Promise(requestAnimationFrame);
					});
					const state = await page.evaluate(() => {
						const w = window as unknown as Fixture;
						return {
							writes: w.writes.map(
								(id: string) => w.cachedTasks.find((t) => t.id === id)!.title,
							),
							done: w.cachedTasks.filter((t) => t.done).map((t) => t.title),
						};
					});
					expect(state.writes, context).toEqual(
						result.hit
							? [pair.first.name, pair.before.name]
							: [pair.first.name],
					);
					expect(state.done.sort(), context).toEqual(
						[
							...(outcome === "failed" ? [] : [pair.first.name]),
							...(result.hit ? [pair.before.name] : []),
						].sort(),
					);
					if (count === 30 && !end) {
						expect(pair.first.name, context).toBe("Plant 20");
						expect(pair.before.name, context).toBe("Plant 21");
						expect(result.hit, context).toBe("Plant 21");
					}
					checks++;
				}
			await style.evaluate((n) => n.parentNode?.removeChild(n));
		}
	}
	console.log(variant, gate, checks, "fixed-coordinate task pairs");
}
