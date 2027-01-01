import { signOutButton } from "./part-looks";
import { circle, look, more } from "./look-day";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { newTaskBlock, tempoFence } from "../../apps/web/lib/editor/markdown-model";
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
const code = [fence, "js", "Enter", "code", "Enter", fence];
const pasted = ["## Head", "- [ ] tea", "- [x] milk", fence + "js", "a", "", "b", fence, "Tail"].join("\n");
const call = newTaskBlock("Call");
const original = "Hello\n\n- [x] tea\n\n" + tempoFence(call) + "\nTail\n";
const fragment = "Hello\n\n" + tempoFence(call) + "\nTail\n";
const intoItem = ["seed", "select tail", "Control+x", "item"];
const copyEnd = ["seed", "Control+a", "Control+c", "ArrowRight", "Enter"];
const dragSource = "- [ ] item\n\n" + fragment;
const pasteCases = [
	{ name: "drag", source: dragSource, keys: ["seed", "select tail", "drag"] },
	{ name: "drag copy", source: dragSource, keys: ["seed", "select tail", "drag copy"] },
	{ name: "double", source: original, keys: ["seed", "double source"] },
	{ name: "cut", source: "- [ ] item\n\n" + fragment, keys: [...intoItem, "Control+v"] },
	{ name: "empty cut", source: "- [ ] item\n\n" + fragment, keys: [...intoItem, "Enter", "Control+v"] },
	{ name: "copy", source: fragment + "\n- [ ] item\n", keys: ["seed", "Control+a", "Control+c", "item", "Control+v"] },
	{ name: "nested", source: fragment + "\n- outer\n  - item\n", keys: ["seed", "Control+a", "Control+c", "item", "Control+v"] },
	{ name: "plain", source: original, keys: [...copyEnd, "Control+Shift+v"] },
	{ name: "source", source: original, keys: ["seed", "copy source", "Control+End", "Enter", "Control+v"] },
	{ name: "twice", source: original, keys: [...copyEnd, "Control+v", "Control+End", "Enter", "Control+v"] },
	{ name: "undo cut", source: original, keys: ["seed", "Control+a", "Control+x", "Control+z", "Control+End", "Enter", "Control+v"] },
];
const indented = [
	{ text: "  - [x] tea\n  - [ ] milk", selector: "ul li p", words: ["tea", "milk"], boxes: [true, false] },
	{ text: "  - [x] tea", selector: "ul li p", words: ["tea"], boxes: [true] },
	{ text: "  ## Head", selector: "h2", words: ["Head"], boxes: [] },
	{ text: "  - a", selector: "ul li p", words: ["a"], boxes: [] },
	{ text: " 1. one", selector: "ol li p", words: ["one"], boxes: [] },
];
const cases = [
	...indented.flatMap(({text, words, boxes}) => [true, false].map(empty => ({
		name: "Indent " + words.join(" ") + (empty ? " page" : " line"),
		keys: [...(empty ? [] : ["Before", "Enter"]), "clip:" + text],
		lines: empty ? words : ["Before", ...words], boxes,
	}))),
	{ name: "Space HTML", keys: ["tea", "html"], lines: ["teaand milk"] },
	{ name: "Space HTML item", keys: ["- [ ] tea", "html"], lines: ["teaand milk"], boxes: [false] },
	{ name: "Drag words", keys: ["Text", "Enter", "Hello", "drag words"], lines: ["TextHello"] },
	...pasteCases.map(({name, keys}) => ({ name: "Task " + name, keys, lines: [] as string[] })),
	{ name: "S1 check identifier", keys: ["- [ ] __init__"], lines: ["__init__"], boxes: [false] },
	{ name: "S1 check arithmetic", keys: ["- [ ] 5 * 3 * 2 = 30"], lines: ["5 * 3 * 2 = 30"], boxes: [false] },
	{ name: "Space between", keys: ["Hello", "clip: big world ", "Z"], lines: ["Hello big world Z"] },
	{ name: "Space checklist", keys: ["- [ ] tea", "clip: and milk"], lines: ["tea and milk"], boxes: [false] },
	{ name: "Space only", keys: ["clip:    "], lines: ["    "] },
	{ name: "Space marked", keys: ["clip: **bold** "], lines: ["bold"] },
	{ name: "Space multiline", keys: ["clip: first\n\nlast "], lines: ["first", "last"] },
	{ name: "Heading in checklist", keys: ["- [ ] tea", "paste"], lines: ["tea", "tea", "milk", "a\n\nb", "Tail"], boxes: [false, false, true] },
	{ name: "M1 Markdown", keys: ["paste"], lines: ["tea", "milk", "a\n\nb", "Tail"], boxes: [false, true] },
	{ name: "M1 in code", keys: [fence, "Enter", "paste"], lines: [pasted] },
	{ name: "M2 cut", keys: ["seed", "Control+a", "Control+x", "Control+v"], lines: ["Hello", "tea", "Tail"], boxes: [true] },
	{ name: "M2 copy", keys: ["seed", "Control+a", "Control+c", "ArrowRight", "Enter", "Control+v"], lines: ["Hello", "tea", "Tail", "Hello", "tea", "Tail"], boxes: [true, true] },
	{ name: "S1 arithmetic", keys: ["5 * 3 * 2 = 30"], lines: ["5 * 3 * 2 = 30"] },
	{ name: "S1 identifier", keys: ["__init__"], lines: ["__init__"] },
	{ name: "S2 tilde", keys: ["~~~", "js", "Enter", "code", "Enter", "~~~"], lines: ["code"] },
	{ name: "S3 list fence", keys: ["- [ ] tea", "Enter", ...code], lines: ["tea", "code"], boxes: [false] },
	{ name: "K1 checklist", keys: ["- [ ] tea", "Enter", "milk", "tick"], lines: ["tea", "milk"], boxes: [true, false] },
	{ name: "K2 fence", keys: ["Hello", "Enter", ...code], lines: ["Hello", "code"] },
	{ name: "K3 fence above checklist", keys: ["Intro", "Enter", "Middle", "Enter", "- [ ] keep me", "Enter", "Enter", "Tail", "middle", "Enter", ...code], lines: ["Intro", "Middle", "code", "keep me", "Tail"], boxes: [false] },
	{ name: "K4 plain", keys: [fence, "Backspace", "Backspace", "Backspace", "plain"], lines: ["plain"] },
	{ name: "K4 corrected", keys: [fence, "Backspace", "`", ...code.slice(1)], lines: ["code"] },
	{ name: "K5 soft text", keys: ["Buy", "Shift+Enter", "milk"], lines: ["Buy\nmilk"] },
	{ name: "K5 soft checklist", keys: ["Buy", "Shift+Enter", "- [ ] milk and eggs"], lines: ["Buy", "milk and eggs", "Tail"], boxes: [false] },
	{ name: "K5 soft fence", keys: ["See", "Shift+Enter", fence, "Enter", "code"], lines: ["See", "code", "Tail"] },
	{ name: "K5 soft above", keys: ["Intro", "Shift+Enter", "more"], lines: ["Intro\nmore", "Tail"] },
	{ name: "K6 trailing", keys: ["Hello", "Shift+Enter", "reload", "Enter", ...code], lines: ["Hello", "code"] },
	{ name: "K7 click", keys: ["Hello", "task", "more words"], lines: ["Hellomore words"] },
	{ name: "K7 end", keys: ["Hello", "task", "Control+End", "more words"], lines: ["Hellomore words"] },
	{ name: "K7 fence", keys: ["Hello", "task", "Enter", ...code], lines: ["Hello", "code"] },
	{ name: "K7 empty", keys: ["- [ ] tea", "Enter", "Backspace", "task", "Control+End", "more words"], lines: ["tea", "more words"], boxes: [false] },
	...["-", "*"].map((bullet) => ({
		name: "final " + (bullet === "-" ? "dash" : "star"),
		keys: ["tea", "Shift+Enter", "Control+Home", bullet + " [ ] "],
		lines: ["tea"], boxes: [false],
	})),
];

async function write(field: ReturnType<AreaWalk["page"]["locator"]>, text: string, delay = 0) {
	await field.click();
	await field.page().keyboard.type(text, { delay });
}

async function save({ page, button }: AreaWalk) {
	await button("Save page").click();
	await expect(page.locator("[data-page-draft]")).toHaveCount(0);
	await expect(button("Save page")).toBeEnabled();
}

