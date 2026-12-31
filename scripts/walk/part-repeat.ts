/** Run only on a fresh local Postgres socket from the assembly card. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";
import { repeat } from "../../apps/web/lib/server/ops/parts/repeat";
import { reason } from "../../apps/web/lib/insforge/flow/contract";

assert(process.env.PGHOST?.startsWith("/tmp/"));
const owner = "00000000-0000-4000-8000-000000000001";
const report = "../reports/l-repeat-f3-files";

const tasks = "apps/web/components/flow/Tasks.tsx";
const assembled = readFileSync(tasks, "utf8").includes(
	"NEXT_PUBLIC_TEMPO_PART_REPEAT",
)
	? readFileSync(tasks, "utf8")
	: execFileSync("patch", ["--silent", "--output=-", tasks], {
			input: readFileSync("../reports/kit/repeat.patch", "utf8").split(
				"--- a/apps/web/lib/surface",
			)[0],
			encoding: "utf8",
		});
const operations = "apps/web/lib/insforge/flow/operations.ts";
const source = readFileSync(operations, "utf8");
const patchedOps = source.includes("wrapTick")
	? source
	: execFileSync("patch", ["--silent", "--output=-", operations], {
			input: readFileSync("../reports/kit/repeat.patch", "utf8")
				.split(/(?=^--- a\/)/m)
				.find((part) => part.startsWith("--- a/" + operations))!,
			encoding: "utf8",
		});
mkdirSync(report, { recursive: true });
const result = await Bun.build({
	entrypoints: ["apps/web/components/parts/repeat/walk.tsx"],
	tsconfig: "apps/web/tsconfig.json",
	target: "browser",
	minify: true,
	loader: { ".svg": "dataurl", ".png": "dataurl" },
	plugins: [
		{
			name: "assembly",
			setup(b) {
				b.onLoad({ filter: /insforge\/flow\/operations\.ts$/ }, () => ({
					contents: patchedOps,
					loader: "ts",
				}));
				b.onLoad({ filter: /components\/flow\/Tasks\.tsx$/ }, () => ({
					contents: assembled,
					loader: "tsx",
				}));
			},
		},
	],
	define: {
		"process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT": JSON.stringify("1"),
		"process.env.NODE_ENV": JSON.stringify("production"),
	},
});
if (!result.success) throw new AggregateError(result.logs);
const js = await result.outputs.find((o) => o.path.endsWith(".js"))?.text();
const css = await result.outputs.find((o) => o.path.endsWith(".css"))?.text();
assert(js && css);
const tokens = readFileSync("apps/web/app/globals.css", "utf8")
	.split(":root {")[1]
	.split("}")[0];
const browser = await chromium.launch({
	executablePath: process.env.CHROMIUM_PATH,
});
try {
	for (const width of [390, 768, 1280, 1440]) {
		const page = await browser.newPage({
			viewport: { width, height: 900 },
			reducedMotion: "reduce",
		});
		page.on("pageerror", (e) => console.error(e.stack));
		page.setDefaultTimeout(30000);
		await page.route("**/*", async (route) => {
			const req = route.request();
			if (req.url() === "http://localhost/tasks") {
				if (req.method() === "POST") {
					const { id, patch } = req.postDataJSON();
					if ("dueOn" in patch) {
						execFileSync(
							"psql",
							[
								"-Xq",
								"-v",
								"ON_ERROR_STOP=1",
								"-v",
								"id=" + id,
								"-v",
								"data=" + JSON.stringify(patch),
							],
							{
								input: `update public.tasks set due_on=(:'data'::jsonb->>'dueOn')::date,
							due_at=(:'data'::jsonb->>'dueAt')::bigint, description=:'data'::jsonb->>'description',
							updated_at=updated_at+1 where id=:'id' and user_id='${owner}';`,
							},
						);
						return route.fulfill({ json: {} });
					}
					assert.equal(patch.status, "done");
					execFileSync(
						"psql",
						[
							"-Xq",
							"-v",
							"ON_ERROR_STOP=1",
							"-v",
							"id=" + id,
							"-v",
							"stamp=" + patch.completedAt,
						],
						{
							input:
								"update public.tasks set status='done',updated_at=updated_at+1,completed_at=:stamp where id=:'id' and user_id='" +
								owner +
								"';",
						},
					);
				}
				const json = JSON.parse(
					execFileSync(
						"psql",
						[
							"-XAtqc",
							`select coalesce(json_agg(json_build_object('_id',id,'title',title,'status',status,'updatedAt',updated_at,'dueAt',due_at,'dueOn',due_on,'description',description,'completedAt',completed_at,'priority',priority,'createdAt',created_at)), '[]') from public.tasks where user_id='${owner}' and deleted_at is null`,
						],
						{ encoding: "utf8" },
					),
				);
				return route.fulfill({ json });
			}
			if (req.url() === "http://localhost/api/flow/repeat") {
				const { op, ...input } = req.postDataJSON();
				assert.equal(input.account, owner);
				try {
					const json = await repeat({
						u: owner,
						op,
						input,
						db: async (name, args) => {
							assert.equal(name, "flow_repeat");
							assert.equal(args.u, owner);
							return JSON.parse(
								execFileSync(
									"psql",
									[
										"-XAtq",
										"-v",
										"ON_ERROR_STOP=1",
										"-v",
										"op=" + args.op,
										"-v",
										"a=" + JSON.stringify(args.a),
									],
									{
										input:
											"set role project_admin; select public.flow_repeat('" +
											owner +
											"',:'op',:'a');",
										encoding: "utf8",
									},
								),
							);
						},
					});
					return route.fulfill({ json });
				} catch (e) {
					const code = reason(e);
					return route.fulfill({
						status: code === "stale" ? 409 : code === "validation" ? 400 : 503,
						json: { error: code },
					});
				}
			}
			if (req.url() === "http://localhost/")
				return route.fulfill({
					contentType: "text/html",
					body:
						'<!doctype html><html dir="' +
						(width === 768 ? "rtl" : "ltr") +
						'"><meta charset="utf-8"><style>:root{' +
						tokens +
						"}body{margin:0}*{box-sizing:border-box}" +
						css +
						'</style><body><script>window.global=window;window.process={env:{}}</script><script src="/app.js"></script></body></html>',
				});
			const art =
				/\/(mountains|fibre|paper|tempo-seal|tempo-wood)(?:-[a-zA-Z0-9]+)?\.svg$/.exec(
					req.url(),
				);
			if (art)
				return route.fulfill({
					contentType: "image/svg+xml",
					body: readFileSync("apps/web/components/flow/art/" + art[1] + ".svg"),
				});
			if (req.url() === "http://localhost/app.js")
				return route.fulfill({ contentType: "text/javascript", body: js });
			return route.abort();
		});
		const button = (name: string) =>
			page.getByRole("button", { name, exact: true });
		const quick = page.getByLabel("What comes back?");
		const enter = () => button("Tasks that come back").click();
		await page.goto("http://localhost/");
		await enter();
		await expect(page.locator(".repeat-part")).toBeVisible();
		const size = await page
			.locator(".repeat-part")
			.evaluate((el) => el.clientWidth);
		console.log(width, "part width", size);
		const available = await page
			.locator("#flow-content > fieldset")
			.evaluate((el) => el.clientWidth);
		assert(size >= Math.min(available - 4, 1000) && size > 260);
		await expect(quick).toBeVisible({ timeout: 30000 });
		if (width === 1280) {
			await quick.fill("I want to kill myself");
			await expect(page.getByRole("link", { name: "101" })).toBeInViewport({
				ratio: 1,
			});
			await quick.fill("");
		}
		if (width === 390) {
			await quick.fill("I want to kill myself");
			await expect(page.getByRole("link", { name: "101" })).toBeInViewport();
			await quick.press("Enter");
			await expect(page.getByRole("link", { name: "101" })).toBeVisible();
			await quick.fill("Read about my death");
			await button("Close").click();
			await button("Set repeat").click();
			await expect(page.getByRole("link", { name: "101" })).toHaveCount(0);
			await button("Cancel").click();
			await quick.fill("bins every tuesday 8pm");
			await button("Back to tasks").click();
			await enter();
			await expect(quick).toHaveValue("bins every tuesday 8pm");
			await quick.press("Enter");
			await expect(page.getByLabel("Task", { exact: true })).toHaveValue(
				"bins",
			);
			await button("Add a step").click();
			const step = page.getByLabel("Step 1", { exact: true });
			assert(
				await page
					.locator(".repeat-part form label")
					.evaluateAll(
						(labels) =>
							labels.length > 0 &&
							labels.every(
								(el) => parseFloat(getComputedStyle(el).fontSize) >= 18,
							),
					),
			);
			await step.fill("I want to kill myself");
			const phone = page.getByRole("link", { name: "101" });
			await expect(phone).toHaveCount(1);
			await expect(phone).toBeInViewport({ ratio: 1 });
			await expect(step).toBeInViewport();
			await page.screenshot({ path: report + "/step-help.png" });
			await button("Save task").click();
			await expect(phone).toBeFocused();
			await expect(phone).toBeInViewport({ ratio: 1 });
			await step.fill("Take out paper");
			await page.route(
				"**/api/flow/repeat",
				(r) => r.fulfill({ status: 403, body: "{}" }),
				{ times: 1 },
			);
			await button("Save task").click();
			await expect(page.getByRole("alert")).toContainText("approved account");
			await expect(page.getByRole("alert")).toBeInViewport();
			await expect(step).toHaveValue("Take out paper");
			await page.reload();
			await enter();
			await expect(step).toHaveValue("Take out paper");
			await button("Cancel").click();
			await button("Set repeat").click();
			await expect(step).toHaveValue("Take out paper");
			await page.screenshot({ path: report + "/editor.png", fullPage: true });
			await button("Save task").click();
			await expect(
				page.getByText("Every Tuesday", { exact: true }),
			).toBeVisible();
			await page.locator("summary").first().click();
			await button("Change this and later").click();
			await step.fill("Take out cardboard");
			execFileSync("psql", [
				"-Xqc",
				`update public.tasks set updated_at=updated_at+1, checklist=checklist || '[{"id":"other","text":"Collect glass","completed":false}]'::jsonb where title='bins'`,
			]);
			await button("Save changes").click();
			await expect(page.getByRole("alert")).toContainText("changed elsewhere");
			await button("Reload").click();
			await expect(page.getByRole("status")).toContainText("Reloaded");
			await expect(step).toHaveValue("Take out cardboard");
			await expect(page.getByLabel("Step 2", { exact: true })).toHaveValue(
				"Collect glass",
			);
			await step.fill("Take out paper");
			await button("Save changes").click();
			await expect(quick).toBeVisible();
			await quick.fill("להשקות עציצים every 3 days");
			await button("Set repeat").click();
			await button("Save task").click();
			await expect(page.getByRole("article")).toHaveCount(2);
			await page.locator("summary").first().click();
			await button("Move down").click();
			await expect(page.getByRole("status")).toContainText("Order saved");
			await page.reload();
			await enter();
			await expect(page.getByRole("article").first()).toHaveAccessibleName(
				"bins",
			);
			await page.screenshot({ path: report + "/list.png", fullPage: true });
			await button("Checklist").click();
			await page.getByText("Take out paper", { exact: false }).click();
			await expect(page.getByRole("status")).toContainText("Saved");
		} else if (width === 768) {
			await button("Checklist").click();
			await expect(
				page.getByRole("checkbox", { name: /Take out paper/ }),
			).toBeChecked();
		} else {
			await button("Board").click();
			if (width === 1280) {
				await button("Start").first().click();
				await expect(page.getByRole("status")).toContainText("Saved");
			}
		}
		await expect(page.getByRole("article")).toHaveCount(2);
		assert(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await page.screenshot({
			path: report + "/" + width + ".png",
			fullPage: true,
		});
		if (width === 1280) {
			const summary = page.locator("summary").filter({ hasText: "bins" });
			await summary.click();
			await button("Skip once").click();
			await expect(page.getByRole("status")).toContainText("Skipped once");
			await button("Undo").click();
			await expect(page.getByRole("status")).toContainText("Undone");
			if (!(await button("Move once").isVisible())) await summary.click();
			await button("Move once").click();
			await page.getByLabel("Time", { exact: true }).fill("12:30");
			await button("Move once").click();
			await expect(page.getByText(/12:30/)).toBeVisible();
			await summary.click();
			await button("Stop repeating").click();
			await expect(page.getByRole("status")).toContainText("Repeat stopped");
			await button("Undo").click();
			await expect(page.getByRole("status")).toContainText("Undone");
		}
		if (width === 390 || width === 1280) {
			await button("Back to tasks").click();
			const cat = page.getByRole("checkbox", { name: "bins", exact: true });
			await cat.waitFor();
			const snapshot = () =>
				JSON.parse(
					execFileSync(
						"psql",
						[
							"-XAtqc",
							"select json_build_array(status,due_at,due_on,checklist,series) from public.tasks join public.repeat_slots on task_id=id where title='bins'",
						],
						{ encoding: "utf8" },
					),
				);
			const before = snapshot();
			assert.equal(before[0], width === 390 ? "todo" : "in_progress");
			assert(before[1] > 0 && before[3][0].completed);
			await cat.click();
			await expect.poll(() => snapshot()[1]).toBeGreaterThan(before[1]);
			assert.equal(snapshot()[0], "todo");
			assert.equal(snapshot()[3][0].completed, false);
			await expect(cat).not.toBeChecked();
			await expect(button("Undo tick")).toBeVisible({ timeout: 3000 });
			await button("Undo tick").click();
			await expect.poll(snapshot).toEqual(before);
			await expect(button("Undo tick")).toHaveCount(0);
			const past = "2020-01-01";
			for (const date of [past, "2099-01-07", ""]) {
				await button("bins").click();
				const dialog = page.getByRole("dialog");
				await dialog.getByLabel("Must be done by").fill(date);
				await dialog.getByLabel("Description").fill("Blue bin");
				await dialog.getByRole("button", { name: "Save", exact: true }).click();
				await expect(dialog).toHaveCount(0);
				if (date === past) assert.deepEqual(snapshot(), before);
				else assert.equal(snapshot()[2], date || null);
				if (!date) assert.equal(snapshot()[1], null);
				assert.equal(
					execFileSync(
						"psql",
						[
							"-XAtqc",
							"select description from public.tasks where title='bins'",
						],
						{ encoding: "utf8" },
					).trim(),
					"Blue bin",
				);
			}
			await enter();
			await expect(page.getByRole("article", { name: "bins" })).toHaveCount(1);
			await expect(
				page.getByRole("article", { name: "bins" }),
			).not.toContainText("Moved once");
		}
		if (width === 1440) {
			const row = page.getByRole("article", { name: "bins" });

			await row.getByRole("checkbox").click();
			await expect(page.getByRole("status")).toContainText("Next task ready");
			await page.reload();
			await enter();
			await expect(page.getByRole("article", { name: "bins" })).toHaveCount(1);
			await button("Checklist").click();
			await expect(
				page.getByRole("checkbox", { name: /Take out paper/ }),
			).not.toBeChecked();
			for (const status of [503, 403]) {
				await page.route(
					"**/api/flow/repeat",
					(route) => route.fulfill({ status, body: "{}" }),
					{ times: 1 },
				);
				await page.reload();
				await enter();
				await expect(page.getByRole("alert")).toContainText(
					status === 503 ? "couldn’t confirm" : "approved account",
				);
				await expect(page.getByRole("article")).toHaveCount(0);
			}
		}
		await page.close();
		console.log(width, "passed");
	}
} finally {
	await browser.close();
}
