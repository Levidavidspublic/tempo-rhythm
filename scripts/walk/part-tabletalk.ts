// In-memory document only. No site or provider connection.
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import {
	command,
	start,
	run,
	view,
	type Snapshot,
	type Port,
} from "../../apps/web/lib/parts/tabletalk/talk";

const file = resolve("apps/web/components/parts/tabletalk/TableTalk.tsx");
const built = await Bun.build({
	entrypoints: [file],
	target: "browser",
	tsconfig: resolve("apps/web/tsconfig.json"),
	define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
	plugins: [
		{
			name: "mount",
			setup(builder) {
				builder.onLoad({ filter: /tabletalk\/TableTalk\.tsx$/ }, async () => ({
					loader: "tsx",
					contents:
						(await Bun.file(file).text()) +
						`
import {createRoot} from "react-dom/client";
createRoot(document.querySelector("main")).render(<TableTalk/>);`,
				}));
			},
		},
	],
});
if (!built.success) throw Error(built.logs.join("\n"));
const js = await built.outputs.find((x) => x.path.endsWith(".js"))?.text();
const css = await built.outputs.find((x) => x.path.endsWith(".css"))?.text();
if (!js || !css) throw Error("Missing bundle");
const room = crypto.randomUUID();
const members = ["reed", "elm", "ash"].map((handle) => ({
	id: crypto.randomUUID(),
	name: handle,
	handle,
	version: 1,
	external: false,
}));
const dir = { rooms: [{ id: room, title: "Garden", members }], recent: [] };
const browser = await chromium.launch({
	executablePath: process.env.CHROMIUM_PATH,
});
try {
	const context = await browser.newContext();
	const id = crypto.randomUUID();
	const open = command.parse({
		op: "open",
		id,
		room,
		topic: "Trees",
		members: members.map((m) => m.id),
	});
	if (open.op !== "open") throw Error();
	let shared: Snapshot = {
		revision: 1,
		talk: start(open, dir),
		views: {},
		cards: [],
	};
	const port: Port = {
		model: "practice",
		read: async () => structuredClone(shared),
		async save(talk, r) {
			if (shared.revision !== r) return null;
			shared = { ...shared, talk, revision: r + 1 };
			return structuredClone(shared);
		},
		speak: async () => ({
			cost: 1,
			text: JSON.stringify({ kind: "agree", text: "More trees." }),
		}),
	};
	await run(port, "garden", { op: "next", id, revision: 1 });
	const a = await context.newPage(),
		b = await context.newPage();
	const requests: string[] = [];
	const secondTab: number[] = [];
	for (const page of [a, b]) {
		await page.setViewportSize({ width: page === a ? 390 : 1280, height: 844 });
		await page.route("**/*", (r) => r.abort());
		if (page === a)
			await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
		if (page === a) await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
		await page.exposeFunction("practice", async (body: unknown) => {
			const c = command.parse(body);
			requests.push(c.op);
			if (c.op === "list") return { ...dir, recent: [{ id, topic: "Trees" }] };
			if (c.op === "open" || (c.op === "next" && shared.membersChanged))
				throw Error();
			const result = view(await run(port, "garden", c));
			if (page === b && (c.op === "pause" || c.op === "resume"))
				secondTab.push(c.revision);
			return result;
		});
		await page.setContent(`<!doctype html><style>${css}</style><main></main><script>
  window.fetch=async (_,init)=>Response.json(await practice(JSON.parse(init.body)));
  crypto.randomUUID=()=>"${crypto.randomUUID()}";</script>`);
		await page.addScriptTag({ type: "module", content: js });
		await page.getByRole("button", { name: "Trees" }).press("Enter");
		await expect(page.locator("output")).toHaveText("Talking");
	}
	const tap = async (page: typeof a, name: string, expected: string) => {
		await page.getByRole("button", { name, exact: true }).press("Enter");
		await expect(page.locator("output")).toHaveText(expected, {
			timeout: 2000,
		});
	};
	expect(shared.revision).toBe(3);
	await tap(a, "Pause", "Paused");
	await tap(a, "Go on", "Talking");
	expect(shared.revision).toBe(5);
	await tap(b, "Pause", "Paused");
	expect(shared.revision).toBe(6);
	await a.clock.fastForward(1250);
	await expect(a.locator("output")).toHaveText("Paused");
	await tap(a, "Go on", "Talking");
	await tap(a, "Pause", "Paused");
	await tap(b, "Go on", "Paused");
	await expect.poll(() => secondTab).toEqual([3, 6]);
	expect(shared.revision).toBe(8);
	expect(shared.talk.state).toBe("paused");
	await tap(a, "Go on", "Talking");
	await b.close();
	shared.membersChanged = true;
	await a.clock.fastForward(700);
	const reason = "A voice changed or left. The talk has stopped.";
	await expect(a.locator("output")).toHaveText(reason, { timeout: 2000 });
	const before = requests.length;
	await a.clock.runFor(4000);
	await a.getByLabel("Join in").fill("Plant an oak.");
	await tap(a, "Add my words", reason);
	await expect(a.getByRole("log")).toContainText("Plant an oak.");
	await a.clock.runFor(4000);
	await tap(a, "End", "You ended the talk.");
	expect(requests.slice(before)).toEqual(["write", "end"]);
	await context.close();
	console.log("Two tabs, stale Pause and Go on, changed voice passed");
	for (const width of [390, 1280])
		for (const colorScheme of ["light", "dark"] as const) {
			const page = await browser.newPage({
				viewport: { width, height: 844 },
				reducedMotion: "reduce",
				colorScheme,
			});
			page.on("pageerror", (e) => console.error(e.message));
			await page.route("**/*", (r) => r.abort());
			let state: Snapshot;
			let delay = "";
			let lost = false;
			let slow: PromiseWithResolvers<void> | undefined;
			let saved: PromiseWithResolvers<void> | undefined;
			const writes: string[] = [];
			const port: Port = {
				model: "practice",
				read: async () => structuredClone(state),
				async save(talk, r) {
					if (r !== state.revision) return null;
					state = { ...state, revision: r + 1, talk: structuredClone(talk) };
					return structuredClone(state);
				},
				async speak() {
					return {
						text: JSON.stringify({
							kind: "agree",
							text: "A tree. https://example.invalid/ <b>Shade</b>",
						}),
						cost: 1,
					};
				},
			};
			await page.exposeFunction("practice", async (body: unknown) => {
				const c = command.parse(body);
				if (c.op === "list") return dir;
				if (c.op === "open") {
					state = { revision: 1, talk: start(c, dir), views: {}, cards: [] };
					return view(state);
				}
				const result = view(await run(port, "garden", c));
				if (c.op === "write") {
					writes.push(c.messageId ?? "");
					if (lost) {
						lost = false;
						throw Error("Lost response");
					}
				}
				if (c.op === delay) {
					saved?.resolve();
					await slow?.promise;
				}
				return result;
			});
			await page.setContent(`<!doctype html><style>:root{color-scheme:${colorScheme};--background:Canvas;--foreground:CanvasText;--border:GrayText} *{box-sizing:border-box} body{font:16px system-ui}${css}</style><main></main>
    <script>window.fetch=async (_,init)=>Response.json(await practice(JSON.parse(init.body)));const ids=${JSON.stringify(Array.from({ length: 24 }, () => crypto.randomUUID()))};crypto.randomUUID=()=>ids.shift();</script>`);
			await page.addScriptTag({ type: "module", content: js });

			await page.getByRole("combobox").selectOption(room);
			await page.getByLabel("Topic").fill("A quieter garden");
			for (const box of await page.getByRole("checkbox").all())
				await box.press("Space");
			await page.getByLabel("Turns").fill("3");
			const button = (name: string) =>
				page.getByRole("button", { name, exact: true });
			await button("Start talking").press("Enter");
			await button("Pause").press("Enter");
			await expect(page.getByLabel("Who answers next?")).toHaveValue("");
			await page.getByLabel("Who answers next?").selectOption(members[2].id);
			await page.getByLabel("Join in").fill("What about shade?");
			lost = true;
			await button("Add my words").press("Enter");
			await expect(page.getByRole("log")).toContainText("What about shade?");
			await expect(page.getByLabel("Join in")).toHaveValue("What about shade?");
			await button("Add my words").press("Enter");
			await expect(page.getByRole("log")).toContainText("What about shade?");
			await expect(page.getByLabel("Join in")).toHaveValue("");
			expect(writes[0]).toBeTruthy();
			expect(writes[1]).toBe(writes[0]);
			await expect(page.locator(".talkWord")).toHaveCount(1);
			await button("Go on").press("Enter");
			await expect(page.getByRole("log")).toContainText("<b>Shade</b>", {
				timeout: 12000,
			});
			await expect(page.getByRole("link")).toHaveCount(0);
			await expect(page.getByText("All turns complete.")).toBeVisible({
				timeout: 15000,
			});
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
			).toBeLessThanOrEqual(width);
			if (process.env.TEMPO_WALK_PICTURES)
				await page.screenshot({
					path: resolve(
						process.env.TEMPO_WALK_PICTURES,
						`talk-${width}-${colorScheme}.png`,
					),
					fullPage: true,
				});
			await expect(page.locator(".talkWord strong").nth(1)).toHaveText("@ash");
			for (const prior of ["write", "pause", "resume", "write-pause"]) {
				await button("Back to talks").press("Enter");
				await page.getByLabel("Topic").fill("Quiet garden");
				await button("Start talking").press("Enter");
				if (prior === "resume") {
					await button("Pause").press("Enter");
					await expect(button("Go on")).toBeVisible();
				}
				delay = prior.startsWith("write") ? "write" : prior;
				slow = Promise.withResolvers<void>();
				saved = Promise.withResolvers<void>();
				if (delay === "write")
					await page.getByLabel("Join in").fill("More shade.");
				await button(
					delay === "write"
						? "Add my words"
						: prior === "pause"
							? "Pause"
							: "Go on",
				).press("Enter");
				await Promise.race([
					saved.promise,
					page.waitForTimeout(5000).then(() => {
						throw Error("No control response");
					}),
				]);
				await page.waitForTimeout(120);
				const pause = prior === "write-pause";
				await button(pause ? "Pause" : "End").press("Enter");
				await expect(page.locator("output")).toHaveText(
					pause ? "Paused" : "You ended the talk.",
				);
				delay = "";
				slow.resolve();
				await page.waitForTimeout(150);
				await expect(page.locator("output")).toHaveText(
					pause ? "Paused" : "You ended the talk.",
				);
				if (pause) {
					await expect(page.getByRole("log")).toContainText("More shade.");
					await button("End").press("Enter");
					await expect(page.locator("output")).toHaveText(
						"You ended the talk.",
					);
				}
			}
			console.log(width, colorScheme, "passed");
			await page.close();
		}
} finally {
	await browser.close();
}
