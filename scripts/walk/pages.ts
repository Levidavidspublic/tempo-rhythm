import { expect } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

// Also run against a fresh, rolled-back and reapplied schema.
export async function checkPages(rows: AreaWalk["rows"], a: string, b: string) {
	const daily = async () =>
		(
			await rows`select public.flow_pages(${a},'open_daily','{"date":"2032-02-29"}') as r`
		)[0].r;
	const first = await daily();
	expect(first.created).toBe(true);
	const again = await daily();
	expect(again.created).toBe(false);
	expect(again.note.id).toBe(first.note.id);
	const id = first.note.id;
	const [target] =
		await rows`insert into notes(user_id,title,body,created_at,updated_at)
    values(${a},'Orchard','Trees',1,1) returning id`;
	await rows`update notes set body=${"[Orchard](/notes/" + target.id + ")"} where id=${id}`;
	const links = async (owner: string) =>
		(
			await rows`select public.flow_pages(${owner},'links',jsonb_build_object('noteId',${target.id}::text)) as r`
		)[0].r;
	expect((await links(a)).back[0].id).toBe(id);
	expect((await links(b)).error).toBe("missing");
	await rows`update notes set deleted_at=10 where id=${target.id}`;
	await rows`update notes set body=body || ' edited' where id=${id}`;
	expect((await links(a)).error).toBe("missing");
	await rows`update notes set deleted_at=null where id=${target.id}`;
	expect((await links(a)).back[0].id).toBe(id);
	const visible =
		await rows`select * from notes where user_id=${a} and id=${id}`;
	expect(visible).toHaveLength(1);
	const foreign =
		await rows`select * from jsonb_array_elements(public.flow_pages(${b},'find','{"text":"Orchard"}')->'notes')`;
	expect(foreign).toHaveLength(0);
	console.log(
		"Daily readback",
		visible.length,
		"Other account results",
		foreign.length,
	);
	await rows`update notes set body='Trees' where id=${id}`;
	expect((await links(a)).back).toEqual([]);
}

const fence = "```";
const typingCases = [
	{
		name: "fence above checklist",
		keys: ["Intro", "Enter", "Middle", "Enter", "keep me", "Enter", "Tail"],
		expected: ["Intro", "Middle", fence + "js\ncode\n" + fence, "- [ ] keep me", "Tail"],
	},
	{ name: "soft checklist", keys: ["Buy", "Shift+Enter", "- [ ] milk and eggs"], expected: ["Buy", "- [ ] milk and eggs", "Tail"] },
	{ name: "soft fence", keys: ["See", "Shift+Enter", fence, "Enter", "code"], expected: ["See", fence + "\ncode\n" + fence, "Tail"] },
	{ name: "soft text", keys: ["Intro", "Shift+Enter", "more"], expected: ["Intro\nmore", "Tail"] },
	...["-", "*"].map((bullet) => ({
		name: "final " + (bullet === "-" ? "dash" : "star"),
		keys: ["tea", "Shift+Enter", "Control+Home", bullet + " [ ] "],
		expected: [bullet + " [ ] tea\n"],
	})),
];

const typingSteps: AreaStep[] = typingCases.map(({ name, keys, expected }) => ({
	name,
	async run({ flow, page, button, width, rows, user }) {
		await flow("notes/new");
		const title = name + " " + width;
		await page.locator("input[name=title]").fill(title);
		await button("Start blank").click();
		const text = page.getByLabel("Markdown");
		const type = (value: string) => page.keyboard.type(value, { delay: 30 });
		const press = (key: string) => page.keyboard.press(key);
		await text.first().click();
		if (name.startsWith("soft")) {
			await press("Enter");
			await type("Tail");
			await text.first().click();
		}
		for (const key of keys) {
			if (["Enter", "Shift+Enter", "Control+Home"].includes(key)) await press(key);
			else await type(key);
		}
		if (name === "fence above checklist") {
			await text.nth(2).focus();
			await press("Home");
			await type("- [ ] ");
			await text.nth(1).focus();
			await press("End");
			await press("Enter");
			await type(fence);
			await expect(text.nth(2)).toHaveValue(fence + "\n" + fence);
			await type("js");
			await press("Enter");
			await type("code");
			await press("Enter");
			await type(fence);
		}
		await button("Save page").click();
		await expect(page.getByText("Unsaved changes")).toHaveCount(0);
		await page.reload();
		const blocks = page.locator(".page-block");
		await expect(blocks).toHaveCount(expected.length);
		for (const [index, value] of expected.entries()) {
			const block = blocks.nth(index);
			if (/^[-*] \[ \] /.test(value)) {
				await expect(block.getByRole("checkbox")).toBeVisible();
				await expect(block.getByLabel("Checklist item")).toHaveValue(value.slice(6).trimEnd());
			} else await expect(block.getByLabel("Markdown")).toHaveValue(value);
		}
		const [saved] = await rows`select body from notes where user_id=${user.id} and title=${title}`;
		expect(saved.body).toBe(expected.join("\n\n"));
	},
}));

