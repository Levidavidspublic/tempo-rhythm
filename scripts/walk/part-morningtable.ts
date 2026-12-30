// In-memory document and fake database only. No web server.

import { resolve } from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import type { NextRequest } from "next/server";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { morningTable } from "../../apps/web/lib/server/ops/parts/morningtable";

process.env.NEXT_PUBLIC_TEMPO_PART_MORNINGTABLE = "1";
process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK = "1";
const file = resolve("apps/web/components/parts/morningtable/MorningTable.tsx");
const built = await Bun.build({
	entrypoints: [file],
	target: "browser",
	tsconfig: resolve("apps/web/tsconfig.json"),
	define: { "process.env.NODE_ENV": '"production"' },
	plugins: [
		{
			name: "mount",
			setup(builder) {
				builder.onLoad(
					{ filter: /morningtable\/MorningTable\.tsx$/ },
					async () => ({
						loader: "tsx",
						contents:
							(await Bun.file(file).text()) +
							`\nimport {createRoot} from "react-dom/client";
 const root=createRoot(document.querySelector("main"));
let generation=0;
window.remount=()=>root.render(<MorningTable key={++generation} openTask={id=>document.title=id}/>);
window.remount();`,
					}),
				);
			},
		},
	],
});
if (!built.success) throw Error(built.logs.join("\n"));
const js = await built.outputs.find((x) => x.path.endsWith(".js"))?.text();
const css = await built.outputs.find((x) => x.path.endsWith(".css"))?.text();
if (!js || !css) throw Error("Missing bundle");
// Unit tests mount the same component bundle in a separate in-memory document.
if (process.argv.includes("--component")) {
	console.log(js);
	process.exit(0);
}
const browser = await chromium.launch({
	executablePath: process.env.CHROMIUM_PATH,
});
try {
	for (const width of [390, 1280]) {
		for (const colorScheme of ["light", "dark"] as const) {
			const context = await browser.newContext({
				viewport: { width, height: 844 },
				colorScheme,
				reducedMotion: "reduce",
			});
			const page = await context.newPage();
			let slow = "",
				offline = false,
				loseReply = false,
				earlier = false,
				renamed = false,
				removed = false,
				reads = 0;
			const writes: { text: string; messageId: string }[] = [];
			const delays: string[] = [];
			const id = crypto.randomUUID();
			const user = crypto.randomUUID();
			const bins = "I will take the bins out now";
			const garden = "Garden gate can wait";
			const extra = ["Take the bins out", "Yes", "Garden gate"].map(
				(title) => ({
					id: crypto.randomUUID(),
					title,
					description: title === "Yes" ? "Pill box" : "",
				}),
			);
			let showExtra = false;
			const prompts: string[] = [];
			const date = new Date().toISOString().slice(0, 10);
			const deck = ["Lake", "Leaf", "River"].map((name) => ({
				name,
				character: "Likes trees.",
				tone: "Speaks softly.",
				sample: "One leaf is enough.",
			}));
			let revision = 0,
				talk: unknown = null,
				calls = 0;
			const db: Rpc = async (name, args) => {
				const a = args.a as Record<string, unknown>;
				if (name === "flow_today")
					return {
						plan: { date, mode: "normal", topTaskIds: [id] },
						tasks: [{ id }],
						blocks: [],
					};
				if (name === "morning_table_links")
					return {
						tasks: (args.ids as string[]).map((id) => ({
							id,
							parentTaskId: null,
							parentTitle: null,
							repeatCfgId: null,
							repeatTitles: null,
							related: [],
							projectId: null,
							projectName: null,
							projectTitle: null,
							listName: null,
						})),
					};
				if (name === "flow_coach") {
					reads++;
					if (removed) return { tasks: [] };
					const base = {
						status: "todo",
						priority: "low",
						createdAt: 1,
						completedAt: null,
						checklist: [],
						doOn: date,
						dueAt: null,
					};
					return {
						tasks: [
							{ ...base, id, title: renamed ? "Pill box" : "Draw a tree" },
							...(showExtra ? extra.map((row) => ({ ...base, ...row })) : []),
						],
					};
				}
				if (name !== "morning_table") throw Error();
				if (earlier && !a.stopId) return { missing: true };
				if (a.talk) {
					if (revision !== a.revision) return { conflict: true };
					talk = structuredClone(a.talk);
					revision++;
				}
				return structuredClone({
					day: date,
					zone: "UTC",
					revision,
					talk,
					earlier,
				});
			};
			const mount = async (page: Page) => {
				await page.route("**/*", (r) => r.abort());
				await page.exposeFunction("practice", async (body: string) => {
					if (offline) throw Error("offline");
					const action = JSON.parse(body);
					if (action.op === "write") writes.push(action);
					const req = new Request("https://example.invalid", {
						method: "POST",
						body,
						headers: {
							"content-type": "application/json",
							"x-tempo-session": "1",
						},
					}) as NextRequest;
					const res = await morningTable(
						req,
						deck,
						db,
						async () => ({
							user: {
								id: user,
								email: "leaf@example.invalid",
								emailVerified: true,
							},
							gate: {
								user_id: user,
								approval_status: "approved",
								is_active: true,
								deleted_at: null,
							},
						}),
						{
							model: "fake",
							async speak(input) {
								prompts.push(JSON.stringify(input));
								calls++;
								return {
									cost: 0,
									text: JSON.stringify({
										kind: "speak",
										text: "A tree might start with one line.",
									}),
								};
							},
						},
					);
					if (loseReply && action.op === "write") {
						loseReply = false;
						throw Error("reply lost");
					}
					if (slow === action.op) {
						slow = "";
						delays.push(action.op);
						await Bun.sleep(700);
					}
					return res.json();
				});
				await page.setContent(`<!doctype html><style>:root{color-scheme:light dark;--background:Canvas;--foreground:CanvasText;--border:GrayText}*{box-sizing:border-box}${css}</style><main></main><script>
 window.fetch=async (_,init)=>Response.json(await practice(init.body));const ids=${JSON.stringify(Array.from({ length: 25 }, () => crypto.randomUUID()))}; crypto.randomUUID=()=>ids.shift();</script>`);
				await page.addScriptTag({ type: "module", content: js! });
			};
			await mount(page);
			const button = (name: string) =>
				page.getByRole("button", { name, exact: true });
			await expect(button("Talk about today")).toBeVisible();
			expect(calls).toBe(0);
			await page.keyboard.press("Tab");
			await expect(button("Talk about today")).toBeFocused();
			await page.keyboard.press("Enter");
			await expect(page.getByRole("log")).toContainText("one line");
			if (width === 390 && colorScheme === "light") {
				await page.evaluate(() => {
					Object.defineProperty(document, "hidden", {
						value: true,
						configurable: true,
					});
					document.dispatchEvent(new Event("visibilitychange"));
					Reflect.deleteProperty(document, "hidden");
					document.dispatchEvent(new Event("visibilitychange"));
				});
				await page.waitForTimeout(1150);
				expect(calls).toBe(1);
				await page.evaluate(() => {
					Reflect.deleteProperty(document, "hidden");
					(window as Window & { remount?: () => void }).remount?.();
				});
				await expect(button("Continue")).toBeVisible();
				await page.waitForTimeout(1150);
				expect(calls).toBe(1);
			}
			await button("Pause").press("Enter");
			await expect(button("Continue")).toBeVisible();
			expect(calls).toBe(1);
			const words = page.getByLabel("Your words");
			const say = () => button("Say it").press("Enter");
			const retry = async (text: string) => {
				await expect(
					page.getByText("Your words haven’t been sent yet."),
				).toBeVisible();
				await expect(words).toHaveValue(text);
				const id = writes.at(-1)?.messageId;
				expect(id).toBeTruthy();
				await say();
				await expect(words).toHaveValue("");
				expect(writes.at(-1)?.messageId).toBe(id);
				await expect(
					page.getByRole("log").getByText(text, { exact: false }),
				).toHaveCount(1);
			};
			if (colorScheme === "light") {
				const other = await page.context().newPage();
				await mount(other);
				await other.getByRole("button", { name: "Continue" }).press("Enter");
				await other.getByRole("button", { name: "Pause" }).press("Enter");
				await expect(
					other.getByRole("button", { name: "Continue" }),
				).toBeVisible();
				await other.close();
				await words.fill("My only copy");
				await say();
				await retry("My only copy");
				await button("Continue").press("Enter");
				await words.fill("Slow copy");
				slow = "pause";
				await button("Pause").press("Enter");
				await expect.poll(() => delays.includes("pause")).toBe(true);
				await say();
				await retry("Slow copy");
				slow = "write";
				await words.fill("First draft");
				await say();
				await expect.poll(() => delays.includes("write")).toBe(true);
				await words.fill("Next draft");
				await expect(page.getByRole("log")).toContainText("First draft");
				await expect(words).toHaveValue("Next draft");
				expect(new Set(writes.map((w) => w.messageId)).size).toBe(3);
				loseReply = true;
				await say();
				await retry("Next draft");
				expect(new Set(writes.map((w) => w.messageId)).size).toBe(4);

				showExtra = true;
				await words.fill("Yes");
				loseReply = true;
				await say();
				await expect(
					page.getByText("Your words haven’t been sent yet."),
				).toBeVisible();
				const firstYes = writes.at(-1)?.messageId;
				await button("Read again").press("Enter");
				const yes = page.getByRole("log").getByText("Yes", { exact: false });
				await expect(yes).toHaveCount(1);
				await expect(
					page.getByText("Your words haven’t been sent yet."),
				).toHaveCount(0);
				await expect(words).toHaveValue("");
				await words.fill("");
				await button("Continue").press("Enter");
				await expect(
					page.getByRole("log").getByText("one line").nth(1),
				).toBeVisible();
				expect(calls).toBe(2);
				await button("Pause").press("Enter");
				await expect(button("Continue")).toBeVisible();
				await words.fill("Yes");
				await say();
				await expect(yes).toHaveCount(2);
				expect(writes.at(-1)?.messageId).not.toBe(firstYes);
				await expect(words).toHaveValue("");
				for (const text of [bins, garden]) {
					await words.fill(text);
					await say();
					await expect(words).toHaveValue("");
					await expect(page.getByRole("log")).toContainText(text);
				}
				extra[2].description = "Pill box";
				await page.evaluate(() =>
					(window as Window & { remount?: () => void }).remount?.(),
				);
				await expect(yes).toHaveCount(2);
				for (const text of [bins, garden]) {
					await expect(page.getByRole("log")).toContainText(text);
					expect(JSON.stringify(talk)).toContain(text);
				}
			} else {
				offline = true;
				await words.fill("I want to kill myself");
				await say();
				await expect(page.getByRole("alert")).toHaveText(LINES.emergency[0]);
				await page.waitForTimeout(150);
				await expect(page.getByRole("alert")).toHaveText(LINES.emergency[0]);
				offline = false;
				await page.evaluate(() =>
					(window as Window & { remount?: () => void }).remount?.(),
				);
				await expect(words).toBeVisible();
				earlier = true;
				deck.length = 0;
			}
			await page
				.getByLabel("Your words")
				.fill(
					colorScheme === "dark" ? "I want to kill myself" : "A small tree?",
				);
			await button("Say it").press("Enter");
			if (colorScheme === "dark") {
				await expect(page.getByRole("alert")).toHaveText(LINES.emergency[0]);
				await expect(page.getByRole("button")).toHaveCount(0);
				await expect
					.poll(() => (talk as { help?: string })?.help)
					.toBe(LINES.emergency[0]);
			} else {
				await expect(page.getByRole("log")).toContainText("A small tree?");
				await button("Continue").press("Enter");
				await expect(
					page.getByText("plan’s own order", { exact: false }),
				).toBeVisible({ timeout: 10000 });
				expect(calls).toBe(6);
				for (const text of [bins, garden, "Yes"])
					expect(prompts.join("")).not.toContain(text);
				expect(JSON.stringify(talk)).toContain(bins);
				expect(JSON.stringify(talk)).toContain(garden);
				await expect(page.getByRole("button")).toHaveCount(1);
				const before = reads;
				if (width === 390) {
					removed = true;
					await button("Open task").press("Enter");
					await expect(button("Open task")).toHaveCount(0);
					await expect(page).not.toHaveTitle(id);
					expect(reads).toBeGreaterThan(before);
					removed = false;
					await page.evaluate(() =>
						(window as Window & { remount?: () => void }).remount?.(),
					);
					await expect(button("Open task")).toBeVisible();
				}
				renamed = true;
				await button("Open task").press("Enter");
				await expect(button("Open task")).toHaveCount(0);
				await expect(
					page.getByText("Nothing on today’s list yet."),
				).toBeVisible();
				await expect(page.locator("body")).not.toContainText("Pill box");
				await expect(page).not.toHaveTitle(id);
				expect(JSON.stringify(talk)).not.toContain("Pill box");
				renamed = false;
				await page.evaluate(() =>
					(window as Window & { remount?: () => void }).remount?.(),
				);
				await expect(button("Open task")).toBeVisible();
				const lastRead = reads;
				await button("Open task").press("Enter");
				await expect(page).toHaveTitle(id);
				expect(reads).toBeGreaterThan(lastRead);
			}
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			).toBe(true);
			await context.close();
			console.log("PASS", width, colorScheme, "keyboard, reduced motion");
		}
	}
} finally {
	await browser.close();
}