const typingSteps: AreaStep[] = cases.map(({ name, keys, lines, boxes = [] }) => ({
	name,
	async run(area) {
		const { flow, page, button, width, rows, user } = area;
		await flow("notes/new");
		const title = name + " " + width;
		await write(page.locator("input[name=title]"), title);
		await button("Start blank").click();
		const editor = page.locator(".milkdown .ProseMirror");
		const type = (value: string) => page.keyboard.type(value);
		const press = (key: string) => page.keyboard.press(key);
		const read = async () => {
			const saved = await rows`select body from notes where user_id=${user.id} and title=${title}`;
			expect(saved).toHaveLength(1);
			return String(saved[0].body);
		};
		await editor.click();
		if (name.startsWith("K5") && lines.includes("Tail")) {
			await press("Enter");
			await type("Tail");
			await press("Control+Home");
		}
		const taskCase = pasteCases.find(c => name === "Task " + c.name);
		const source = taskCase?.source ?? original;
		const indent = indented.find(entry => keys.includes("clip:" + entry.text));
		const refused = name.startsWith("Task drag");
		const count = refused ? 1 : name === "Task twice" ? 3 : name.startsWith("Task ") && name.endsWith("cut") && !name.includes("undo") ? 1 : 2;
		if (indent || taskCase || name.startsWith("Space") || keys.includes("paste") || name.startsWith("M")) await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
		for (const key of keys) {
			if (key === "html") {
				await page.evaluate(async () => {
					await navigator.clipboard.write([new ClipboardItem({
						"text/plain": new Blob([" and milk"], { type: "text/plain" }),
						"text/html": new Blob(["<span> and milk</span>"], { type: "text/html" }),
					})]);
				});
				expect(await page.evaluate(async () => (await navigator.clipboard.read())[0].types)).toContain("text/html");
				await press("Control+v");
				continue;
			}
			if (key === "double source") {
				await page.getByLabel("Edit the whole page").click();
				await press("Control+a");
				await press("Control+c");
				await press("Control+End");
				await press("Enter");
				await press("Control+v");
				continue;
			}
			if (key.startsWith("drag")) {
				if (!refused) await press("Shift+Home");
				const start = editor.getByText("Hello", {exact: true});
				const target = editor.getByText(refused ? "item" : "Text", {exact: true});
				await editor.scrollIntoViewIfNeeded();
				if (key === "drag copy") await page.keyboard.down("Control");
				try {
					const from = await start.boundingBox();
					const to = await target.boundingBox();
					if (!from || !to) throw Error("Drag endpoints missing");
					await page.mouse.move(from.x + 10, from.y + 18);
					await page.mouse.down();
					await page.mouse.move(from.x + 22, from.y + 18, {steps: 5});
					await page.mouse.move(to.x + 55, to.y + 18, {steps: 15});
					await page.mouse.up();
				} finally {
					if (key === "drag copy") await page.keyboard.up("Control");
				}
				const notice = page.getByText("Use cut and paste to move a task.", { exact: true });
				if (refused) {
					await expect(notice).toBeVisible();
					await expect(page.locator("[data-page-draft]")).toHaveCount(0);
				} else await expect(notice).toHaveCount(0);
				continue;
			}
			if (key.startsWith("clip:")) {
				await page.evaluate(value => navigator.clipboard.writeText(value), key.slice(5));
				await press("Control+v");
				continue;
			}
			if (key === "copy source") {
				await page.getByLabel("Edit the whole page").click();
				await press("Control+a");
				await press("Control+c");
				await editor.locator("p").first().click();
				continue;
			}
			if (key === "select tail") {
				await editor.getByText("Hello", {exact: true}).click();
				await press("Home");
				await press("Control+Shift+End");
				continue;
			}
			if (key === "item") {
				await editor.getByText("item", {exact: true}).first().click();
				await press("End");
				continue;
			}
			if (key === "paste") {
				await page.evaluate(value => navigator.clipboard.writeText(value), pasted);
				await press("Control+v");
				continue;
			}
			if (key === "seed") {
				await page.getByText("Markdown source", { exact: true }).click();
				await page.getByLabel("Edit the whole page").click();
				await page.keyboard.insertText(source);
				await expect(editor.locator(".page-tempo")).toHaveText("Call");
				await save(area);
				expect(await read()).toBe(source);
				await editor.locator("p").first().click();
				continue;
			}
			if (key.startsWith("Control+") || key === "ArrowRight") {
				await press(key);
				continue;
			}
			if (["Enter", "Shift+Enter", "Control+Home", "Control+End", "Backspace"].includes(key)) await press(key);
			else if (key === "middle") {
				await editor.getByText("Middle", { exact: true }).click();
				await press("End");
			} else if (key === "tick") await editor.getByRole("checkbox", { name: "tea" }).check();
			else if (key === "task") {
				await write(page.getByLabel("Inline task", { exact: true }), "Call");
				await button("Insert").click();
				await expect(editor.getByRole("checkbox", { name: "Call" })).toBeVisible();
				const line = editor.locator("p").last();
				const right = await line.evaluate(node => node.clientWidth - 5);
				await line.click({ position: { x: right, y: 30 } });
			} else if (key === "reload") {
				await save(area);
				expect(await read()).toBe("Hello\n");
				await page.reload();
				await editor.locator("p").first().click();
				await press("End");
			} else {
				await type(key);
				if (name.startsWith("K3") && key === fence && !(await editor.locator("pre").count())) {
					expect(await page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe(fence);
					expect(await page.evaluate(() => window.getSelection()?.anchorOffset)).toBe(3);
				}
			}
		}
		async function check() {
			await expect(editor).toHaveCount(1, { timeout: 40000 });
			if (indent) {
				await expect(editor.locator(indent.selector)).toHaveText(indent.words);
				await expect(editor.locator("p, h2")).toHaveText(lines);
				expect(await editor.locator("li input").evaluateAll(nodes =>
					nodes.map(node => (node as HTMLInputElement).checked))).toEqual(boxes);
				return;
			}
			if (name === "Drag words") {
				await expect(editor.locator("p").first()).toHaveText(lines[0]);
				expect(await editor.textContent()).toBe(lines[0]);
				return;
			}
			if (taskCase) {
				if (refused) await expect(editor.locator("li input")).not.toBeChecked();
				await expect(editor.locator(":scope > .page-tempo")).toHaveText(Array(count).fill("Call"));
				await expect(editor.locator("pre, li .page-tempo")).toHaveCount(0);
				for (const text of ["Hello", "Tail"]) await expect(editor.getByText(text, {exact: true})).toHaveCount(count);
				if (keys.includes("item")) await expect(editor.locator("li p").filter({hasText: "item"})).toHaveCount(count);
				if (name === "Task nested") await expect(editor.locator("li li p")).toHaveCount(2);
				return;
			}
			if (name.startsWith("Space")) {
				expect(await editor.locator("p").allTextContents()).toEqual(lines);
				if (boxes.length) await expect(editor.locator("li input")).not.toBeChecked();
				if (name === "Space marked") await expect(editor.locator("strong")).toHaveText("bold");
				return;
			}
			if (name === "M1 Markdown" || name === "Heading in checklist") await expect(editor.locator(":scope > h2")).toHaveText("Head");
			if (name.startsWith("M2")) {
				await expect(editor.locator(".page-tempo")).toHaveText(name === "M2 cut" ? ["Call"] : ["Call", "Call"]);
				await expect(editor).not.toContainText("Tempo block");
			}
			const actual = await editor.locator("p, pre").evaluateAll(nodes =>
				nodes.filter(node => node.tagName !== "P" || node.textContent || !node.previousElementSibling?.matches("pre")).map(node => (node as HTMLElement).innerText.trimEnd()));
			expect(actual).toEqual(lines);
			expect(await editor.locator("li input").evaluateAll(nodes =>
				nodes.map(node => (node as HTMLInputElement).checked))).toEqual(boxes);
			await expect(editor.locator("pre")).toHaveCount(lines.includes("code") || keys.includes("paste") ? 1 : 0);
			if (keys.includes("task")) await expect(editor.getByRole("checkbox", { name: "Call" })).toBeVisible();
		}
		await check();
		await save(area);
		const saved = await read();
		if (refused) expect(saved).toBe(dragSource);
		if (name === "M1 Markdown") {
			expect(saved).toContain(fence + "js\na\n\nb\n" + fence);
			expect(saved).not.toMatch(/\\|&#x20;/);
		}
		if (name === "M2 cut") expect(saved).toBe(original);
		if (name === "M2 copy") {
			const ids = Array.from(saved.matchAll(/"id":"(blk_\w+)"/g), match => match[1]);
			expect(ids).toHaveLength(2);
			expect(ids[0]).toBe(call.id);
			expect(ids[1]).not.toBe(call.id);
			expect(saved.replace(ids[1], call.id)).toBe(original + "\n" + original);
		}
		if (taskCase) {
			const ids = Array.from(saved.matchAll(/"id":"(blk_\w+)"/g), match => match[1]);
			expect(ids).toHaveLength(count);
			expect(new Set(ids).size).toBe(count);
			if (name === "Task double") expect(saved.replace(ids[1], call.id)).toBe(original + "\n" + original);
			expect(ids[0]).toBe(call.id);
		}
		if (lines.includes("code")) expect(saved).toContain(fence + (keys.includes("js") ? "js" : "") + "\ncode\n" + fence);
		if (name.startsWith("K1")) expect(saved).toMatch(/- \[x\] tea\s+- \[ \] milk/);
		if (name.startsWith("final")) expect(saved).toBe(keys.at(-1) + "tea\n");
		if (name === "K4 plain") expect(saved).toBe("plain\n");
		await page.reload();
		await check();
		await save(area);
		expect(await read()).toBe(saved);
		if (name.startsWith("S1")) {
			await button("Preview").click();
			await expect(page.locator(".prose")).toContainText(lines[0]);
		}
		if (taskCase && count > 1) {
			const tasks = editor.locator(".page-tempo input");
			await tasks.last().click();
			await expect(tasks.last()).toBeChecked();
			await expect(tasks.first()).not.toBeChecked();
			await page.reload();
			await expect(tasks.last()).toBeChecked();
			await expect(tasks.first()).not.toBeChecked();
		}
	},
}));

const header = tempoFence({ type: "page-meta", id: newTaskBlock("meta").id, v: 1, data: { pageType: "plain", tags: [] } });
const template = tempoFence({ type: "template", id: newTaskBlock("template").id, v: 1,
	data: { name: "Sample", tokens: [], isDefault: false, origin: "user", forPageType: "plain", status: "live", enabled: true } });

const keepSteps: AreaStep[] = [
	...["nested item", "paragraph"].map((place): AreaStep => ({
		name: "Reload mixed paste at " + place,
		async run(area) {
			const { page, flow, rows, user } = area;
			const nested = place === "nested item";
			const items = "- [x] oat milk\n- [ ] eggs\n\nBye\n\n";
			const shop = "Shop\n\n" + items;
			const family = "* [x] target one\n  * [ ] sub a\n  * [x] sub b\n";
			const after = "* [ ] after\n";
			const body = shop + "Mid\n\n" + family + after;
			const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},${"Mixed " + place},${body},1,1) returning id`;
			await flow("notes/" + note.id);
			const editor = page.locator(".milkdown .ProseMirror");
			const lines = editor.locator("p");
			const source = page.locator(".page-source textarea");
			await editor.focus();
			await lines.evaluateAll((ps, nested) => {
				getSelection()!.setBaseAndExtent(ps[nested ? 0 : 1].firstChild!, 0, ps[3].firstChild!, 3);
			}, nested);
			expect(await page.evaluate(() => getSelection()!.getRangeAt(0).toString()))
				.toBe((nested ? "Shop" : "") + "oat milkeggsBye");
			await page.keyboard.press(nested ? "Control+c" : "Control+x");
			const prefix = (nested ? shop : "Shop\n\n- [x] <br />\n\n") + "Mid\n\n";
			const before = prefix + family + after;
			await expect(source).toHaveValue(before);
			const target = lines.filter({ hasText: nested ? "sub a" : "Mid" });
			await target.click();
			await page.keyboard.press("End");
			await expect.poll(() => target.evaluate(p => getSelection()?.anchorNode === p.firstChild &&
				getSelection()?.anchorOffset === p.textContent?.length)).toBe(true);
			await page.keyboard.press("Control+v");
			const expected = prefix + (nested ? family + "\n" + shop : items + family) + after;
			await expect(source).not.toHaveValue(before);
			const pasted = await source.inputValue();
			await page.keyboard.press("Control+z");
			await expect(source).toHaveValue(before);
			await page.keyboard.press("Control+Shift+z");
			await expect(source).toHaveValue(pasted);
			await save(area);
			await page.reload();
			await expect(editor).toBeVisible();
			expect((await rows`select body from notes where user_id=${user.id} and id=${note.id}`)[0].body).toBe(expected);
			expect(await lines.evaluateAll(ps => ps.map(p => {
				const item = p.closest("li");
				const box = item?.querySelector<HTMLInputElement>(":scope > input");
				const level = item?.parentElement?.closest("li") ? "  " : "";
				return level + (box ? (box.checked ? "[x] " : "[ ] ") : "") + (p.textContent || "<br />");
			}))).toEqual(expected.trimEnd().split("\n").filter(Boolean).map(line => line.replace(/^( *)[-*] /, "$1")));
		},
	})),
	...["over a selection of items", "items with a paragraph", "a link"].map((kind): AreaStep => ({
		name: "Paste " + kind,
		async run(area) {
			const { page, flow, rows, user } = area;
			const pair = "- [x] oat milk\n- [ ] item\n";
			const tail = "- [ ] last one\n- [ ] solo\n";
			const link = "[the shop](https://example.com/x)";
			const inline = kind === "a link";
			const mixed = kind === "items with a paragraph";
			const target = "* [x] target one\n";
			const after = "* [ ] after\n";
			const body = inline ? "See " + link + " now\n\nlast one\n" :
				pair + tail + (mixed ? "\nTail words\n\n" + target + after : "");
			const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},${"Paste " + kind},${body},1,1) returning id`;
			await flow("notes/" + note.id);
			const editor = page.locator(".milkdown .ProseMirror");
			const lines = editor.locator("p");
			const source = page.locator(".page-source textarea");
			const press = (key: string) => page.keyboard.press("Control+" + key);
			async function select(first: number, start: number, last: number, end: number, words: string) {
				await lines.nth(first).click();
				const selected = await lines.evaluateAll((items, [first, start, last, end]) => {
					const range = document.createRange();
					range.setStart((items[first].querySelector("a") ?? items[first]).firstChild!, start);
					range.setEnd((items[last].querySelector("a") ?? items[last]).firstChild!, end);
					getSelection()!.removeAllRanges();
					getSelection()!.addRange(range);
					return getSelection()!.getRangeAt(0).toString();
				}, [first, start, last, end]);
				expect(selected).toBe(words);
			}
			if (inline) await select(0, 0, 0, 8, "the shop");
			else if (mixed) await select(2, 0, 4, 10, "last onesoloTail words");
			else await select(0, 0, 1, 4, "oat milkitem");
			await press(inline || mixed ? "x" : "c");
			const before = inline ? "See  now\n\nlast one\n" : mixed ? pair + "- [ ] <br />\n\n" + target + after : body;
			await expect(source).toHaveValue(before);
			if (inline) await select(1, 5, 1, 5, "");
			else if (mixed) await select(3, 10, 3, 10, "");
			else await select(2, 0, 3, 4, "last onesolo");
			const expected = inline ? "See  now\n\nlast " + link + "one\n" : mixed ?
				pair + "- [ ] <br />\n\n" + target + "\n" + tail + "\nTail words\n\n" + after : pair + pair;
			await press("v");
			await expect(source).toHaveValue(expected);
			await press("z");
			await expect(source).toHaveValue(before);
			await press("Shift+z");
			await expect(source).toHaveValue(expected);
			await save(area);
			await page.reload();
			await expect(editor).toBeVisible();
			expect((await rows`select body from notes where user_id=${user.id} and id=${note.id}`)[0].body).toBe(expected);
			await expect(source).toHaveValue(expected);
			if (inline) await expect(editor.locator("a")).toHaveAttribute("href", "https://example.com/x");
			expect(await editor.locator("li input").evaluateAll(boxes => boxes.map(box => (box as HTMLInputElement).checked)))
				.toEqual(Array.from(expected.matchAll(/\[([ x])\] /g), match => match[1] === "x"));
		},
	})),
	...["whole", "solo", "pair", "parts", "nested", "empty"].map((kind): AreaStep => ({
		name: "Paste lines " + kind,
		async run(area) {
			const { page, flow, rows, user } = area;
			const pair = "- [x] oat milk\n- [ ] item\n";
			const target = "- [ ] last one\n  - [x] child\n";
			const nested = "- [x] parent\n  - [ ] last one\n";
			const solo = "- [ ] solo\n";
			const body = pair + (kind === "empty" ? "- [ ] <br />\n" : kind === "nested" ? nested : target) + solo;
			const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},${"Paste lines " + kind},${body},1,1) returning id`;
			await flow("notes/" + note.id);
			const editor = page.locator(".milkdown .ProseMirror");
			const lines = editor.locator("p");
			const press = (key: string) => page.keyboard.press(key);
			if (kind === "solo") {
				await lines.last().dblclick({ position: { x: 8, y: 8 } });
				expect(await page.evaluate(() => getSelection()?.toString())).toBe("solo");
			} else {
				await lines.first().click();
				await lines.evaluateAll((items, kind) => {
					const range = document.createRange();
					range.setStart(items[0].firstChild!, kind === "parts" ? 4 : 0);
					range.setEnd(items[kind === "whole" ? 0 : 1].firstChild!, kind === "whole" ? 8 : kind === "parts" ? 2 : 4);
					getSelection()!.removeAllRanges();
					getSelection()!.addRange(range);
				}, kind);
				expect(await page.evaluate(() => getSelection()?.getRangeAt(0).toString())).toBe(
					kind === "whole" ? "oat milk" : kind === "parts" ? "milkit" : "oat milkitem"
				);
			}
			await press(kind === "solo" || kind === "parts" ? "Control+x" : "Control+c");
			const dest = kind === "empty" ? lines.nth(2) : lines.filter({ hasText: "last one" });
			await dest.click();
			await press("Home");
			if (kind === "solo" || kind === "parts")
				for (let i = 0; i < 4; i++) await press("ArrowRight");
			if (kind === "nested") await press("End");
			await press("Control+v");
			const expected = {
				whole: pair + target.replace("last", "oat milklast") + solo,
				solo: pair + target.replace("last", "lastsolo") + "- [ ] <br />\n",
				pair: pair + pair + target + solo,
				parts: "- [x] oat em\n" + target + "- [x] milk\n- [ ] it\n" + solo,
				nested: pair + nested + "  - [x] oat milk\n  - [ ] item\n" + solo,
				empty: pair + pair + solo,
			}[kind]!;
			await save(area);
			await page.reload();
			await expect(editor).toBeVisible();
			expect((await rows`select body from notes where user_id=${user.id} and id=${note.id}`)[0].body).toBe(expected);
			await expect(editor.locator(":scope > ul")).toHaveCount(1);
			expect(await editor.locator("li").evaluateAll(items => items.map(item => {
				const tick = item.querySelector<HTMLInputElement>(":scope > input")!.checked;
				const words = item.querySelector(":scope > p")!.textContent || "<br />";
				return (item.parentElement!.closest("li") ? "  " : "") + (tick ? "- [x] " : "- [ ] ") + words + "\n";
			}).join(""))).toBe(expected);
		},
	})),
	{
		name: "Checkbox boundaries",
		async run(area) {
			const { flow, rows, user, page } = area;
			const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},'Checkbox boundaries','',1,1) returning id`;
			await flow("notes/" + note.id);
			const editor = page.locator(".milkdown .ProseMirror");
			await editor.click();
			await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
			await page.evaluate(async () => {
				const html = '<div><input type="checkbox" checked>a<br><input type="checkbox">b</div>' +
					'<div><input type="checkbox"><p>Body</p><p>Tail</p></div>' +
					'<ul><li role="checkbox" aria-checked="true"><img alt="checked">tea</li>' +
					'<li role="checkbox" aria-checked="false"><img alt="unchecked">milk</li></ul>';
				await navigator.clipboard.write([new ClipboardItem({"text/html": new Blob([html], {type: "text/html"})})]);
			});
			await page.keyboard.press("Control+v");
			await save(area);
			await page.reload();
			await expect(editor.locator("li p")).toHaveText(["tea", "milk"]);
			await expect(editor.locator("li input").first()).toBeChecked();
			await expect(editor.locator("li input").last()).not.toBeChecked();
			await expect(editor).toContainText(/a\s*b\s*Body\s*Tail/);
		},
	},
	{
		name: "Day without page",
		async run({ flow, rows, user, page, button, width }) {
			await flow("daily-note");
			await expect(button("Save page")).toBeEnabled();
			const date = shift(await page.locator(".period-nav bdi").innerText(), 3);
			const title = "Looking ahead " + width;
			const [pref] = await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
			const zone = pref?.time_zone ?? await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
			const due = calendar(zone).at(date, "12:00");
			await rows`insert into tasks(user_id,title,status,priority,due_at,created_at,updated_at)
				values(${user.id},${title},'todo','low',${due},1,1)`;
			await page.reload();
			for (let i = 0; i < 3; i++) await button("Next").click();
			await expect(button("Open daily page")).toBeVisible();
			await expect(page.getByRole("heading", { name: "Tasks for this day" })).toBeVisible();
			const box = page.getByRole("checkbox", { name: title });
			await box.click();
			await expect.poll(async () => (await rows`select status from tasks where user_id=${user.id} and title=${title}`)[0].status).toBe("done");
			await button("Open daily page").click();
			await expect(button("Save page")).toBeEnabled();
			await expect(box).toBeChecked();
		},
	},
	...["copy", "cut"].map((action): AreaStep => ({
		name: "Checklist selection " + action,
		async run(area) {
			const { page, flow, rows, user } = area;
			const body = "- [x] oat milk\n- [ ] item\n- [ ] last\n\nText\n\n* bullet\n";
			const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},${"Select " + action},${body},1,1) returning id`;
			await flow("notes/" + note.id);
			const editor = page.locator(".milkdown .ProseMirror");
			const lines = editor.locator("p");
			const press = (key: string) => page.keyboard.press(key);
			const source = lines.first();
			await source.click();
			await press("End");
			const point = await source.evaluate(el => {
				const range = document.createRange();
				range.setStart(el.firstChild!, 5);
				range.setEnd(el.firstChild!, 7);
				const rect = range.getBoundingClientRect();
				return [rect.x + rect.width / 2, rect.y + rect.height / 2];
			});
			await page.mouse.dblclick(point[0], point[1]);
			expect(await page.evaluate(() => getSelection()?.toString())).toBe("milk");
			const transfer = () => press(action === "copy" ? "Control+c" : "Control+x");
			await transfer();
			await lines.nth(1).click();
			await press("End");
			await press("Control+v");
			await expect(lines.nth(1)).toHaveText("itemmilk");
			await expect(editor.locator("ul")).toHaveCount(2);
			await source.click({ position: { x: 8, y: 8 } });
			await press("Home");
			await expect.poll(() => source.evaluate(el => {
				const selection = getSelection();
				return selection?.anchorNode === el.firstChild && selection.anchorOffset === 0;
			})).toBe(true);
			for (let i = 0; i < 2; i++) await press("Shift+ArrowRight");
			await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe("oa");
			await transfer();
			for (const [index, offset] of [[1,0],[1,4],[2,4],[3,2],[4,3],[0,1]]) {
				await lines.nth(index).click();
				await press("Home");
				for (let i = 0; i < offset; i++) await press("ArrowRight");
				await press("Control+v");
			}
			const expected = [action === "copy" ? "ooaat milk" : "toa", "oaitoaemmilk", "lastoa", "Teoaxt", "buloalet"];
			await expect(lines).toHaveText(expected);
			await save(area);
			await page.reload();
			await expect(lines).toHaveText(expected);
			await expect(editor.locator("ul")).toHaveCount(2);
			for (const count of [2,1]) {
				await lines.nth(1).click();
				await press("Home");
				if (count === 2) await press("Shift+ArrowDown");
				await press("Shift+End");
				await transfer();
				await source.click();
				await press("End");
				await press("Control+v");
				if (count === 2) {
					await expect(lines.nth(1)).toHaveText(expected[1]);
					await expect(lines.nth(2)).toHaveText(expected[2]);
				} else {
					await expect(source).toHaveText((action === "copy" ? "ooaat milk" : "toa ") + expected[1]);
					await expect(lines.nth(1)).toHaveText(action === "copy" ? expected[1] : "");
				}
				const snapshot = await lines.allTextContents();
				const ticks = () => editor.locator("li input").evaluateAll(nodes => nodes.map(n => (n as HTMLInputElement).checked));
				const checks = await ticks();
				await save(area);
				await page.reload();
				await expect(lines).toHaveText(snapshot);
				expect(await ticks()).toEqual(checks);
			}
		},
	})),
	{
		name: "Day editor sync",
		async run(area) {
			const { page, flow, rows, user, button, width } = area;
			const title = "Day sync " + width;
			await flow("daily-note");
			await expect(button("Save page")).toBeEnabled();
			await write(page.getByLabel("Inline task", { exact: true }), title);
			await button("Insert").click();
			await save(area);
			const boxes = page.getByRole("checkbox", { name: title, exact: true });
			await expect(boxes).toHaveCount(2);
			const read = () => rows`select t.id,t.status,n.body from tasks t join page_tasks p on t.id=p.task_id
				join notes n on n.id=p.note_id where t.user_id=${user.id} and t.title=${title}`;
			const [first] = await read();
			async function verify(checked: boolean) {
				await expect.poll(async () => (await read()).map(t => [t.id,t.status])).toEqual([[first.id, checked ? "done" : "todo"]]);
				await expect(boxes.first()).toBeChecked({ checked });
				await expect(boxes.last()).toBeChecked({ checked });
			}
			await boxes.first().click();
			await verify(true);
			await expect(page.locator("[data-page-draft]")).toHaveCount(0);
			const editor = page.locator(".milkdown .ProseMirror");
			await button("Text block").click();
			await page.keyboard.type("keep words", {delay: 30});
			await page.keyboard.press("ArrowLeft");
			await boxes.first().click();
			await expect(editor).toBeFocused();
			await verify(false);
			await editor.focus();
			// The editor puts typing within half a second into one undo step: X must be a step of its own, also on a fast machine.
			await page.waitForTimeout(600);
			await page.keyboard.type("X", {delay: 30});
			await expect(editor).toContainText("keep wordXs");
			await expect(editor).toBeFocused();
			await page.keyboard.press("Control+z");
			await expect(editor).toContainText("keep words");
			// Type without refocusing or waiting for the tick response.
			await boxes.first().click();
			await page.keyboard.type("Y", {delay: 30});
			await verify(true);
			await expect(editor).toContainText("keep wordYs");
			await page.keyboard.press("Control+z");
			await expect(editor).toContainText("keep words");
			await boxes.last().click();
			await page.keyboard.type("Z", {delay: 30});
			await verify(false);
			await expect(editor).toContainText("keep wordZs");
			await page.keyboard.press("Control+z");
			await expect(editor).toContainText("keep words");
			await save(area);
			expect((await read())[0].body).toContain("keep words");
			await editor.getByText("keep words").click();
			await page.keyboard.press("End");
			await page.keyboard.type(" across tabs", {delay: 30});
			const focus = await page.context().newCDPSession(page);
			await focus.send("Emulation.setFocusEmulationEnabled", { enabled: false });
			const other = await page.context().newPage();
			try {
				await other.goto(new URL("/tasks", page.url()).href);
				await circle(other, title).click();
				await expect.poll(async () => (await read())[0].status).toBe("done");
				await expect(circle(other, title)).toBeChecked();
				await page.bringToFront();
				await verify(true);
				await expect(editor).toContainText("keep words across tabs");
				await save(area);
			} finally { await other.close(); await focus.detach(); }
			await page.reload();
			await verify(true);
			expect((await read())[0].body).toContain("keep words across tabs");
			await boxes.first().click();
			await verify(false);
			await editor.getByText("keep words across tabs").click();
			await page.keyboard.press("End");
			await page.keyboard.type(" in draft", {delay: 30});
			await expect(page.locator("[data-page-draft]")).toBeVisible();
			page.once("dialog", dialog => dialog.accept());
			await flow("tasks");
			await circle(page, title).click();
			await expect.poll(async () => (await read())[0].status).toBe("done");
			await flow("daily-note");
			await expect(page.getByRole("heading", { name: "Tasks for this day" })).toBeVisible();
			await button("Continue editing my draft").click();
			await verify(true);
			await save(area);
			await page.reload();
			await verify(true);
			expect((await read())[0].body).toContain("keep words across tabs in draft");
		},
	},
	...["undo", "same", "move", "copy", "standing"].map((kind): AreaStep => ({
		name: "Row " + kind,
		async run(area) {
			const { flow, rows, user, page, width } = area;
			const title = "Linked " + kind + width;
			const block = newTaskBlock(title);
			const body = "Here\n\nHello\n\n" + tempoFence(block) + "\nTail\n";
			const [a,b] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},${title},${body},1,1),(${user.id},'Destination','There',1,1) returning id`;
			const read = async () => Array.from(await rows`select t.id,p.note_id,p.block_id from tasks t left join page_tasks p on p.task_id=t.id
				where t.user_id=${user.id} and t.title=${title} order by t.created_at`);
			await flow("notes/" + a.id);
			const editor = page.locator(".milkdown .ProseMirror");
			await editor.waitFor();
			await save(area);
			const [first] = await read();
			expect(first.block_id).toBe(block.id);
			await editor.getByText("Hello").click();
			const press = (key: string) => page.keyboard.press(key);
			await press("Home");
			await press("Control+Shift+End");
			await press(kind === "copy" ? "Control+c" : "Control+x");
			if (kind !== "copy") {
				await expect(editor.locator(".page-tempo")).toHaveCount(0);
				await save(area);
				expect((await read()).map(t => t.id)).toEqual([first.id]);
			}
			if (kind === "standing") {
				await editor.locator("p").first().click();
				await press("Control+z");
				await save(area);
				expect(await read()).toEqual([first]);
			}
			if (kind === "move" || kind === "copy" || kind === "standing") await flow("notes/" + b.id);
			await editor.locator("p").first().click();
			await press("End");
			await press(kind === "undo" ? "Control+z" : "Control+v");
			await expect(editor.locator(".page-tempo")).toHaveText(title);
			await save(area);
			await page.reload();
			await expect(editor.locator(".page-tempo")).toHaveText(title);
			const result = await read();
			if (kind === "copy" || kind === "standing") {
				expect(result).toHaveLength(2);
				expect(result[0]).toEqual(first);
				expect(result[1].block_id).not.toBe(block.id);
				expect(result[1].note_id).toBe(b.id);
			} else expect(result).toEqual([{...first, note_id: kind === "move" ? b.id : a.id}]);
		},
	})),

	...["web", "Preview", "handle", "header", "different header", "drag template", "drag damaged", "drag header"].map((name): AreaStep => ({
		name: "Keep " + name,
		async run(area) {
			const { page, flow, rows, user, button, width } = area;
			const title = "Keep " + name + width;
			const atom = name === "drag template" ? template : name === "drag damaged" ? tempoFence(call).replace("later", "invalid") : header;
			const body = name === "web" ? "" : name.startsWith("drag")
				? "- [ ] item\n\nHello\n\n" + atom + "\nTail\n"
				: name.includes("header") ? header + "\n" + original : original;
			const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},${title},${body},1,1) returning id`;
			const read = async () => (await rows`select body from notes where user_id=${user.id} and id=${note.id}`)[0].body as string;
			await flow("notes/" + note.id);
			const editor = page.locator(".milkdown .ProseMirror");
			const press = (key: string) => page.keyboard.press(key);
			await editor.waitFor();
			await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
			if (name === "Preview" || name === "web") {
				if (name === "Preview") {
					await button("Preview").click();
					await page.locator(".prose").first().evaluate(node => {
						const range = document.createRange();
						range.selectNodeContents(node.parentElement!);
						window.getSelection()!.removeAllRanges();
						window.getSelection()!.addRange(range);
					});
					await press("Control+c");
					await button("Edit").click();
				} else {
					await page.evaluate(async () => {
						const html = '<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" checked disabled> tea</li><li><label><input type="checkbox"> milk</label></li></ul>';
						await navigator.clipboard.write([new ClipboardItem({
							"text/plain": new Blob(["tea\nmilk"], {type: "text/plain"}),
							"text/html": new Blob([html], {type: "text/html"}),
						})]);
					});
				}
				expect(await page.evaluate(async () => (await navigator.clipboard.read())[0].types)).toContain("text/html");
				// At phone width the editor centre is the task's clickable label.
				await editor.locator("p").first().click();
				await press("Control+a");
				await press("Control+v");
				await expect(page.locator("[data-page-draft]")).toBeVisible();
			} else if (name.startsWith("drag")) {
				await editor.getByText("Hello").click();
				await press("Home");
				await press("Control+Shift+End");
				await editor.scrollIntoViewIfNeeded();
				const from = (await editor.getByText("Hello").boundingBox())!;
				const to = (await editor.getByText("item").boundingBox())!;
				await page.mouse.move(from.x + 10, from.y + 18);
				await page.mouse.down();
				await page.mouse.move(from.x + 22, from.y + 18, { steps: 5 });
				await page.mouse.move(to.x + 55, to.y + 18, { steps: 15 });
				await page.mouse.up();
				await expect(page.locator(".page-drop-notice")).toBeVisible();
			} else if (name === "handle") {
				await button("Move block 3").dragTo(editor.locator("li p"));
				await expect(editor.locator(":scope > .page-tempo + ul")).toHaveCount(1);
			} else {
				await page.getByText("Markdown source", { exact: true }).click();
				await page.getByLabel("Edit the whole page").click();
				await press("Control+a");
				await press("Control+c");
				if (name === "different header") await page.evaluate(async () =>
					navigator.clipboard.writeText((await navigator.clipboard.readText()).replace("plain", "weekly")));
				await press("Control+End");
				await press("Enter");
				await press("Control+v");
			}
			await save(area);
			const saved = await read();
			await page.reload();
			await editor.waitFor();
			if (name.startsWith("drag")) expect(saved).toBe(body);
			else if (name === "web") {
				await expect(editor.locator("li p")).toHaveText(["tea", "milk"]);
				await expect(editor.locator("li input").first()).toBeChecked();
				await expect(editor.locator("li input").last()).not.toBeChecked();
			} else {
				await expect(editor.locator(":scope > .page-tempo input")).toHaveCount(name.includes("header") ? 2 : 1);
				await expect(editor.locator("li input").first()).toBeChecked();
				if (name === "Preview") {
					expect(saved).not.toContain(call.id);
					await expect(editor.getByRole("checkbox", { name: "Call" })).not.toBeChecked();
					await expect(editor.locator("p")).toHaveText(["Hello", "tea", "Tail"]);
				}
				if (name === "handle") await expect(editor.locator(":scope > .page-tempo + ul")).toHaveCount(1);
				if (name.includes("header")) {
					expect(saved.startsWith(header)).toBe(true);
					expect(saved.match(/Hello/g)).toHaveLength(2);
					if (name === "different header") await expect(editor).toContainText("weekly");
					else expect(saved.match(/page-meta/g)).toHaveLength(1);
				}
			}
			await save(area);
			expect(await read()).toBe(saved);
		},
	})),
	{
		name: "One task",
		async run(area) {
			const { flow, rows, user, page, button, width } = area;
			const title = "One shared task " + width;
			await flow("notes/new");
			await write(page.locator("input[name=title]"), "Shared " + width);
			await button("Start blank").click();
			await write(page.getByLabel("Inline task", { exact: true }), title);
			await button("Insert").click();
			await save(area);
			const path = new URL(page.url()).pathname.slice(1);
			const places = [path, "tasks", "daily-note"];
			const read = () => rows`select id,status from tasks where user_id=${user.id} and title=${title}`;
			const first = await read();
			expect(first).toHaveLength(1);
			const box = page.getByRole("checkbox", { name: title, exact: true });
			// On Tasks the new look keeps finished tasks folded away.
			const seen = async (place: string) => {
				if (!look || place !== "tasks") return box;
				const one = circle(page, title);
				if (!await one.isVisible()) await page.getByText(/^Completed/).first().click();
				return one;
			};
			for (const place of places) for (const checked of [true, false]) {
				await flow(place);
				await (await seen(place)).click();
				await expect.poll(async () => Array.from(await read())).toEqual([{id: first[0].id, status: checked ? "done" : "todo"}]);
				await page.reload();
				// The daily list is read separately after the note loads.
				if (look && place === "tasks") await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
				const again = await seen(place);
				await again.waitFor({ state: "visible" });
				await expect(again).toBeChecked({ checked });
				for (const other of places.filter(p => p !== place)) {
					await flow(other);
					await expect(await seen(other)).toBeChecked({ checked });
				}
			}
		},
	},
	{
		name: "Return to list",
		async run({ flow, page, rows, user, width }) {
			const prefix = "Browse " + width;
			await rows`insert into notes(user_id,title,body,created_at,updated_at)
				select ${user.id}, ${prefix}::text || ' ' || i, repeat('Reading ',case when i=11 then 500 else 1 end), i, i from generate_series(1,30) i`;
			await flow("notes");
			const filter = page.getByLabel("Search pages");
			await write(filter, prefix);
			const row = page.locator(".note-row").nth(19);
			const peek = row.getByRole("button", { name: /^Preview/ });
			const session = await page.context().newCDPSession(page);
			async function tap(target: typeof peek) {
				const box = (await target.boundingBox())!;
				await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{x: box.x + box.width/2, y: box.y + box.height/2}] });
				await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
			}
			for (const mode of ["mouse", "keyboard", "touch", "back", "double", 0, 80, 150]) {
				await row.evaluate(el => el.scrollIntoView({block: "center"}));
				await peek.focus();
				const top = async () => (await row.boundingBox())!.y;
				const at = await top();
				if (mode === "touch") await tap(peek);
				else if (mode === "keyboard") await page.keyboard.press("Enter");
				else await peek.click();
				const dialog = page.getByRole("dialog");
				await expect(dialog).toContainText("Reading");
				const close = dialog.getByRole("button", {name: "Close"});
				if (mode === "back") {
					const prose = dialog.locator(".prose").last();
					expect(await prose.evaluate(el => el.scrollHeight > window.innerHeight)).toBe(true);
					await prose.evaluate(el => el.scrollIntoView({ block: "end" }));
					await expect(close).toBeInViewport();
					await page.goBack();
				} else if (mode === "touch") await tap(close);
				else if (mode === "keyboard") await page.keyboard.press("Escape");
				else if (mode === "double") await close.dblclick();
				else if (typeof mode === "number") {
					const box = (await close.boundingBox())!;
					const click = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
					await click();
					if (mode) await page.waitForTimeout(mode);
					await click();
				} else await close.click();
				await expect(dialog).toHaveCount(0);
				await expect(peek).toBeFocused();
				await expect(filter).toHaveValue(prefix);
				expect(await top()).toBe(at);
			}
			await session.detach();
		},
	},
];

export const steps: AreaStep[] = [
	{
		name: "two devices",
		async run({ page, signedInTab, user, rows, flow, button, width }) {
			const [{ id }] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},'Two endings','Opening',1,1) returning id`;
			const desktop = await signedInTab();
			const read = async () => (await rows`select body from notes where id=${id}`)[0].body;
			try {
				await flow("notes/" + id);
				await desktop.goto(page.url());
				for (const tab of [page, desktop]) {
					const editor = tab.locator(".milkdown .ProseMirror");
					await expect(editor).toContainText("Opening");
					if (tab === page) await page.context().setOffline(true);
					await editor.click();
					await tab.keyboard.press("Control+End");
					await tab.keyboard.type(tab === page ? " phone" : " computer");
					const draft = tab.locator("[data-page-draft]");
					await expect(draft).toBeVisible();
					await expect(draft).toHaveText("Kept in this tab, not sent yet");
				}
				await desktop.getByRole("button", { name: "Save page" }).click();
				await expect.poll(read).toContain("computer");
				await page.context().setOffline(false);
				await button("Save page").click();
				await expect(page.locator(".content > fieldset[aria-busy=false]")).toBeVisible();
				expect(await read()).toContain("computer");
				await expect(button("Keep both")).toBeVisible();
				page.once("dialog", dialog => dialog.accept());
				await page.reload();
				await expect(button("Keep both")).toBeVisible();
				await page.screenshot({path: "playwright-report/choice-" + width + ".png", fullPage:true});
				await button("Keep both").press("Enter");
				await expect.poll(read).toMatch(/Opening computer\s+---\s+Opening phone/);
			} finally {
				await page.context().setOffline(false);
				await desktop.context().close();
			}
		},
	},
	{
		name: "Template retry after commit",
		async run({ flow, rows, user, page, button, width }) {
			const title = "Retry template " + width;
			const body = tempoFence(newTaskBlock(title));
			const [template] = await rows`insert into templates(user_id,name,period_type,body,created_at,updated_at)
				values(${user.id},${title},'none',${body},1,1) returning id`;
			const path = "templates/run/" + template.id;
			const read = () => rows`select n.id, p.task_id from notes n left join page_tasks p on n.id=p.note_id
				where n.user_id=${user.id} and n.title=${title}`;
			const tasks = () => rows`select id from tasks where user_id=${user.id} and title=${title}`;
			await flow(path);
			let sent;
			await page.route("**/api/flow/pages", async route => {
				sent = route.request().postDataJSON();
				await route.fetch({ headers: { ...route.request().headers(), "accept-encoding": "identity" } });
				await route.abort();
			}, { times: 1 });
			await button("Create page").click();
			await page.getByText(/complete this request. Please retry/).waitFor();
			const first = await read();
			expect(first).toHaveLength(1);
			expect(Array.from(await tasks())).toEqual([{ id: first[0].task_id }]);
			await expect(page.getByLabel("Page title", { exact: true })).not.toBeEditable();
			await expect(page.getByText(/Retrying uses the original title and date/)).toBeVisible();
			const retry = page.waitForRequest(r => r.url().endsWith("/api/flow/pages"));
			await button("Create page").click();
			await page.locator(".milkdown .page-tempo").waitFor();
			expect(await read()).toEqual(first);
			expect(Array.from(await tasks())).toEqual([{ id: first[0].task_id }]);
			expect((await retry).postDataJSON()).toEqual(sent);
			await flow(path);
			await button("Create page").dblclick();
			await page.locator(".milkdown .page-tempo").waitFor();
			expect(await read()).toHaveLength(2);
			expect(await tasks()).toHaveLength(2);
		},
	},
	{
		name: "First weekly task",
		async run(area) {
			const { flow, rows, user, page, button, width } = area;
			const title = "Weekly draft " + width;
			await flow("week");
			await button("Next").click();
			await write(page.getByLabel("Inline task", { exact: true }), title);
			await button("Insert").click();
			await save(area);
			const read = () => rows`select id, due_on::text as day from tasks where user_id=${user.id} and title=${title}`;
			const first = await read();
			expect(first).toHaveLength(1);
			const [pref] = await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
			const zone = pref?.time_zone ?? await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
			expect(first[0].day).toBe(calendar(zone).date(Date.now()));
			await save(area);
			expect(await read()).toEqual(first);
			await flow("tasks");
			await expect(circle(page, title)).toHaveCount(1);
		},
	},
	{
		name: "Checklist at item end",
		async run(area) {
			const { flow, rows, user, page } = area;
			const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},'Checklist paste','- [ ] item',1,1) returning id`;
			await flow("notes/" + note.id);
			const editor = page.locator(".milkdown .ProseMirror");
			await editor.getByText("item").click();
			await page.keyboard.press("End");
			await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
			await page.evaluate(async () => {
				const html = '<ul><li role="checkbox" aria-checked="true">tea</li><li><input type="checkbox">milk</li></ul><div><label><input type="checkbox" checked>toast</label></div>';
				await navigator.clipboard.write([new ClipboardItem({"text/html": new Blob([html], {type: "text/html"})})]);
			});
			await page.keyboard.press("Control+v");
			await expect(editor.locator("li p")).toHaveText(["item", "tea", "milk", "toast"]);
			await save(area);
			await page.reload();
			await expect(editor.locator("li p")).toHaveText(["item", "tea", "milk", "toast"]);
			for (const [i, checked] of [false,true,false,true].entries())
				await expect(editor.locator("li input").nth(i)).toBeChecked({ checked });
		},
	},
	{
		name: "Template task",
		async run({ flow, rows, user, page, button, width }) {
			const title = "Fresh template " + width;
			const body = tempoFence(newTaskBlock(title));
			await rows`insert into templates(user_id,name,period_type,body,created_at,updated_at)
				values(${user.id},${title},'none',${body},1,1)`;
			await flow("notes/new");
			await page.locator(".template-tile .tile-title").getByText(title).click();
			await button("Create page").click();
			await page.locator(".milkdown .page-tempo").waitFor();
			expect(await rows`select t.id from tasks t join page_tasks p on t.id=p.task_id
				join notes n on n.id=p.note_id where n.user_id=${user.id} and n.title=${title} and t.title=${title}`).toHaveLength(1);
		},
	},

	...keepSteps,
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
			await write(page.locator("input[name=title]"), "Typing " + width, 30);
			await button("Start blank").click();
			const editor = page.locator(".milkdown .ProseMirror");
			await editor.click();
			for (const key of ["Hello there", "Enter", "Second line", "Enter", "- [ ] milk and eggs",
				"Enter", "bread", "Enter", "Backspace", fence, "Enter", "ab", "Enter", fence,
				"ArrowUp", "Home", "ArrowRight", "Enter", "c"]) {
				if (["Enter", "Backspace", "ArrowUp", "Home", "ArrowRight"].includes(key))
					await page.keyboard.press(key);
				else await page.keyboard.type(key, { delay: 30 });
			}
			await expect(editor.locator("pre code")).toHaveText("a\ncb");
			await page.keyboard.press("Control+End");
			await page.keyboard.press("Enter");
			await page.keyboard.type("* [ ] tea", { delay: 30 });
			await expect(editor.locator("p")).toHaveText(["Hello there", "Second line", "milk and eggs", "bread", "", "tea"]);
			await expect(page.locator(".page-grip")).toHaveCount(7);
			await expect(editor.getByRole("checkbox")).toHaveCount(3);
			await button("Save page").click();
			await expect(page.locator("[data-page-draft]")).toHaveCount(0);
		},
	},
	{
		name: "tempo block",
		needs: ["typing"],
		async run({ page, button }) {
			await write(page.getByLabel("Inline task", { exact: true }), "Call", 30);
			await button("Insert").click();
			await expect(page.getByRole("checkbox", { name: "tea" })).toBeVisible();
			await button("Save page").click();
			await expect(page.locator("[data-page-draft]")).toHaveCount(0);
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
				await write(page.locator("input[name=title]"), title + " " + width);
				await button("Start blank").click();
				await button("Save page").waitFor();
			}
			await write(page.locator(".milkdown .ProseMirror"), "Pick seeds");
			await button("Checklist").click();
			await page.keyboard.type("Water herbs");
			await page.getByRole("checkbox", { name: "Water herbs" }).check();
			await button("Move block 2").dragTo(button("Move block 1"));
			await page.getByLabel("Link a page").click();
			await page.getByRole("option", { name: "Garden " + width, exact: true }).click();
			await button("Save page").click();
			await expect(page.locator("[data-page-draft]")).toHaveCount(0);
			await page.reload();
			await expect(
				page.getByRole("checkbox", { name: "Water herbs" }),
			).toBeChecked();
			await expect(
				page.locator(".ProseMirror > :first-child li p"),
			).toHaveText("Water herbs");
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
		async run({ flow, page, button, width, api }) {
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
			await button("Remove").click();
			await button("Undo").click();
			await expect.poll(async () => (await api("pages", "links", { noteId })).data?.back).toEqual(result.data.back);
			await flow("notes/" + noteId);
			await button("Planting " + width).waitFor();
		},
	},
	{
		name: "proposal",
		needs: ["backlinks"],
		async run({ page, button, width, rows, user }) {
			await button("Planting " + width).click();
			await write(page.getByLabel("Ask the coach"), "Replace the page with a garden heading and one step to label the pots");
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
		name: "mixed Markdown",
		async run(area) {
			const { flow, page, button, width, rows, user } = area;
			await flow("notes/new");
			const title = "Mixed " + width;
			await write(page.locator("input[name=title]"), title);
			await button("Start blank").click();
			const editor = page.locator(".milkdown .ProseMirror");
			await editor.click();
			for (const key of ["## Day", "Enter", "- seeds", "Enter", "Enter", "* [ ] tea", "Enter", "Enter", ...code]) {
				if (key === "Enter") await page.keyboard.press(key);
				else await page.keyboard.type(key);
			}
			await page.getByLabel("Link a page").click();
			await page.getByRole("option", { name: "Garden " + width, exact: true }).click();
			await write(page.getByLabel("Inline task", { exact: true }), "Call");
			await button("Insert").click();
			await expect(editor.getByRole("checkbox", { name: "Call" })).toBeVisible();
			const read = async () => {
				const [note] = await rows`select body from notes where user_id=${user.id} and title=${title}`;
				return note.body;
			};
			await save(area);
			const original = await read();
			expect(original).toMatch(/## Day\s+[-*] seeds\s+[-*] \[ \] tea\s+```js\ncode\n```\s+\[Garden \d+\]\(\/notes\/[^)]+\)\s+```json tempo/);
			await page.reload();
			await expect(editor.locator("h2")).toHaveText("Day");
			await expect(editor.locator("li")).toHaveCount(2);
			await expect(editor.locator("pre")).toHaveText("code");
			await expect(editor.locator("a")).toHaveText("Garden " + width);
			await expect(editor.getByRole("checkbox")).toHaveCount(2);
			await save(area);
			expect(await read()).toBe(original);

		},
	},
	{
		name: "legacy Markdown",
		needs: ["mixed Markdown"],
		async run(area) {
			const { flow, page, button, width, rows, user } = area;
			const [mixed] = await rows`select body from notes where user_id=${user.id} and title=${"Mixed " + width}`;
			const original = String(mixed.body);
			const title = "Legacy " + width;
			await flow("notes/new");
			await write(page.locator("input[name=title]"), title, 30);
			await button("Start blank").click();
			const editor = page.locator(".milkdown .ProseMirror");
			await editor.waitFor();
			const read = async () => {
				const [note] = await rows`select body from notes where user_id=${user.id} and title=${title}`;
				return note.body;
			};
			// A wave 1 document has single line separators around the task.
			const legacy = "Hello\n\n* [ ] tea\n" + original.slice(original.indexOf("```json tempo")).trimEnd() + "\n\n";
			await rows`update notes set body=${legacy} where user_id=${user.id} and title=${title}`;
			await page.reload();
			await expect(editor.getByRole("checkbox", { name: "tea" })).toBeVisible();
			await expect(editor.getByRole("checkbox", { name: "Call" })).toBeVisible();
			await save(area);
			expect(await read()).toBe(legacy);
			await editor.locator("li p").click();
			await page.keyboard.press("End");
			await page.keyboard.press("Enter");
			await page.keyboard.type("milk", { delay: 30 });
			await save(area);
			await page.reload();
			for (const name of ["tea", "milk", "Call"]) {
				await expect(editor.getByRole("checkbox", { name })).toBeVisible();
			}
			const call = editor.getByRole("checkbox", { name: "Call" });
			await call.click();
			await expect(call).toBeChecked();
			await page.reload();
			await expect(call).toBeChecked();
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
			await write(page.getByLabel("Search pages"), title, 30);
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
	{
		name: "Oversize draft",
		async run({ flow, rows, user, page, button }) {
			const body = "a".repeat(270000) + "\n" + tempoFence(newTaskBlock("Long note"));
			const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},'Long note',${body},1,1) returning id`;
			await flow("notes/" + note.id);
			await page.getByText("Markdown source", { exact: true }).click();
			const source = page.getByLabel("Edit the whole page");
			await source.focus();
			await page.keyboard.press("Control+Home");
			await page.keyboard.type("Keep", { delay: 30 });
			await button("Save page").click();
			await expect(page.getByText(/^This page is too long to save in one go/)).toBeVisible();
			expect(await source.inputValue()).toBe("Keep" + body);
			expect((await rows`select body from notes where id=${note.id}`)[0].body).toBe(body);
			page.once("dialog", dialog => dialog.accept());
			await page.reload();
			await expect(source).toHaveValue("Keep" + body);
			// Return this one fixture to its saved text after proving reload.
			// Other areas in the same tab check for outstanding drafts.
			if (!(await source.isVisible())) await page.getByText("Markdown source", { exact: true }).click();
			await source.fill(body);
			await expect(page.locator("[data-page-draft]")).toHaveCount(0);
		},
	},
	{
		name: "Daily note follows Tomorrow from Today and keeps the original deadline",
		async run({ page, width, button, flow, rows, user }) {
			await flow("daily-note");
			const today = await page.locator(".period-nav bdi").innerText();
			const [pref] = await rows`select time_zone from user_preferences where user_id=${user.id} and deleted_at is null`;
			const zone = pref?.time_zone ?? await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
			const due = calendar(zone).at(shift(today, -1), "12:00");
			const title = "Move the easel " + width, anchor = "Leave the brushes " + width;
			await rows`insert into tasks(user_id,title,status,priority,due_at,created_at,updated_at)
				values(${user.id},${title},'todo','medium',${due},1,1),(${user.id},${anchor},'todo','medium',${due},2,2)`;
			await flow("today");
			await button("Left over from before").click();
			const line = page.locator(".day-later li").filter({ hasText: title });
			if (look) await more(page, title, "Tomorrow");
			else {
				await line.getByRole("button", { name: "Tomorrow" }).click();
				await expect(line).toHaveCount(0);
			}
			const planned = () => rows`select do_on::text as day,due_at from tasks where user_id=${user.id} and title=${title}`;
			await expect.poll(async () => (await planned())[0].day).toBe(shift(today, 1));
			const [saved] = await planned();
			expect(saved.day).toBe(shift(today, 1));
			expect(Number(saved.due_at)).toBe(due);
			await flow("daily-note");
			await expect(button("Save page")).toBeEnabled();
			await button("Next").click();
			const task = page.locator("div.row").filter({ has: page.getByRole("checkbox", { name: title, exact: true }) });
			await expect(task).toContainText("by yesterday");
			await button("Previous").click();
			await button("Previous").click();
			await expect(page.getByRole("checkbox", { name: anchor })).toBeVisible();
			await expect(task).toHaveCount(0);
		},
	},
];

steps.push({
	name: "edit history follows a saved page into Private",
	async run({ rows, user, other, flow, button, page, api }) {
		const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
			values(${user.id},'Silver maple','Winterleaf',1,1) returning id`;
		await rows`update notes set title='Spring maple',body='Summerleaf' where id=${note.id}`;
		const [version] = await rows`select id::text from edit_versions where item=${note.id} and kind='notes'`;
		await flow("notes");
		await page.getByText("Edit history", { exact: true }).click();
		await expect(page.getByText("Winterleaf", { exact: true })).toBeVisible();

		const copy = await page.context().newPage();
		await copy.goto(new URL("/settings/privacy", page.url()).href);
		await copy.getByLabel("Include my journal, past edits and memories").check();
		const download = async () => {
			const [file] = await Promise.all([
				copy.waitForEvent("download"),
				copy.getByRole("button", { name: "Download my things" }).click(),
			]);
			return Bun.file(await file.path()).text();
		};
		expect(await download()).toContain("Summerleaf");
		const open = async () => {
			await flow("tracking");
			await button("Private pages and log").click();
		};
		await open();
		await page.getByText("Make a saved page or journal entry private").click();
		await button("Show saved pages").click();
		const key = "tempo:page:" + user.id + ":page:" + note.id;
		const draft = JSON.stringify({ title: "Spring maple", body: "My ending", inline: "",
			base: { title: "Spring maple", body: "Summerleaf" } });
		await page.evaluate(([key, draft]) => localStorage.setItem(key, draft), [key, draft]);
		await button("Make private · Spring maple").click();
		await expect(page.getByText("Save the draft on that page first.")).toBeVisible();
		expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(draft);
		await page.evaluate(key => localStorage.removeItem(key), key);
		await button("Make private · Spring maple").click();
		await expect(page.getByText("Moved to Private.")).toBeVisible();
		await flow("notes");
		const loaded = page.waitForResponse(r => r.url().endsWith("/api/flow/pages") && r.request().postDataJSON()?.op === "versions");
		await page.getByText("Edit history", { exact: true }).click();
		expect((await loaded).ok()).toBe(true);
		const history = await api("pages", "versions");
		expect(history.status).toBe(200);
		expect(JSON.stringify(history.data)).not.toContain("Winterleaf");
		await expect(page.getByText("Winterleaf", { exact: true })).toHaveCount(0);
		expect((await api("pages", "restore_version", { id: version.id })).status).toBe(404);
		const [second] = await rows`select flow_pages(${other.id},'restore_version',
			jsonb_build_object('id',${version.id}::text),edit_history=>true) as result`;
		expect(second.result.error).toBe("missing");
		await rows.begin(async tx => {
			await tx`select set_config('request.jwt.claim.sub',${user.id},true)`;
			const [saved] = await tx`select my_things(${user.id},'read','Pages','{"personal":true,"offset":0}') as exported,
				flow_pages(${user.id},'find','{"text":"Summerleaf"}') as found`;
			expect(Array.isArray(saved.exported.rows)).toBe(true);
			expect(saved.found.notes).toEqual([]);
			expect(JSON.stringify(saved.exported)).not.toMatch(/Winterleaf|Summerleaf/);
		});
		const token = crypto.randomUUID().replaceAll("-", "").repeat(2);
		await rows`insert into mcp_tokens(user_id,name,token_hash,prefix,created_at,updated_at)
			values(${user.id},'Maple',${token},'tmcp_abc',1,1)`;
		try {
			const [agent] = await rows`select connect_mcp(${token},'notes_list','{}') as result`;
			expect(Array.isArray(agent.result.notes)).toBe(true);
			expect(JSON.stringify(agent.result.notes)).not.toMatch(/Silver maple|Spring maple/);
		} finally {
			await rows`delete from mcp_tokens where user_id=${user.id} and token_hash=${token}`;
		}
		await copy.getByRole("button", { name: "Download again" }).click();
		await expect(copy.getByText("This copy expired. Make a new one.")).toBeVisible();
		expect(await download()).not.toMatch(/Winterleaf|Summerleaf/);
		await copy.close();
		await open();
		await page.getByRole("button", { name: /· Spring maple$/ }).click();
		await expect(page.getByLabel("My words")).toHaveValue("Summerleaf");
		await button("Erase").click();
		await button("Yes, erase").click();
		await expect(page.getByText("Erased.", { exact: true })).toBeVisible();
		expect(await rows`select id from private_pages.history where id=${note.id}`).toHaveLength(0);
		expect(await rows`select id from edit_versions where item=${note.id}`).toHaveLength(0);
	},
});

