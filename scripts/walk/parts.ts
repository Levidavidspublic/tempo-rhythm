// Browser steps of the shared parts. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=parts bun scripts/tempo-walk.ts
// TEMPO_WALK_PICTURES=<folder outside the repo> also saves the six screens in light and dark, and three more.
import { join } from "node:path";
import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";
import { historySteps } from "./history";

const screens = ["today", "tasks", "chat", "notes", "jobs", "settings"];
/** Only pictures. Their own walks check these. */
const alsoPictured = ["coach", "calendar", "habits"];

export const steps: AreaStep[] = [
	{
		name: "provider retry uses the shared dialog and only explicit consent retries",
		async run({ page, flow }) {
			await flow("settings");
			for (const action of ["Escape", "Go back", "Use Tempo this time"]) {
				const fieldset = page.locator(".tf .content > fieldset");
				await fieldset.evaluate((el: HTMLFieldSetElement) => { el.disabled = true; });
				await page.evaluate(() => {
					const replies: boolean[] = [];
					Object.assign(window, { retryReplies: replies });
					const done = (yes: boolean) => replies.push(yes);
					window.dispatchEvent(new CustomEvent("tempo-key-failure", {
						cancelable: true, detail: { message: "Walk provider unavailable", done },
					}));
				});
				const dialog = page.getByRole("dialog", { name: "Your provider couldn’t answer" });
				await expect(dialog).toContainText("Walk provider unavailable");
				const shared = await dialog.locator('[data-slot="dialog-title"]').count();
				await expect(dialog.getByRole("button", { name: "Go back" })).toBeEnabled();
				if (action === "Escape") await page.keyboard.press("Escape");
				else await dialog.getByRole("button", { name: action }).click();
				await expect(dialog).toHaveCount(0);
				const replies = await page.evaluate(() => Reflect.get(window, "retryReplies"));
				expect(replies).toEqual([action === "Use Tempo this time"]);
				await fieldset.evaluate((el: HTMLFieldSetElement) => { el.disabled = false; });
				expect(shared).toBe(1);
			}
		},
	},
	{
		name: "a small day",
		async run({ rows, user, width, flow, page }) {
			const now = Date.now();
			for (const [i, title] of ["Send Maya the invoice", "First page of the talk", "Water the plants"].entries())
				await rows`insert into tasks(user_id,title,status,priority,energy,due_at,created_at,updated_at)
					values(${user.id},${title},${i === 2 ? "done" : "todo"},'high','low',${now},${i},${i})`;
			for (const title of ["Talk for January", "Garden list"])
				await rows`insert into notes(user_id,title,body,page_type,created_at,updated_at)
					values(${user.id},${title},'People need someone to say what comes next.','plain',${now},${now})`;
			await flow("jobs");
			await page.getByLabel("What can I work on?").fill(`Sort the garden list ${width}`);
			await page.getByRole("button", { name: "Plan this job", exact: true }).click();
			await page.getByRole("button", { name: "Approve plan", exact: true }).first().waitFor();
		},
	},
	{
		name: "six screens, light and dark",
		needs: ["a small day"],
		async run({ rows, user, page, flow, width }) {
			const folder = process.env.TEMPO_WALK_PICTURES;
			const [saved] = await rows`select id, theme from user_preferences where user_id=${user.id} and deleted_at is null`;
			if (!saved) await rows`insert into user_preferences(user_id) values(${user.id})`;
			for (const theme of ["dark", "light"]) {
				await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
				for (const screen of folder ? [...screens, ...alsoPictured] : screens) {
					await flow(screen);
					await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
					if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow " + screen);
					if (!folder) continue;
					if (screen === "calendar")
						await page.locator(".cal-column, .cal-month, .cal[data-view=List] .cal-list").first().waitFor();
					await page.waitForTimeout(400);
					await page.screenshot({ path: join(folder, `${screen === "notes" ? "pages" : screen}-${width}-${theme}.png`) });
				}
			}
			await rows`update user_preferences set theme=${saved?.theme ?? "system"} where user_id=${user.id}`;
		},
	},
	{
		name: "every control is a part",
		needs: ["a small day"],
		async run({ page, flow, width }) {
			for (const screen of screens) {
				await flow(screen);
				if (screen === "chat") await page.locator("[data-component=Composer] textarea").waitFor();
				const found = await page.locator(".tf").evaluate((root) => {
					const native: string[] = [];
					const own: string[] = [];
					const parts: Record<string, number> = {};
					for (const el of root.querySelectorAll<HTMLElement>(
						"button, input, textarea, select, dialog, progress, [role=combobox], [role=slider], [role=switch]",
					)) {
						// Radix keeps a hidden copy of a value for the form. Nobody sees or reaches it.
						if (el.getAttribute("aria-hidden") === "true") continue;
						const slot = el.dataset.slot;
						if (slot) {
							parts[slot] = (parts[slot] ?? 0) + 1;
							continue;
						}
						// Chat, rooms and keys bring controls from the older shell: tp- classes, or inside a tp- box.
						const older = !!el.closest("[class*='tp-'], [data-component=UniversalChat]");
						const type = el.getAttribute("type");
						const what = [el.tagName.toLowerCase(), type, older && "older shell", el.getAttribute("aria-label") || el.closest("label")?.textContent?.trim().slice(0, 40) || el.textContent?.trim().slice(0, 40)].filter(Boolean).join(" · ");
						// ui.tsx never draws a checkbox or a progress bar, so a screen drew these.
						if (older || type === "checkbox" || type === "file" || el.tagName === "PROGRESS") own.push(what);
						else native.push(what);
					}
					return { native, own: [...new Set(own)], parts };
				});
				console.log(`parts ${width} ${screen}: ${JSON.stringify(found.parts)} drawn by the screen itself: ${found.own.length ? found.own.join(" | ") : "none"}`);
				if (found.native.length) throw Error("missing parts on " + screen + ": " + found.native.length);
				if (!Object.keys(found.parts).length) throw Error("missing parts on " + screen + ": all");
			}
		},
	},
	{
		name: "a list by keyboard and by thumb",
		needs: ["a small day"],
		async run({ page, flow, width, rows, user, button }) {
			await flow("tasks");
			await button("First page of the talk").click();
			const sheet = page.getByRole("dialog", { name: "Task details" });
			const priority = sheet.getByRole("combobox", { name: "Priority", exact: true });
			await priority.focus();
			await page.keyboard.press("Enter");
			const low = page.getByRole("option", { name: "Low", exact: true });
			await low.waitFor();
			const focused = async (name: "High" | "Low") => {
				const option = page.getByRole("option", { name, exact: true });
				await expect(option).toBeFocused().catch(async () => {
					const actual = await page.evaluate(() => {
						const el = document.activeElement as HTMLElement | null;
						return el?.dataset.slot === "select-item" ? el.dataset.value : el?.dataset.slot ?? el?.tagName;
					});
					throw Error(`missing focus on ${name}: got ${actual}`);
				});
			};
			await focused("High");
			// A late layout change can move the selected row out from under the pointer.
			const selected = page.getByRole("option", { name: "High", exact: true });
			await selected.dispatchEvent("pointerout", { pointerType: "mouse" });
			await focused("High");
			await page.keyboard.press("End");
			await focused("Low");
			await page.keyboard.press("Enter");
			await expect(priority).toHaveText("Low");
			const energy = sheet.getByRole("combobox", { name: "Energy", exact: true });
			await energy.click();
			const high = page.getByRole("option", { name: "High", exact: true });
			await high.waitFor();
			await expect.poll(async () => (await high.boundingBox())!.height).toBeGreaterThanOrEqual(44);
			const box = (await high.boundingBox())!;
			expect(box.x >= 0 && box.x + box.width <= width).toBe(true);
			await high.click();
			await sheet.getByRole("button", { name: "Save", exact: true }).click();
			await expect(sheet).toHaveCount(0);
			await expect
				.poll(async () => [...(await rows`select priority, energy from tasks where user_id=${user.id} and title='First page of the talk' and deleted_at is null`)])
				.toEqual([{ priority: "low", energy: "high" }]);
		},
	},
	{
		name: "the focus after a real save",
		needs: ["a small day"],
		async run({ page, flow, button }) {
			await flow("tasks");
			const title = "Send Maya the invoice";
			const sheet = page.getByRole("dialog", { name: "Task details" });
			const press = async (what: ReturnType<typeof button>, pointer: boolean) => {
				if (pointer) return what.click();
				await what.focus();
				await page.keyboard.press("Enter");
			};
			for (const pointer of [false, true]) {
				for (const end of ["Save", "Close"]) {
					await press(button(title), pointer);
					await press(sheet.getByRole("button", { name: end, exact: true }), pointer);
					await expect(sheet).toHaveCount(0);
					await expect(button(title)).toBeFocused();
				}
			}
			// Done moves it to another list: the focus goes to the next task, or to the heading.
			const row = page.locator(".row", { has: button(title) });
			const next = await row.evaluate((el) => (el.nextElementSibling?.matches(".row") ? el.nextElementSibling.getAttribute("data-task") : null));
			await press(button(title), false);
			await press(sheet.getByRole("combobox", { name: "Status", exact: true }), false);
			await press(page.getByRole("option", { name: "Done", exact: true }), false);
			await press(sheet.getByRole("button", { name: "Save", exact: true }), false);
			await expect(sheet).toHaveCount(0);
			await expect(
				next ? page.locator(`.row[data-task="${next}"] button`).first() : page.getByRole("heading", { name: /^Open ·/ }),
			).toBeFocused();
		},
	},
	...historySteps,
];