export const steps: AreaStep[] = [
	...typingSteps,
	{
		name: "daily",
		async run({ flow, page, rows, user, api, button }) {
			await flow("daily-note");
			await expect(
				page.getByRole("button", { name: "Save page" }),
			).toBeEnabled();
			const date = await page.locator(".period-nav bdi").innerText();
			expect((await api("pages", "open_daily", { date })).data.created).toBe(
				false,
			);
			expect(
				await rows`select id from notes where user_id=${user.id} and date=${date} and page_type='daily' and deleted_at is null`,
			).toHaveLength(1);
			const count = async () =>
				(await rows`select id from notes where user_id=${user.id} and page_type='daily'`).length;
			const before = await count();
			await button("Previous").click();
			await button("Open daily page").waitFor();
			await button("Next").click();
			await button("Next").click();
			await button("Open daily page").waitFor();
			expect(await count()).toBe(before);
			await button("Open daily page").click();
			await button("Save page").waitFor();
			expect(await count()).toBe(before + 1);
		},
	},
	{
		name: "typing",
		async run({ flow, page, button, width }) {
			await flow("notes/new");
			await page.locator("input[name=title]").fill("Typing " + width);
			await button("Start blank").click();
			const text = page.getByLabel("Markdown");
			const items = page.getByLabel("Checklist item");
			const type = (value: string) => page.keyboard.type(value, { delay: 30 });
			await text.first().click();
			await type("Hello there");
			await page.keyboard.press("Enter");
			await type("Second line");
			await expect(text.nth(0)).toHaveValue("Hello there");
			await expect(text.nth(1)).toHaveValue("Second line");
			await page.keyboard.press("Enter");
			await type("- [ ] milk and eggs");
			await expect(items.first()).toHaveValue("milk and eggs");
			await page.keyboard.press("Enter");
			await type("bread");
			await expect(items.nth(1)).toHaveValue("bread");
			await page.keyboard.press("Enter");
			await page.keyboard.press("Backspace");
			const fence = "\x60\x60\x60";
			await type(fence);
			await page.keyboard.press("Enter");
			await type("ab");
			await page.keyboard.press("Enter");
			await type(fence);
			await page.keyboard.press("ArrowUp");
			await page.keyboard.press("Home");
			await page.keyboard.press("ArrowRight");
			await page.keyboard.press("Enter");
			await type("c");
			await expect(text.nth(2)).toHaveValue(fence + "\na\ncb\n" + fence);
			await page.keyboard.press("Control+End");
			await page.keyboard.press("Enter");
			await type("* [ ] tea");
			await expect(items.nth(2)).toHaveValue("tea");
			await expect(items.first()).toHaveValue("milk and eggs");
			await expect(page.locator(".page-grip")).toHaveCount(6);
			await expect(page.locator(".page-block input[type=checkbox]")).toHaveCount(3);
			await button("Save page").click();
			await expect(page.getByText("Unsaved changes")).toHaveCount(0);
		},
	},
	{
		name: "tempo block",
		needs: ["typing"],
		async run({ page, button }) {
			await page.getByLabel("Inline task").fill("Call");
			await button("Insert").click();
			await expect(page.getByRole("checkbox", { name: "tea" })).toBeVisible();
			await button("Save page").click();
			await expect(page.getByText("Unsaved changes")).toHaveCount(0);
			await page.reload();
			await expect(page.getByRole("checkbox", { name: "tea" })).toBeVisible();
			await expect(page.getByText(/Coach drafts are unavailable/)).toBeVisible();
		},
	},
	{
		name: "blocks",
		async run({ flow, page, button, width, user, rows }) {
			for (const title of ["Garden", "Planting"]) {
				await flow("notes/new");
				await page.locator("input[name=title]").fill(title + " " + width);
				await button("Start blank").click();
				await button("Save page").waitFor();
			}
			await page.getByLabel("Markdown").first().fill("Pick seeds");
			await button("Checklist").click();
			await page.getByLabel("Checklist item").fill("Water herbs");
			await page.getByRole("checkbox", { name: "Water herbs" }).check();
			await button("Move block 2").dragTo(button("Move block 1"));
			await page
				.getByLabel("Link a page")
				.selectOption({ label: "Garden " + width });
			await button("Save page").click();
			await expect(page.getByText("Unsaved changes")).toHaveCount(0);
			await page.reload();
			await expect(
				page.getByRole("checkbox", { name: "Water herbs" }),
			).toBeChecked();
			await expect(
				page.locator(".page-block").first().getByLabel("Checklist item"),
			).toHaveValue("Water herbs");
			const [saved] =
				await rows`select body from notes where user_id=${user.id} and title=${"Planting " + width}`;
			expect(saved.body).toMatch(
				/- \[x\] Water herbs\s+Pick seeds\s+\[Garden \d+\]\(\/notes\//,
			);
		},
	},
	{
		name: "backlinks",
		needs: ["blocks"],
		async run({ page, button, width, api }) {
			await button("Preview").click();
			const preview = page.locator(".prose");
			await expect(preview).not.toContainText("/notes/");
			await preview.getByRole("button", { name: "Garden " + width }).click();
			await page.getByText("Backlinks", { exact: true }).waitFor();
			await button("Planting " + width).waitFor();
			const noteId = new URL(page.url()).pathname.split("/").at(-1);
			const result = await api("pages", "links", { noteId });
			expect(result.data.back).toEqual([
				expect.objectContaining({ title: "Planting " + width }),
			]);
		},
	},
	{
		name: "proposal",
		needs: ["backlinks"],
		async run({ page, button, width, rows, user }) {
			await button("Planting " + width).click();
			await page
				.getByLabel("Ask the coach")
				.fill("Replace the page with a garden heading and one step to label the pots");
			await button("Draft change").click();
			await page.getByText("Before", { exact: true }).waitFor();
			await page.getByText("After", { exact: true }).waitFor();
			await page.reload();
			await page.getByText("Before", { exact: true }).waitFor();
			await page.getByText("After", { exact: true }).waitFor();
			await page.locator(".proposal-card").scrollIntoViewIfNeeded();
			await expect(page.locator(".proposal-card")).toHaveAttribute(
				"data-kind",
				"page",
			);
			const [p] =
				await rows`select payload,body from flow_proposals p join notes n on n.id=(p.payload->>'noteId')::uuid
      where p.user_id=${user.id} and p.kind='page' and p.status='pending' and n.title=${"Planting " + width}`;
			expect(p.payload.before).toBe(p.body);
			expect(p.payload.after).toBe("## Garden\n\n- [ ] Label the pots\n");
		},
	},
	{
		name: "accept",
		needs: ["proposal"],
		async run({ page, button, rows, user, width }) {
			await button("Accept").click();
			await button("Undo").waitFor();
			const [n] =
				await rows`select body from notes where user_id=${user.id} and title=${"Planting " + width}`;
			expect(n.body).toBe("## Garden\n\n- [ ] Label the pots\n");
			await page.reload();
			await expect(page.getByRole("checkbox", { name: "Label the pots" })).toBeVisible();
		},
	},
	{
		name: "privacy",
		async run({ page, flow, api, rows, other, width }) {
			const title = "Planting " + (width === 390 ? 1280 : 390);
			const [n] =
				await rows`select id from notes where user_id=${other.id} and title=${title}`;
			if (width === 390) expect(n).toBeDefined();
			await flow("notes");
			await page.getByLabel("Search pages").fill(title);
			await expect(page.locator(".note-row")).toHaveCount(0);
			expect((await api("pages", "find", { text: title })).data.notes).toEqual(
				[],
			);
			if (n) {
				for (const op of ["links", "draft"])
					expect(
						(await api("pages", op, { noteId: n.id, ask: "Change" })).status,
					).toBe(404);
				await flow("notes/" + n.id);
				await page.getByText("This item is unavailable.").waitFor();
			}
		},
	},
];