steps.push({
	name: "unsaved words follow a page into Private on another device",
	async run({ page, signedInTab, user, other, width, rows, flow, button, signBackIn }) {
		const desktop = await signedInTab();
		const original = "Saved stanza " + width;
		const pencil = "Pencil stanza " + width;
		let firstVisit = false;
		const notice = page.getByText("This page is now in Private. This device has unsaved words for it.");
		const open = async () => {
			await flow("tracking");
			await button("Private pages and log").click();
			await expect(button("New private page")).toBeEnabled();
		};
		const changeAccount = async (other: boolean) => {
			if (other) page.once("dialog", d => d.accept());
			await (await signOutButton(page)).click();
			await page.waitForURL(/\/sign-in/);
			await signBackIn(other);
			const name = page.locator(".tf input[name=name]");
			if (other && await name.isVisible()) {
				firstVisit = true;
				await name.fill("Walk");
				await button("Start my day").click();
				await page.locator("[data-screen=today] .content > fieldset").waitFor();
			}
		};
		const visible = () => page.evaluate(() => [document.body.innerText,
			...Array.from(document.querySelectorAll("textarea,input"), field => (field as HTMLInputElement).value)].join("\n"));
		try {
			for (const action of ["Add to page", "Discard draft"]) {
				const title = "Bluebird " + action;
				const [{ id }] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
					values(${user.id},${title},${original},1,1) returning id`;
				const words = pencil + " " + action;
				await flow("notes/" + id);
				await page.getByText("Markdown source", { exact: true }).click();
				if (action === "Discard draft") await page.context().setOffline(true);
				await page.getByLabel("Edit the whole page").fill(words);
				await expect(page.locator("[data-page-draft]")).toBeVisible();
				await desktop.goto(new URL("/tracking", page.url()).href);
				await desktop.getByRole("button", { name: "Private pages and log" }).click();
				await desktop.getByText("Make a saved page or journal entry private").click();
				await desktop.getByRole("button", { name: "Show saved pages" }).click();
				await desktop.getByRole("button", { name: "Make private · " + title, exact: true }).click();
				await expect(desktop.getByText("Moved to Private.")).toBeVisible();
				if (action === "Discard draft") await page.context().setOffline(false);
				else await page.evaluate(() => window.dispatchEvent(new Event("focus")));
				await expect(notice).toBeVisible();
				expect(await visible()).not.toMatch(new RegExp(pencil + "|" + original));
				page.once("dialog", d => d.accept());
				await page.reload();
				await expect(notice).toBeVisible();
				expect(await visible()).not.toMatch(new RegExp(pencil + "|" + original));
				if (action === "Add to page") {
					await changeAccount(true);
					await open();
					expect(await visible()).not.toMatch(new RegExp(pencil + "|" + original));
					await button("Cover").click();
					await changeAccount(false);
				}
				await open();
				await expect(page.getByLabel("Unsaved words")).toHaveValue(new RegExp(words));
				await button("Copy draft").click();
				await expect(page.getByText(/Copied|Text selected/)).toBeVisible();
				const saved = async () => (await rows`select body from private_pages.entries where owner_id=${user.id} and id=${id}`)[0].body;
				expect(await saved()).toBe(original);
				await button(action).click();
				if (action === "Discard draft") await button("Yes, discard").click();
				await expect(page.getByLabel("Unsaved words")).toHaveCount(0);
				expect(await saved()).toBe(action === "Discard draft" ? original : original + "\n\n" + title + "\n\n" + words);
				expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(words);
				await button("Cover").click();
			}
		} finally {
			await page.context().setOffline(false);
			await desktop.context().close();
			// The other width begins with that tester’s first visit.
			if (firstVisit) await rows`update profiles set onboarded_at = null where user_id = ${other.id}`;
		}
	},
});

async function recoveryDevice({ signedInTab, beta }: AreaWalk) {
	const tab = await signedInTab();
	tab.on("dialog", dialog => dialog.accept());
	const visit = async (path: string) => {
		await tab.goto(beta + "/" + path);
		await tab.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
	};
	const source = async () => {
		const field = tab.getByLabel("Edit the whole page");
		if (!await field.isVisible()) await tab.getByText("Markdown source", { exact: true }).click();
		return field;
	};
	const type = async (body: string) => {
		await (await source()).fill(body);
		await expect(tab.locator("[data-page-draft]")).toBeVisible();
	};
	const room = async () => {
		await visit("tracking");
		await tab.getByRole("button", { name: "Private pages and log" }).click();
		await expect(tab.getByRole("button", { name: "New private page", exact: true })).toBeEnabled();
	};
	return { tab, visit, source, type, room };
}

async function removeElsewhere({ flow, button, page }: AreaWalk, id: string) {
	await flow("notes/" + id);
	await button("Remove").click();
	await page.waitForURL(/\/notes$/);
}

steps.push({
	name: "day and page copies can be handled independently",
	async run(area) {
		const { rows, user } = area;
		const { tab, visit, type, room } = await recoveryDevice(area);
		try {
			await visit("daily-note");
			await tab.getByRole("button", { name: "Save page" }).waitFor();
			const date = await tab.locator(".period-nav bdi").innerText();
			const [{ id }] = await rows`select id from notes where user_id=${user.id}
				and page_type='daily' and date=${date} and deleted_at is null`;
			await type("Day pencil");
			await visit("notes/" + id);
			await type("Page pencil");
			await removeElsewhere(area, id);
			for (const path of ["notes/" + id, "daily-note", "tracking"]) {
				if (path === "tracking") await room();
				else await visit(path);
				const copies = tab.getByLabel(path === "tracking" ? "Unsaved words" : "Your draft", { exact: true });
				await expect(copies).toHaveCount(2);
				expect(await copies.evaluateAll(fields => fields.map(f => (f as HTMLTextAreaElement).value.split("\n").pop()).sort()))
					.toEqual(["Day pencil", "Page pencil"]);
				await expect(tab.getByText("Day view", { exact: true })).toBeVisible();
				await expect(tab.getByText("Page view", { exact: true })).toBeVisible();
			}
			await visit("notes/" + id);
			const day = tab.locator("section").filter({ has: tab.getByText("Day view", { exact: true }) }).last();
			await day.getByText("Copy draft").click();
			await expect(day.getByText(/Copied|Text selected/)).toBeVisible();
			await day.getByText("Save as a new page").click();
			await expect(tab.getByLabel("Your draft", { exact: true })).toHaveCount(1);
			await expect(tab.getByLabel("Your draft", { exact: true })).toHaveValue(/Page pencil/);
			await room();
			await expect(tab.getByLabel("Unsaved words")).toHaveValue(/Page pencil/);
			await tab.getByRole("button", { name: "Discard draft", exact: true }).click();
			await tab.getByRole("button", { name: "Yes, discard", exact: true }).click();
			await expect(tab.getByLabel("Unsaved words")).toHaveCount(0);
			expect(await rows`select id from notes where user_id=${user.id} and body like '%Day pencil%'`).toHaveLength(1);
		} finally {
			await tab.context().close();
		}
	},
});

for (const period of ["daily", "weekly"]) steps.push({
	name: "replacement " + period + " page stays separate from a removed draft",
	async run(area) {
		const { rows, user } = area;
		const { tab, visit, type, source, room } = await recoveryDevice(area);
		const path = period === "daily" ? "daily-note" : "week";
		try {
			await visit(path);
			await tab.getByRole("button", { name: "Save page" }).waitFor();
			const date = await tab.locator(".period-nav bdi").innerText();
			const make = async (body: string) => (await rows`insert into notes(user_id,title,body,page_type,period_type,date,created_at,updated_at)
				values(${user.id},${date},${body},${period},${period},${date},1,1) returning id`)[0].id;
			const [old] = await rows`select id from notes where user_id=${user.id}
				and page_type=${period} and date=${date} and deleted_at is null`;
			const id = old?.id ?? await make("Old page");
			await visit(path);
			await type("I want to kill myself");
			await removeElsewhere(area, id);
			const replacement = await make("New page");
			await visit(path);
			await expect(tab.getByRole("button", { name: "Save page" })).toBeVisible();
			await expect(tab.getByLabel("Your draft", { exact: true })).toHaveValue(/kill myself/);
			await expect(tab.getByText(/Call your local emergency number now/)).toBeVisible();
			await expect(await source()).toHaveValue("New page");
			await type("New page edited");
			await tab.getByRole("button", { name: "Save page" }).click();
			await expect(tab.locator("[data-page-draft]")).toHaveCount(0);
			expect((await rows`select body from notes where id=${replacement}`)[0].body).toBe("New page edited");
			await visit("notes/" + id);
			await expect(tab.getByText(/Call your local emergency number now/)).toBeVisible();
			if (period === "daily") {
				await tab.getByRole("button", { name: "Discard draft", exact: true }).click();
				await tab.getByRole("button", { name: "Yes, discard", exact: true }).click();
				await visit(path);
				await type("Private pencil");
				const moved = await area.api("pages", "private.move", {
					account: user.id, id: replacement, title: date, body: "New page edited", day: date,
				});
				expect(moved.status).toBe(200);
				await visit(path);
				await expect(tab.getByText(/now in Private/)).toBeVisible();
				await expect(tab.getByLabel("Your draft", { exact: true })).toHaveCount(0);
				await expect(await source()).not.toHaveValue(/Private pencil/);
				await type("New daily words");
				await tab.getByRole("button", { name: "Save page" }).click();
				await expect(tab.locator("[data-page-draft]")).toHaveCount(0);
				await room();
				await expect(tab.getByLabel("Unsaved words")).toHaveValue(/Private pencil/);
			}
		} finally {
			await tab.context().close();
		}
	},
});

steps.push({
	name: "Private shows emergency help before acting on unsaved words",
	async run(area) {
		const { rows, user, flow, button, page } = area;
		const { tab, visit, type, room } = await recoveryDevice(area);
		try {
			const [{ id }] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},'Window seat','Saved',1,1) returning id`;
			await visit("notes/" + id);
			await type("I want to kill myself");
			await flow("tracking");
			await button("Private pages and log").click();
			await page.getByText("Make a saved page or journal entry private").click();
			await button("Show saved pages").click();
			await button("Make private · Window seat").click();
			await expect(page.getByText("Moved to Private.")).toBeVisible();
			await visit("notes/" + id);
			await expect(tab.getByText(/now in Private/)).toBeVisible();
			await expect(tab.getByText(/Call your local emergency number now/)).toHaveCount(0);
			await room();
			await expect(tab.getByLabel("Unsaved words")).toHaveValue(/kill myself/);
			await expect(tab.getByRole("dialog").getByText(/Call your local emergency number now/)).toBeVisible();
		} finally {
			await tab.context().close();
		}
	},
});

steps.push({
	name: "a removed page offers different endings from two tabs",
	async run(area) {
		const { rows, user } = area;
		const { tab, visit, type } = await recoveryDevice(area);
		try {
			const [{ id }] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
				values(${user.id},'Two endings','Opening',1,1) returning id`;
			await visit("notes/" + id);
			const other = await tab.context().newPage();
			await other.goto(tab.url());
			await other.getByText("Markdown source", { exact: true }).click();
			await type("First ending");
			await other.getByLabel("Edit the whole page").fill("Second ending");
			await expect(other.locator("[data-page-draft]")).toBeVisible();
			await removeElsewhere(area, id);
			await other.close();
			await tab.bringToFront();
			await tab.evaluate(() => window.dispatchEvent(new Event("focus")));
			const drafts = tab.getByLabel("Your draft", { exact: true });
			await expect(drafts).toHaveCount(2);
			await expect(drafts.first()).toHaveValue(/First ending/);
			await expect(drafts.last()).toHaveValue(/Second ending/);
		} finally {
			await tab.context().close();
		}
	},
});
