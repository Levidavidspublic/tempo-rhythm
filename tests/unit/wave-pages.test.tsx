import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Tests of the pages area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { pagesReplies } from "../../apps/web/lib/ai/fakes/pages";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";
import { launchChrome } from "./launch-chrome";

test("pages sends its operations to its own SQL function, for the owner it was given", async () => {
	const calls: unknown[] = [];
	await pages({
		u: "owner",
		op: "anything",
		input: { id: "1" },
		db: async (name, args) => {
			calls.push([name, args]);
			return {};
		},
	});
	expect(calls).toEqual([
		["flow_pages", { u: "owner", op: "anything", a: { id: "1" } }],
	]);
	for (const key of Object.keys(pagesReplies))
		expect(key).toStartWith("tool:pages-");
});

import { checklist, markdownEdit, markdownBlocks, moveBlock, pageLink } from "../../apps/web/lib/insforge/flow/markdown";

const target = "11111111-1111-4111-8111-111111111111";
test("move keeps multiline Markdown and checked items intact", () => {
	expect(moveBlock(["First\nline", "- [x] Done", "Last"], 0, 2)).toEqual([
		"- [x] Done",
		"Last",
		"First\nline",
	]);
	expect(moveBlock(["First", "Last"], 0, -1)).toEqual(["First", "Last"]);
});

test("page links use stable IDs and escape title delimiters", () => {
	expect(pageLink(target, "One [two]")).toBe(
		"[One \\[two\\]](/notes/" + target + ")",
	);
});

test("a draft uses the owner's saved text and makes only a page proposal", async () => {
	const calls: string[] = [];
	const result = await pages({
		u: "owner",
		op: "draft",
		input: { noteId: target, ask: "Replace with a garden checklist", before: "forged" },
		db: async (name, args) => {
			calls.push(name);
			if (name === "ai_budget") return {};
			expect(args.u).toBe("owner");
			if (name === "flow_pages")
				return { note: { id: target, title: "Garden", body: "Seeds" } };
			const { items } = args.a as { items: unknown[] };
			return { proposals: items };
		},
	});
	expect(calls).toEqual(["flow_pages", "ai_budget", "flow_proposal"]);
	expect(result).toMatchObject({
		proposal: {
			kind: "page",
			payload: {
				noteId: target,
				before: "Seeds",
				after: "## Garden\n\n- [ ] Label the pots\n",
			},
		},
	});
});

test("missing page never reaches propose", async () => {
	await expect(
		pages({
			u: "owner",
			op: "draft",
			input: { noteId: target, ask: "Add labels" },
			db: async () => ({ error: "missing" }),
		}),
	).rejects.toMatchObject({ code: "missing" });
});

test("fences keep blank lines and literal checklists inside a single block", () => {
	for (const marker of ["~~~", "\x60\x60\x60"]) {
		const code = marker + "js\n\n- [ ] literal\n" + marker;
		expect(markdownBlocks("Intro\n" + code + "\n- [x] End")).toEqual([
			"Intro", code, "- [x] End",
		]);
		expect(markdownBlocks("Intro\n\n" + marker + "\n\n")).toEqual([
			"Intro", marker + "\n\n",
		]);
	}
});

test("adjacent checklist markers split outside code", () => {
	expect(markdownBlocks("- [x] First\n* [ ] Second\n- [ ] Last")).toEqual([
		"- [x] First", "* [ ] Second", "- [ ] Last",
	]);
});

test("a page link remains intact beside a checklist", () => {
	const link = pageLink(target, "One [two]");
	expect(markdownBlocks(link + "\n\n- [ ] Visit")).toEqual([link, "- [ ] Visit"]);
});

test("edited fences close locally and reuse the closing line when typed", () => {
	for (const marker of ["~~~", "```"]) {
		const value = "See\n" + marker;
		expect(markdownEdit("See\n" + marker.slice(1), value, value.length)).toEqual({
			parts: ["See", marker + "\n" + marker], index: 1, offset: 3,
		});
		const closed = marker + "js\ncode\n" + marker;
		expect(markdownEdit(closed.slice(0, -1) + "\n" + marker, closed + "\n" + marker, closed.length)).toEqual({
			parts: [closed], index: 0, offset: closed.length,
		});
	}
});

test("caret follows a split into a checklist even before existing text", () => {
	const value = "Buy\n- [ ] tea\n";
	expect(markdownEdit("Buy\n- [ ]tea\n", value, 10)).toEqual({
		parts: ["Buy", "- [ ] tea\n"], index: 1, offset: 0,
	});
	for (const bullet of ["-", "*"]) {
		expect(checklist(bullet + " [ ] tea\n")?.[2]).toBe("tea");
		expect(checklist(bullet + " [ ] tea\nmore")).toBeNull();
	}
});

import { checklistSelection, clipboardPaste, createPageEditor, pageMarkdown, pagePaste } from "../../apps/web/components/flow/editor/page-editor";
import { newTaskBlock, tempoFence } from "../../apps/web/lib/editor/markdown-model";

const task = tempoFence(newTaskBlock("Call"));
for (const [name, source] of [
	["clipboard", "## Head\n- [ ] tea\n- [x] milk\n```js\na\n\nb\n```\nTail"],
	["arithmetic", "5 * 3 * 2 = 30"],
	["identifier", "__init__"],
	["tilde fence", "~~~js\ncode\n~~~"],
	["mixed", "## Day\n\n- one\n- two\n\n* [ ] tea\n* [x] milk\n\n```js\ncode\n```\n\n" + pageLink(target, "Garden") + "\n" + task + "\n"],
	["wave one", "Hello\n\n* [ ] tea\n" + task + "\n"],
	["trailing line", "Hello\n"],
	["no trailing line", "Hello"],
	["nested tasks", "- [ ] tea\n  - [x] milk\n"],
	["literal task in code", "~~~~\n- [ ] tea\n~~~~\n"],
]) {
	test("Milkdown reads and writes exact Markdown twice: " + name, async () => {
		let body = source;
		for (let pass = 0; pass < 2; pass++) {
			const editor = await createPageEditor(body).enableView(false).create();
			try {
				body = editor.action(pageMarkdown);
				expect(body).toBe(source);
			} finally {
				await editor.destroy();
			}
		}
	});
}


type State = Parameters<typeof pagePaste>[0];
for (const [name, initial, input, expected] of [
	["identifier", "", "__init__", "__init__"],
	["check identifier", "- [ ] tea", "__init__", "__init__"],
	["check arithmetic", "- [ ] tea", "5 * 3 * 2 = 30", "5 * 3 * 2 = 30"],
	["spaces", "Hello", " big world ", " big world "],
	["check spaces", "- [ ] tea", " and milk", " and milk"],
	["only spaces", "", "    ", "    "],
]) {
	test("typed or pasted characters survive serialization: " + name, async () => {
		const editor = await createPageEditor(initial).enableView(false).create();
		try {
			editor.action(ctx => {
				const state = ctx.get<State>("editorState");
				const parse = ctx.get<(s: string) => State["doc"]>("parser");
				const serialize = ctx.get<(doc: State["doc"]) => string>("serializer");
				const pasted = name.includes("spaces");
				const tr = pasted
					? pagePaste(state, input, null, new Set(), parse)!
					: state.tr.insertText(input, state.selection.from, state.selection.$from.end());
				expect(tr.doc.textContent).toBe(expected + (pasted ? state.doc.textContent : ""));
				expect(parse(serialize(tr.doc)).textContent).toBe(tr.doc.textContent);
				expect(parse("__Important__").firstChild?.firstChild?.marks[0]?.type.name).toBe("strong");
			});
		} finally {
			await editor.destroy();
		}
	});
}

for (const [name, initial] of [
	["cut", "- [ ] item"], ["empty cut", "- [ ] "], ["copy", "- [ ] item\n\n" + task],
	["nested", "- outer\n  - item"], ["plain", task + "\nTail"], ["source", task + "\nTail"],
	["twice", task + "\nTail"], ["undo cut", task + "\nTail"],
]) {
	test("pasted task stays independent at the root: " + name, async () => {
		const editor = await createPageEditor(initial).enableView(false).create();
		try {
			editor.action(ctx => {
				let state = ctx.get<State>("editorState");
				const parse = ctx.get<(s: string) => State["doc"]>("parser");
				const serialize = ctx.get<(doc: State["doc"]) => string>("serializer");
				const payload = parse(task).firstChild!.attrs.payload;
				const cut = new Set<string>(name.includes("cut") ? [payload] : []);
				if (name === "nested") {
					const selection = state.selection.constructor as {
						near(pos: State["selection"]["$from"]): State["selection"];
					};
					state = state.apply(state.tr.setSelection(selection.near(state.doc.resolve(11))));
					expect(state.selection.$from.depth).toBe(5);
				}
				for (let i = 0; i < (name === "twice" ? 2 : 1); i++) {
					const value = "Hello\n\n" + task + "\nTail";
					const rich = ["plain", "source"].includes(name) ? null : parse(value).slice(0);
					state = state.apply(pagePaste(state, value, rich, cut, parse)!);
				}
				const saved = serialize(state.doc);
				const ids = Array.from(saved.matchAll(/"id":"(blk_\w+)"/g), m => m[1]);
				expect(ids.length).toBe(Number(initial.includes(task)) + (name === "twice" ? 2 : 1));
				expect(new Set(ids).size).toBe(ids.length);
				expect(saved.includes(payload)).toBe(initial.includes(task) || name.endsWith("cut"));
				const reloaded = parse(saved);
				expect(reloaded.children.filter(n => n.type.name === "tempo")).toHaveLength(ids.length);
				expect(serialize(reloaded)).toBe(saved);
			});
		} finally {
			await editor.destroy();
		}
	});
}

import { uniqueTaskIds, toggleBlock } from "../../apps/web/lib/insforge/flow/markdown";
import { hasTask } from "../../apps/web/components/flow/editor/page-editor";

test("save repairs every repeated task id without rewriting its neighbours", () => {
	const source = "Before\n" + task + "\n" + task.replace("Call", "Read") + task + "After";
	const saved = uniqueTaskIds(source);
	const ids = Array.from(saved.matchAll(/"id":"(blk_\w+)"/g), m => m[1]);
	expect(ids).toHaveLength(3);
	expect(new Set(ids).size).toBe(3);
	expect(saved.startsWith("Before\n" + task)).toBe(true);
	expect(saved.replace(ids[1], ids[0]).replace(ids[2], ids[0])).toBe(source);
	expect(uniqueTaskIds(saved)).toBe(saved);
	expect(toggleBlock(saved, ids[1]).split('"status":"done"')).toHaveLength(2);
});

for (const [source, kind, checks] of [
	["  - [x] tea\n  - [ ] milk", "bullet_list", [true, false]],
	["  - [x] tea", "bullet_list", [true]],
	["  ## Head", "heading", []],
	["  - a", "bullet_list", []],
	[" 1. one", "ordered_list", []],
] as const) {
	for (const initial of ["", "Before\n"]) test("indented clipboard " + initial + source, async () => {
		const editor = await createPageEditor(initial).enableView(false).create();
		try {
			editor.action(ctx => {
				const parse = ctx.get<(s: string) => State["doc"]>("parser");
				const state = ctx.get<State>("editorState");
				expect(pagePaste(state, source, null, new Set(), parse)).toBeNull();
				const block = parse(source).firstChild!;
				expect(block.type.name).toBe(kind);
				expect(block.children.map(n => n.attrs.checked).filter(v => typeof v === "boolean")).toEqual(checks);
			});
		} finally {
			await editor.destroy();
		}
	});
}

test("drag guard distinguishes task selections from ordinary text", async () => {
	const editor = await createPageEditor("").enableView(false).create();
	try {
		editor.action(ctx => {
			const parse = ctx.get<(s: string) => State["doc"]>("parser");
			expect(hasTask(parse("Hello\n\n" + task + "Tail").content)).toBe(true);
			expect(hasTask(parse("Hello").content)).toBe(false);
		});
	} finally {
		await editor.destroy();
	}
});

import { emptyPage } from "../../apps/web/lib/insforge/flow/markdown";
import { parseTempoBlocks } from "@tempo/utils";

test("doubling a page keeps one header, both paragraphs and independent tasks", () => {
	const header = emptyPage("plain");
	const page = header + "Morning\n" + task;
	const saved = uniqueTaskIds(page + page);
	expect(saved.startsWith(header)).toBe(true);
	expect(saved.match(/Morning/g)).toHaveLength(2);
	expect(saved.match(/page-meta/g)).toHaveLength(1);
	expect(parseTempoBlocks(saved).filter(p => p.kind === "valid")).toHaveLength(3);
	const other = uniqueTaskIds(page + header.replace("plain", "weekly") + "Evening");
	expect(other).toContain("weekly");
	expect(other.match(/```json/g)).toHaveLength(2);
	expect(other).toContain("Evening");
	expect(parseTempoBlocks(other).filter(p => p.kind !== "markdown")).toHaveLength(2);
	expect(uniqueTaskIds(other)).toBe(other);
});

test("selected content containing any Tempo atom cannot be dropped into a list", async () => {
	const editor = await createPageEditor("").enableView(false).create();
	try {
		editor.action(ctx => {
			const parse = ctx.get<(s: string) => State["doc"]>("parser");
			for (const source of [emptyPage("daily"), task.replace("later", "damaged"), task.replace("task", "template")])
				expect(hasTask(parse("Before\n\n" + source + "After").content)).toBe(true);
		});
	} finally {
		await editor.destroy();
	}
});

test("only validated task blocks go to the page save operation", async () => {
	const calls: unknown[] = [];
	await pages({
		u: "owner", op: "save_tasks",
		input: { noteId: target, title: "Day", before: "", body: task + task.replace("later", "invalid"), dueAt: 1, tasks: ["forged"] },
		db: async (name, args) => {
			calls.push([name, args]);
			return {};
		},
	});
	expect(calls).toHaveLength(1);
	expect(calls[0]).toMatchObject(["flow_pages", { u: "owner", a: { tasks: [{ source: task, block: newTaskFromSource() }] } }]);
	function newTaskFromSource() {
		return JSON.parse(task.split("\n")[1]);
	}
});

import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { Prose } from "../../apps/web/components/flow/Pages";
import { Context, type View } from "../../apps/web/components/flow/ui";

test("Preview supplies native checked and unchecked inputs and a copyable task payload", () => {
	const html = renderToStaticMarkup(
		createElement(Context.Provider, { value: { rows: { notes: [] } } as unknown as View },
			createElement(Prose, { body: "- [x] tea\n- [ ] milk\n\n" + task }))
	);
	const boxes = html.match(/<input[^>]*>/g)!;
	expect(boxes).toHaveLength(3);
	expect(boxes[0]).toContain("checked");
	expect(boxes[1]).not.toContain("checked");
	expect(html).toContain("data-tempo=");
	expect(html).toContain(JSON.parse(task.split("\n")[1]).id);
});

import * as pageMarkdownTools from "../../apps/web/lib/insforge/flow/markdown";

test("continuing a draft takes a later completion but keeps the local title and every surrounding word", () => {
	const { mergeTaskChanges } = pageMarkdownTools;
	const remote = toggleBlock(task, JSON.parse(task.split("\n")[1]).id);
	const local = "Words\n" + task.replace("Call", "Call home") + "\nTail";
	expect(mergeTaskChanges(task, remote, local)).toBe("Words\n" + remote.replace("Call", "Call home") + "\nTail");
	expect(mergeTaskChanges(task, remote, "Cut")).toBe("Cut");
	expect(mergeTaskChanges(remote, task, remote)).toBe(task);
});

test("old tasks are identified before assigning a day to newly inserted ones", async () => {
	const newTask = tempoFence(newTaskBlock("Tea"));
	const calls: unknown[] = [];
	await pages({
		u: "owner", op: "save_tasks",
		input: { noteId: target, title: "Day", before: task, body: task + newTask, dueAt: 1 },
		db: async (name, args) => {
			calls.push([name, args]);
			return {};
		},
	});
	expect(calls).toHaveLength(1);
	expect(calls[0]).toMatchObject(["flow_pages", { u: "owner", a: { tasks: [{ existing: true }, { existing: false }] } }]);
});

test("checklist paste at the end of a nonempty item preserves its first check", async () => {
	const editor = await createPageEditor("- [ ] item").enableView(false).create();
	try {
		editor.action(ctx => {
			let state = ctx.get<State>("editorState");
			const parse = ctx.get<(s: string) => State["doc"]>("parser");
			const selection = state.selection.constructor as { near(pos: State["selection"]["$from"]): State["selection"] };
			state = state.apply(state.tr.setSelection(selection.near(state.doc.resolve(state.selection.$from.end()))));
			const tr = pagePaste(state, "- [x] tea\n- [ ] milk", null, new Set(), parse)!;
			expect(tr.doc.children.flatMap(n => n.children.map(i => [i.textContent, i.attrs.checked]))).toEqual([
				["item", false], ["tea", true], ["milk", false],
			]);
		});
	} finally { await editor.destroy(); }
});

test("an open slice of one checklist line pastes inline", async () => {
	const editor = await createPageEditor("- [ ] item").enableView(false).create();
	try {
		editor.action(ctx => {
			const state = ctx.get<State>("editorState");
			const parse = ctx.get<(s: string) => State["doc"]>("parser");
			const doc = parse("- [x] oat milk");
			const Selection = state.selection.constructor as { create(doc: State["doc"], from: number, to: number): State["selection"] };
			const selected = Selection.create(doc, 7, 11);
			const word = checklistSelection(selected.content(), selected);
			expect(word.content.firstChild?.isText).toBe(true);
			expect(word.content.firstChild?.textContent).toBe("milk");
			const selection = state.selection.constructor as { near(pos: State["selection"]["$from"]): State["selection"] };
			const end = state.apply(state.tr.setSelection(selection.near(state.doc.resolve(state.selection.$from.end()))));
			expect(pagePaste(end, "milk", word, new Set(), parse)).toBeNull();
		});
	} finally { await editor.destroy(); }
});

test("the entire text of an item is still an inline selection", async () => {
	const editor = await createPageEditor("- [x] solo").enableView(false).create();
	try {
		editor.action(ctx => {
			const { selection, doc } = ctx.get<State>("editorState");
			const text = selection.constructor as { create(doc: State["doc"], from: number, to: number): State["selection"] };
			const line = text.create(doc, selection.$from.start(), selection.$from.end());
			const copied = checklistSelection(line.content(), line);
			expect(copied.content.firstChild?.isText).toBe(true);
			expect(copied.content.firstChild?.textContent).toBe("solo");
		});
	} finally { await editor.destroy(); }
});

for (const offset of [0, 4, 8]) {
	test("checklist siblings preserve the whole target at offset " + offset, async () => {
		const editor = await createPageEditor("- [ ] last one\n  - [x] child\n- [ ] solo\n").enableView(false).create();
		try {
			editor.action(ctx => {
				let state = ctx.get<State>("editorState");
				const parse = ctx.get<(s: string) => State["doc"]>("parser");
				const serialize = ctx.get<(doc: State["doc"]) => string>("serializer");
				const text = state.selection.constructor as { near(pos: State["selection"]["$from"]): State["selection"] };
				state = state.apply(state.tr.setSelection(text.near(state.doc.resolve(state.selection.from + offset))));
				const pasted = "- [x] oat milk\n- [ ] item\n";
				const tr = pagePaste(state, pasted, null, new Set(), parse)!;
				const target = "- [ ] last one\n  - [x] child\n";
				expect(tr.doc.childCount).toBe(1);
				expect(serialize(tr.doc)).toBe((offset ? target + pasted : pasted + target) + "- [ ] solo\n");
			});
		} finally { await editor.destroy(); }
	});
}

for (const [name, start, end, expected] of [
	["itself", 3, 19, "- [x] oat milk\n- [ ] item\n- [ ] last one\n- [ ] solo\n"],
	["two items", 23, 39, "- [x] oat milk\n- [ ] item\n- [x] oat milk\n- [ ] item\n"],
	["one item", 23, 31, "- [x] oat milk\n- [ ] item\n- [x] oat milk\n- [ ] item\n- [ ] solo\n"],
	["one word", 28, 31, "- [x] oat milk\n- [ ] item\n- [ ] last&#x20;\n- [x] oat milk\n- [ ] item\n- [ ] solo\n"],
] as const) {
	test("paste two items over " + name, async () => {
		const editor = await createPageEditor("- [x] oat milk\n- [ ] item\n- [ ] last one\n- [ ] solo\n").enableView(false).create();
		try {
			editor.action(ctx => {
				const state = ctx.get<State>("editorState");
				const parse = ctx.get<(s: string) => State["doc"]>("parser");
				const serialize = ctx.get<(doc: State["doc"]) => string>("serializer");
				const text = state.selection.constructor as { create(doc: State["doc"], from: number, to: number): State["selection"] };
				const selected = state.apply(state.tr.setSelection(text.create(state.doc, start, end)));
				const tr = pagePaste(selected, "- [x] oat milk\n- [ ] item\n", null, new Set(), parse)!;
				expect(serialize(tr.doc)).toBe(expected);
			});
		} finally { await editor.destroy(); }
	});
}

test("copy inside one item keeps the link and all inline marks", async () => {
	const editor = await createPageEditor("- [x] [shop](https://example.com/x) **bold** *italic* `code`\n").enableView(false).create();
	try {
		editor.action(ctx => {
			const { selection, doc } = ctx.get<State>("editorState");
			const text = selection.constructor as { create(doc: State["doc"], from: number, to: number): State["selection"] };
			const line = text.create(doc, selection.$from.start(), selection.$from.end());
			const copied = checklistSelection(line.content(), line);
			expect(copied.content.eq(line.$from.parent.content)).toBe(true);
			expect(copied.content.firstChild!.marks[0].attrs.href).toBe("https://example.com/x");
		});
	} finally { await editor.destroy(); }
});

for (const mode of ["copy", "cut"]) {
	test(mode + " mixed task blocks over selected items", async () => {
		const editor = await createPageEditor("- [x] oat milk\n- [ ] item\n- [ ] last one\n").enableView(false).create();
		try {
			editor.action(ctx => {
				const state = ctx.get<State>("editorState");
				const parse = ctx.get<(s: string) => State["doc"]>("parser");
				const serialize = ctx.get<(doc: State["doc"]) => string>("serializer");
				const text = state.selection.constructor as { create(doc: State["doc"], from: number, to: number): State["selection"] };
				const selected = state.apply(state.tr.setSelection(text.create(state.doc, 3, 19)));
				const value = "* [ ] tea\n* [x] jam\n\nBetween\n\n" + task;
				const payload = parse(task).firstChild!.attrs.payload;
				const tr = pagePaste(selected, value, parse(value).slice(0), new Set(mode === "cut" ? [payload] : []), parse)!;
				const pasted = tr.doc.children.find(node => node.type.name === "tempo")!.attrs.payload;
				expect(pasted === payload).toBe(mode === "cut");
				expect(serialize(tr.doc)).toBe(value.replace(payload, pasted) + "\n- [ ] last one\n");
			});
		} finally { await editor.destroy(); }
	});
}

test("selection starting at a child omits the unselected parent tick", async () => {
	const editor = await createPageEditor("- [x] parent\n  - [ ] kid\n- [ ] item\n").enableView(false).create();
	try {
		editor.action(ctx => {
			const { selection, doc } = ctx.get<State>("editorState");
			const text = selection.constructor as { create(doc: State["doc"], from: number, to: number): State["selection"] };
			const selected = text.create(doc, 13, doc.content.size - 3);
			const copied = checklistSelection(selected.content(), selected);
			expect(copied.content.firstChild!.children.map(item => [item.textContent, item.attrs.checked]))
				.toEqual([["kid", false], ["item", false]]);
		});
	} finally { await editor.destroy(); }
});

function pasteLines(doc: State["doc"]) {
	const lines: string[] = [];
	doc.descendants((node, at, parent) => {
		if (!node.isTextblock) return;
		const tick = parent?.attrs.checked;
		const indent = "  ".repeat(Math.max(0, (doc.resolve(at).depth - 2) / 2));
		const prefix = tick != null ? (tick ? "[x] " : "[ ] ") : node.type.name === "heading" ? "## " : "";
		lines.push(indent + prefix + node.textContent);
	});
	return lines;
}

for (const source of ["page", "web", "plain"]) {
	for (const action of ["copy", "cut"]) {
		for (const [place, offset] of [
			["child", 0], ["child", 2], ["child", 5],
			["paragraph", 0], ["paragraph", 1], ["paragraph", 3],
			["heading", 3], ["empty", 0], ["twice", 3],
		] as const) {
			test(`reload ${source} ${action} at ${place} ${offset}`, async () => {
				const child = place === "child";
				const target = child ? "* [x] target one\n  * [ ] sub a\n  * [x] sub b\n* [ ] after\n" :
					place === "empty" ? "" : place === "heading" ? "## Mid\n" : "Mid\n";
				const editor = await createPageEditor(target).enableView(false).create();
				try {
					editor.action(ctx => {
						const initial = ctx.get<State>("editorState");
						const parse = ctx.get<(s: string) => State["doc"]>("parser");
						const serialize = ctx.get<(doc: State["doc"]) => string>("serializer");
						const text = initial.selection.constructor as { create(doc: State["doc"], from: number, to?: number): State["selection"] };
						let start = initial.selection.from;
						initial.doc.descendants((node, at) => {
							if (node.isTextblock && node.textContent === "sub a") start = at + 1;
						});
						const dest = initial.apply(initial.tr.setSelection(text.create(initial.doc, start + offset)));
						for (const mixed of [true, false]) {
							const list = "- [x] oat milk\n- [ ] eggs";
							const value = mixed ? (child ? "Shop\n\n" : "") + list + "\n\nBye" : list;
							const doc = parse(value);
							const from = child && mixed ? 1 : 3;
							const to = doc.content.size - (mixed ? 1 : 3);
							const selected = text.create(doc, from, to);
							// HTML enters pagePaste as an open slice. Local copy closes a list.
							const rich = source === "web" ? selected.content() : source === "page" ?
								checklistSelection(selected.content(), selected) : null;
							if (action === "cut") {
								const origin = initial.tr.replaceWith(0, initial.doc.content.size, doc.content);
								origin.setSelection(text.create(origin.doc, from, to)).deleteSelection();
								expect(origin.doc.textContent).toBe("");
							}
							let state = dest;
							const added = ["[x] oat milk", "[ ] eggs"];
							if (mixed) {
								if (child) added.unshift("Shop");
								added.push("Bye");
							}
							const copies = place === "twice" ? 2 : 1;
							for (let i = 0; i < copies; i++) {
								const tr = clipboardPaste(state, value, rich, new Set(), parse);
								expect(tr).not.toBeNull();
								state = state.apply(tr!);
								const insert = Array(i + 1).fill(added).flat();
								const expected = child ? ["[x] target one", "  [ ] sub a", "  [x] sub b", "[ ] after"] :
									place === "empty" ? [] : place === "heading" ? ["## Mid"] :
									["Mid".slice(0, offset), "Mid".slice(offset)].filter(Boolean);
								if (child && !mixed) expected.splice(offset ? 2 : 1, 0, ...insert.map(line => "  " + line));
								else expected.splice(child ? 3 : offset ? 1 : 0, 0, ...insert);
								expect(pasteLines(parse(serialize(state.doc)))).toEqual(expected);
								expect(pasteLines(state.doc)).toEqual(expected);
							}
						}
					});
				} finally { await editor.destroy(); }
			});
		}
	}
}

test("a refused draft keeps the request, shows why and never says Saved", async () => {
	const web = join(import.meta.dir, "../../apps/web");
	const dir = mkdtempSync(join(web, ".wave-pages-refused-"));
	const file = join(dir, "fixture.tsx");
	// The real workspace with the page coach in it. Only its records are local.
	writeFileSync(
		file,
		`
		import { createRoot } from "react-dom/client";
		import { LocaleProvider } from "@/components/providers/LocaleProvider";
		import { ThemeProvider } from "@/components/providers/ThemeProvider";
		import { uuid } from "@/lib/insforge/flow/contract";
		import { practice } from "@/lib/insforge/flow/practice";
		import { Workspace } from "@/components/flow/App";
		const { client, account, signOut } = practice();
		const uid = account.user.id;
		account.profile = await client.updateProfile(uid, { onboardedAt: 1 });
		const note = await client.create(uid, "notes", { id: uuid(), title: "Garden", body: "Water plants" });
		createRoot(document.body).render(<LocaleProvider><ThemeProvider>
			<Workspace session={{ status: "approved", client, account }} mock={false} path={"/notes/" + note} exit={signOut} invalidate={signOut} />
		</ThemeProvider></LocaleProvider>);
		`,
	);
	const built = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}', "--loader", ".css:text"]);
	rmSync(dir, { recursive: true });
	if (!built.success) throw Error(built.stderr.toString());
	const browser = await launchChrome({ executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync), args: ["--no-sandbox"] });
	try {
		const page = await browser.newPage();
		page.setDefaultTimeout(8000);
		const calls: string[] = [];
		await page.route("**/*", async (route) => {
			const request = route.request();
			if (request.url() === "http://127.0.0.1/") return route.fulfill({ contentType: "text/html", body: "<body></body>" });
			if (!request.url().endsWith("/api/flow/pages")) return route.abort();
			const { op, ...input } = request.postDataJSON() as { op: string; ask: string; noteId: string };
			if (op !== "draft") return route.fulfill({ json: { proposals: [] } });
			// The operation of the server, with a database that only knows this page.
			const json = await pages({
				u: "owner",
				op,
				input,
				db: async (name, args) => {
					calls.push(name);
					if (name === "flow_pages") return { note: { id: input.noteId, title: "Garden", body: "Water plants" } };
					if (name === "ai_budget") return {};
					return { proposals: ((args.a as { items: object[] }).items ?? []).map((item) => ({ ...item, id: target, status: "pending" })) };
				},
			});
			return route.fulfill({ json: json as object });
		});
		await page.goto("http://127.0.0.1/");
		await page.addScriptTag({ type: "module", content: built.stdout.toString() });
		const field = page.getByLabel("Ask the coach");
		const ask = "Add insulin to my checklist and remind me to call Ruth.";
		await field.fill(ask);
		await page.getByRole("button", { name: "Draft change" }).click();
		const card = page.locator("[data-component=ProposalCard]");
		await card.getByText("This page names a medicine, so I leave it as you wrote it.").waitFor();
		await page.locator("fieldset[aria-busy=false]").first().waitFor();
		expect(await field.inputValue()).toBe(ask);
		expect(await card.innerText()).toContain("101");
		expect(await page.locator("output.saved").count()).toBe(0);
		expect(calls).toEqual(["flow_pages"]);
		// The same words without the medicine are a draft as before.
		await field.fill("Remind me to call Ruth.");
		await page.getByRole("button", { name: "Draft change" }).click();
		await page.getByRole("button", { name: "Accept", exact: true }).waitFor();
		expect(await field.inputValue()).toBe("");
		expect(await page.locator("output.saved").count()).toBe(1);
	} finally {
		await browser.close();
	}
}, 60000);

test("switching page id keeps each page's words on that page", async () => {
	const web = join(import.meta.dir, "../../apps/web");
	const dir = mkdtempSync(join(web, ".wave-pages-switch-"));
	const file = join(dir, "fixture.tsx");
	writeFileSync(
		file,
		`
		import { createRoot } from "react-dom/client";
		import { useEffect, useState } from "react";
		import { LocaleProvider } from "@/components/providers/LocaleProvider";
		import { ThemeProvider } from "@/components/providers/ThemeProvider";
		import { uuid } from "@/lib/insforge/flow/contract";
		import { calendar } from "@/lib/insforge/flow/dates";
		import { operations } from "@/lib/insforge/flow/operations";
		import { plannedTasks } from "@/lib/projects/store";
		import { practice } from "@/lib/insforge/flow/practice";
		import { Drafts, openDrafts, Pages } from "@/components/flow/Pages";
		import { Context, type View } from "@/components/flow/ui";
		const { client, account } = practice();
		const uid = account.user.id;
		account.profile = await client.updateProfile(uid, { onboardedAt: 1 });
		const pageA = await client.create(uid, "notes", { id: uuid(), title: "Page A", body: "Saved A" });
		const pageB = await client.create(uid, "notes", { id: uuid(), title: "Page B", body: "Saved B" });
		const drafts = openDrafts(uid);
		const notes = async () => client.list(uid, "notes");
		function Harness() {
			const [id, setId] = useState(pageA);
			const [rows, setRows] = useState({ notes: [] as Awaited<ReturnType<typeof notes>> });
			const refresh = async () => setRows({ notes: await notes() });
			useEffect(() => { void refresh(); window.pageSwitch = { pageA, pageB, notes, drafts, goA: () => setId(pageA), goB: () => setId(pageB) }; }, []);
			const view = {
				screen: "page", id, rows, uid, client, account, mock: false,
				day: "2026-12-31", cal: calendar("UTC"),
				readPlannedTasks: () => plannedTasks(client, uid, true),
				prefs: {}, device: { plainMode: false, reducedMotion: true, largeText: false, readingMode: false },
				toggle() {}, go(_screen, next) { if (next) setId(next); },
				run: async (write, after) => { await write(); after?.(); await refresh(); },
				exit() {}, preferences: async () => {}, refreshAccount: async () => {},
				setFocus() {}, memoryReview: [], setMemoryReview() {}, draft: "", setDraft() {},
				answers: {}, answer() {}, queue: [], connection: null,
				...operations(client, uid, () => {}),
			} as unknown as View;
			return <Context.Provider value={view}><Drafts.Provider value={drafts}><Pages /></Drafts.Provider></Context.Provider>;
		}
		createRoot(document.body).render(<LocaleProvider><ThemeProvider><Harness /></ThemeProvider></LocaleProvider>);
		`,
	);
	const built = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}', "--loader", ".css:text"]);
	rmSync(dir, { recursive: true });
	if (!built.success) throw Error(built.stderr.toString());
	const browser = await launchChrome({ executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync), args: ["--no-sandbox"] });
	try {
		const page = await browser.newPage();
		page.setDefaultTimeout(8000);
		await page.route("**/*", (route) =>
			route.request().url() === "http://127.0.0.1/"
				? route.fulfill({ contentType: "text/html", body: "<body></body>" })
				: route.abort()
		);
		await page.goto("http://127.0.0.1/");
		await page.addScriptTag({ type: "module", content: built.stdout.toString() });
		await page.getByLabel("Title", { exact: true }).waitFor();
		await page.getByText("Markdown source", { exact: true }).click();
		await page.getByLabel("Edit the whole page").fill("Typed on A");
		await page.evaluate(() => window.pageSwitch.goB());
		await page.waitForFunction(() => {
			const field = [...document.querySelectorAll("input")].find((el) =>
				el.labels?.[0]?.textContent?.trim() === "Title"
			);
			return field instanceof HTMLInputElement && field.value === "Page B";
		});
		expect(await page.getByText("Two versions of this page").count()).toBe(0);
		expect(await page.getByLabel("Title", { exact: true }).inputValue()).toBe("Page B");
		await page.getByText("Markdown source", { exact: true }).click();
		expect(await page.getByLabel("Edit the whole page").inputValue()).toBe("Saved B");
		const ids = await page.evaluate(() => ({ a: window.pageSwitch.pageA, b: window.pageSwitch.pageB }));
		const draftB = await page.evaluate((id) => localStorage.getItem("tempo:page:" + Object.keys(localStorage).find((k) => k.endsWith(":page:" + id))?.split(":")[2] + ":page:" + id), ids.b);
		expect(draftB ?? "").not.toContain("Typed on A");
		await page.evaluate(() => window.pageSwitch.goA());
		await page.waitForFunction(() => {
			const field = [...document.querySelectorAll("input")].find((el) =>
				el.labels?.[0]?.textContent?.trim() === "Title"
			);
			return field instanceof HTMLInputElement && field.value === "Page A";
		});
		expect(await page.getByLabel("Title", { exact: true }).inputValue()).toBe("Page A");
		await page.getByText("Markdown source", { exact: true }).click();
		expect(await page.getByLabel("Edit the whole page").inputValue()).toBe("Typed on A");
		const saved = await page.evaluate(() => window.pageSwitch.notes());
		expect(saved.find((n: { title: string }) => n.title === "Page A").body).toBe("Saved A");
		expect(saved.find((n: { title: string }) => n.title === "Page B").body).toBe("Saved B");
	} finally {
		await browser.close();
	}
}, 60000);

function workspaceBundle() {
	const bundle = Bun.spawnSync([process.execPath, "-e", `
		const result = await Bun.build({
			entrypoints: ["workspace.tsx"], target: "browser", minify: true,
			define: { "process.env": '{"NODE_ENV":"production"}' }, loader: { ".css": "text" },
			plugins: [{ name: "workspace", setup(build) {
				build.onResolve({ filter: /^workspace\\.tsx$/ }, () => ({ path: "workspace", namespace: "fixture" }));
				build.onLoad({ filter: /.*/, namespace: "fixture" }, async () => ({
					loader: "tsx", resolveDir: process.cwd(), contents: await Bun.stdin.text()
				}));
			} }]
		});
		process.stdout.write(await result.outputs[0].text());
	`], {
		cwd: join(import.meta.dir, "../../apps/web"),
		stdin: Buffer.from(`
			import { createRoot } from "react-dom/client";
			import { LocaleProvider } from "./components/providers/LocaleProvider";
			import { ThemeProvider } from "./components/providers/ThemeProvider";
			import { Workspace } from "./components/flow/App";
			const client = new Proxy({}, { get: (_, name) => (...args) => window.invoke(name, args) });
			const account = await client.account();
			const root = createRoot(document.body);
			const render = () => root.render(<LocaleProvider><ThemeProvider>
				<Workspace session={{ client, account, status: "approved" }} path={location.pathname}
					mock={false} exit={() => {}} invalidate={() => {}} />
			</ThemeProvider></LocaleProvider>);
			navigation.addEventListener("currententrychange", render);
			window.addEventListener("popstate", render);
			render();
		`),
	});
	if (!bundle.success) throw Error(bundle.stderr.toString());
	return bundle.stdout.toString();
}

async function waitTitleValue(page: { waitForFunction: (fn: (want: string) => boolean, arg: string) => Promise<unknown> }, title: string) {
	await page.waitForFunction((want) => {
		const field = [...document.querySelectorAll("input")].find((el) =>
			el.labels?.[0]?.textContent?.trim() === "Title" || el.getAttribute("aria-label") === "Title"
		);
		return field instanceof HTMLInputElement && field.value === want;
	}, title);
}

async function pageSource(page: {
	getByLabel: (name: string, opts?: { exact?: boolean }) => { isVisible: () => Promise<boolean>; };
	getByText: (name: string, opts?: { exact?: boolean }) => { click: () => Promise<void> };
}) {
	const box = page.getByLabel("Edit the whole page");
	if (!(await box.isVisible().catch(() => false)))
		await page.getByText("Markdown source", { exact: true }).click();
	return page.getByLabel("Edit the whole page") as ReturnType<typeof page.getByLabel> & {
		fill: (value: string) => Promise<void>;
		inputValue: () => Promise<string>;
	};
}

test("unsaved drafts stay on their page through Find, a page link, Back and reload", async () => {
	const script = workspaceBundle();
	const { practice } = await import("../../apps/web/lib/insforge/flow/practice");
	const { uuid } = await import("../../apps/web/lib/insforge/flow/contract");
	const { pageLink } = await import("../../apps/web/lib/insforge/flow/markdown");
	const { client, account } = practice();
	const uid = account.user.id;
	await client.updateProfile(uid, { onboardedAt: 1 });
	const b = await client.create(uid, "notes", { id: uuid(), title: "Page B", body: "Saved B" });
	const a = await client.create(uid, "notes", {
		id: uuid(), title: "Page A", body: "Saved A\n\n" + pageLink(b, "Page B"),
	});
	const browser = await launchChrome({ executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync), args: ["--no-sandbox"] });
	try {
		const page = await browser.newPage();
		page.setDefaultTimeout(8000);
		page.on("dialog", (dialog) => dialog.accept());
		await page.exposeFunction("invoke", (name: string, args: unknown[]) => {
			const fn = client[name as keyof typeof client];
			if (typeof fn !== "function") throw Error("Unknown practice operation");
			return Reflect.apply(fn, client, args);
		});
		await page.route("**/*", async (route) => {
			const request = route.request();
			if (request.resourceType() === "document")
				return route.fulfill({ contentType: "text/html", body: `<!doctype html><body><script type="module" src="/workspace.js"></script>` });
			if (request.url().endsWith("/workspace.js"))
				return route.fulfill({ contentType: "text/javascript", body: script });
			if (request.url().includes("/api/flow/pages")) {
				const input = request.postDataJSON() as { op: string };
				if (input.op === "proposals.list") return route.fulfill({ json: { proposals: [] } });
			}
			if (request.url().includes("/api/flow/today")) return route.fulfill({ json: {} });
			return route.abort();
		});
		await page.goto("http://127.0.0.1/notes/" + a);
		await waitTitleValue(page, "Page A");
		const typed = "Saved A\n\n" + pageLink(b, "Page B") + "\nTyped on A";
		await (await pageSource(page)).fill(typed);
		await page.getByLabel("Inline task", { exact: true }).fill("Inline on A");
		await page.keyboard.press("Control+k");
		await page.getByPlaceholder("Find a screen, task or page").fill("Page B");
		await page.getByRole("option", { name: /Page B/ }).click();
		await page.waitForURL("**/notes/" + b);
		await waitTitleValue(page, "Page B");
		expect(await (await pageSource(page)).inputValue()).toBe("Saved B");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe("");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).not.toContain("Inline on A");
		const draftB = await page.evaluate((id) => {
			const key = Object.keys(localStorage).find((k) => k.endsWith(":page:" + id));
			return key ? localStorage.getItem(key) : null;
		}, b);
		expect(draftB ?? "").not.toContain("Typed on A");
		expect(draftB ?? "").not.toContain("Inline on A");
		await page.goBack();
		await page.waitForURL("**/notes/" + a);
		await waitTitleValue(page, "Page A");
		expect(await (await pageSource(page)).inputValue()).toContain("Typed on A");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe("Inline on A");
		await page.getByRole("button", { name: "Page B" }).click();
		await page.waitForURL("**/notes/" + b);
		await waitTitleValue(page, "Page B");
		expect(await (await pageSource(page)).inputValue()).toBe("Saved B");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe("");
		await page.goBack();
		await page.waitForURL("**/notes/" + a);
		await waitTitleValue(page, "Page A");
		expect(await (await pageSource(page)).inputValue()).toContain("Typed on A");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe("Inline on A");
		await page.reload();
		await waitTitleValue(page, "Page A");
		expect(await (await pageSource(page)).inputValue()).toContain("Typed on A");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe("Inline on A");
		const saved = await client.list(uid, "notes");
		expect(saved.find((n) => n._id === a)?.body).toBe("Saved A\n\n" + pageLink(b, "Page B"));
		expect(saved.find((n) => n._id === b)?.body).toBe("Saved B");
		await page.goto("http://127.0.0.1/notes/" + b);
		await waitTitleValue(page, "Page B");
		expect(await (await pageSource(page)).inputValue()).toBe("Saved B");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe("");
	} finally {
		await browser.close();
	}
}, 60000);

for (const outcome of ["succeeds", "fails"] as const) {
	test("a held save writes once when Back leaves the page and the save " + outcome, async () => {
		const script = workspaceBundle();
		const { practice } = await import("../../apps/web/lib/insforge/flow/practice");
		const { uuid } = await import("../../apps/web/lib/insforge/flow/contract");
		const { client, account } = practice();
		const uid = account.user.id;
		await client.updateProfile(uid, { onboardedAt: 1 });
		const a = await client.create(uid, "notes", { id: uuid(), title: "Page A", body: "Saved A" });
		const b = await client.create(uid, "notes", { id: uuid(), title: "Page B", body: "Saved B" });
		let writes = 0;
		let release!: () => void;
		const held = new Promise<void>((resolve) => { release = resolve; });
		const browser = await launchChrome({ executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync), args: ["--no-sandbox"] });
		try {
			const page = await browser.newPage();
			page.setDefaultTimeout(8000);
			page.on("dialog", (dialog) => dialog.accept());
			await page.exposeFunction("invoke", (name: string, args: unknown[]) => {
				const fn = client[name as keyof typeof client];
				if (typeof fn !== "function") throw Error("Unknown practice operation");
				return Reflect.apply(fn, client, args);
			});
			await page.route("**/*", async (route) => {
				const request = route.request();
				if (request.resourceType() === "document")
					return route.fulfill({ contentType: "text/html", body: `<!doctype html><body><script type="module" src="/workspace.js"></script>` });
				if (request.url().endsWith("/workspace.js"))
					return route.fulfill({ contentType: "text/javascript", body: script });
				if (request.url().includes("/api/flow/pages")) {
					const input = request.postDataJSON() as { op: string; noteId?: string; title?: string; body?: string; before?: string; beforeTitle?: string };
					if (input.op === "proposals.list") return route.fulfill({ json: { proposals: [] } });
					if (input.op === "save_tasks" && input.noteId) {
						writes++;
						await held;
						if (outcome === "fails") return route.fulfill({ status: 500, json: { error: "unavailable" } });
						const rows = await client.list(uid, "notes");
						const row = rows.find((n) => n._id === input.noteId);
						if (!row || row.body !== input.before || row.title !== input.beforeTitle)
							return route.fulfill({ status: 409, json: { error: "stale" } });
						await client.update(uid, "notes", row._id, { title: input.title, body: input.body });
						return route.fulfill({ json: { saved: true, noteId: row._id } });
					}
				}
				if (request.url().includes("/api/flow/today")) return route.fulfill({ json: {} });
				return route.abort();
			});
			await page.goto("http://127.0.0.1/notes");
			await page.locator(".note-row").filter({ hasText: "Page A" }).getByRole("button").first().click();
			await page.waitForURL("**/notes/" + a);
			await waitTitleValue(page, "Page A");
			await (await pageSource(page)).fill("Typed on A");
			await page.getByLabel("Inline task", { exact: true }).fill("Inline on A");
			const begun = page.waitForRequest((request) =>
				request.url().includes("/api/flow/pages") && request.postDataJSON().op === "save_tasks"
			);
			await page.getByRole("button", { name: "Save page" }).click();
			await begun;
			await page.goBack();
			await page.waitForURL("**/notes");
			expect(page.url()).toContain("/notes");
			expect(page.url()).not.toContain(a);
			expect(await page.getByRole("heading", { level: 1 }).innerText()).toBe("Pages");
			expect(await page.getByText("Typed on A").count()).toBe(0);
			// The list is on screen, so only the held save can keep the page busy.
			await page.locator(".note-row").filter({ hasText: "Page A" }).waitFor();
			await page.locator("#flow-content > fieldset[aria-busy=true]").waitFor();
			expect((await client.list(uid, "notes")).find((n) => n._id === a)?.body).toBe("Saved A");
			expect(writes).toBe(1);
			release();
			await page.locator("#flow-content > fieldset[aria-busy=false]").waitFor();
			expect(writes).toBe(1);
			// A repeat sent after the page is free again would arrive in this second.
			await page.waitForTimeout(1000);
			expect(writes).toBe(1);
			const saved = await client.list(uid, "notes");
			if (outcome === "succeeds") expect(saved.find((n) => n._id === a)?.body).toBe("Typed on A");
			else expect(saved.find((n) => n._id === a)?.body).toBe("Saved A");
			expect(saved.find((n) => n._id === b)?.body).toBe("Saved B");
			expect(saved.find((n) => n._id === a)?._id).toBe(a);
			const shows = async (title: string, body: string, inline: string) => {
				await waitTitleValue(page, title);
				expect(await (await pageSource(page)).inputValue()).toBe(body);
				expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe(inline);
			};
			// Open both pages from the list, then once more from a fresh load.
			await page.locator(".note-row").filter({ hasText: "Page A" }).getByRole("button").first().click();
			await page.waitForURL("**/notes/" + a);
			await shows("Page A", "Typed on A", "Inline on A");
			await page.goBack();
			await page.locator(".note-row").filter({ hasText: "Page B" }).getByRole("button").first().click();
			await page.waitForURL("**/notes/" + b);
			await shows("Page B", "Saved B", "");
			await page.goto("http://127.0.0.1/notes/" + a);
			await shows("Page A", "Typed on A", "Inline on A");
			await page.goto("http://127.0.0.1/notes/" + b);
			await shows("Page B", "Saved B", "");
			expect(writes).toBe(1);
		} finally {
			release();
			await browser.close();
		}
	}, 60000);
}

test("switching project id keeps each project's words and view", async () => {
	const web = join(import.meta.dir, "../../apps/web");
	const dir = mkdtempSync(join(web, ".wave-pages-project-"));
	const file = join(dir, "fixture.tsx");
	writeFileSync(
		file,
		`
		import { createRoot } from "react-dom/client";
		import { useEffect, useState } from "react";
		import { LocaleProvider } from "@/components/providers/LocaleProvider";
		import { ThemeProvider } from "@/components/providers/ThemeProvider";
		import { uuid } from "@/lib/insforge/flow/contract";
		import { calendar } from "@/lib/insforge/flow/dates";
		import { operations } from "@/lib/insforge/flow/operations";
		import { plannedTasks } from "@/lib/projects/store";
		import { practice } from "@/lib/insforge/flow/practice";
		import { Drafts, openDrafts } from "@/components/flow/Pages";
		import { getAccessTokenCookieName } from "@insforge/sdk/ssr";
		import { ProjectsArea } from "@/components/projects/Projects";
		import { Context, type View } from "@/components/flow/ui";
		const { client, account } = practice();
		const expiry = btoa(JSON.stringify({ exp: 4_000_000_000 }));
		document.cookie = getAccessTokenCookieName() + "=fixture." + expiry + ".fixture; path=/";
		const uid = account.user.id;
		account.profile = await client.updateProfile(uid, { onboardedAt: 1 });
		const projectA = await client.create(uid, "notes", { id: uuid(), title: "Project A", body: "Saved A", pageType: "project" });
		const projectB = await client.create(uid, "notes", { id: uuid(), title: "Project B", body: "Saved B", pageType: "project" });
		const drafts = openDrafts(uid);
		const notes = async () => client.list(uid, "notes");
		function Harness() {
			const [id, setId] = useState(projectA);
			const [rows, setRows] = useState({ notes: [] as Awaited<ReturnType<typeof notes>>, tasks: [] as never[] });
			const refresh = async () => setRows({ notes: await notes(), tasks: [] });
			useEffect(() => { void refresh(); window.projectSwitch = { projectA, projectB, notes, goA: () => setId(projectA), goB: () => setId(projectB) }; }, []);
			const view = {
				screen: "project", id, rows, uid, client, account, mock: false,
				day: "2026-12-31", cal: calendar("UTC"),
				readPlannedTasks: () => plannedTasks(client, uid, true),
				prefs: {}, device: { plainMode: false, reducedMotion: true, largeText: false, readingMode: false },
				toggle() {}, go(_screen, next) { if (next) setId(next); },
				run: async (write, after) => { await write(); after?.(); await refresh(); },
				exit() {}, preferences: async () => {}, refreshAccount: async () => {},
				setFocus() {}, memoryReview: [], setMemoryReview() {}, draft: "", setDraft() {},
				answers: {}, answer() {}, queue: [], connection: null,
				...operations(client, uid, () => {}),
			} as unknown as View;
			return <Context.Provider value={view}><Drafts.Provider value={drafts}><ProjectsArea tasks={rows.tasks} /></Drafts.Provider></Context.Provider>;
		}
		createRoot(document.body).render(<LocaleProvider><ThemeProvider><Harness /></ThemeProvider></LocaleProvider>);
		`,
	);
	const built = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--define", 'process.env={"NODE_ENV":"production","NEXT_PUBLIC_INSFORGE_URL":"http://127.0.0.1","NEXT_PUBLIC_INSFORGE_ANON_KEY":"fixture"}', "--loader", ".css:text"]);
	rmSync(dir, { recursive: true });
	if (!built.success) throw Error(built.stderr.toString());
	const browser = await launchChrome({ executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync), args: ["--no-sandbox"] });
	try {
		const page = await browser.newPage();
		page.setDefaultTimeout(8000);
		await page.route("**/*", (route) =>
			route.request().url() === "http://127.0.0.1/"
				? route.fulfill({ contentType: "text/html", body: "<body></body>" })
				: route.abort()
		);
		// Project metadata is read separately from the practice client’s page rows.
		const reads = new Set<string>();
		await page.route(/^http:\/\/127\.0\.0\.1\/api\/database\/records\/(tasks|notes)\?/, (route) => {
			if (route.request().method() !== "GET") return route.abort();
			reads.add(new URL(route.request().url()).pathname);
			return route.fulfill({ json: [] });
		});
		await page.goto("http://127.0.0.1/");
		await page.addScriptTag({ type: "module", content: built.stdout.toString() });
		await page.getByRole("heading", { level: 1, name: "Project A" }).waitFor();
		await page.getByRole("tab", { name: "List" }).click();
		await waitTitleValue(page, "Project A");
		await (await pageSource(page)).fill("Typed on A");
		await page.getByLabel("Inline task", { exact: true }).fill("Inline on A");
		await page.evaluate(() => window.projectSwitch.goB());
		await page.getByRole("heading", { level: 1, name: "Project B" }).waitFor();
		await page.getByRole("tab", { name: "List" }).click();
		await waitTitleValue(page, "Project B");
		expect(await page.getByText("Two versions of this page").count()).toBe(0);
		expect(await (await pageSource(page)).inputValue()).toBe("Saved B");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe("");
		await page.evaluate(() => window.projectSwitch.goA());
		await page.getByRole("heading", { level: 1, name: "Project A" }).waitFor();
		await page.getByRole("tab", { name: "List" }).click();
		await waitTitleValue(page, "Project A");
		expect(await (await pageSource(page)).inputValue()).toBe("Typed on A");
		expect(await page.getByLabel("Inline task", { exact: true }).inputValue()).toBe("Inline on A");
		await page.getByRole("tab", { name: "Board" }).click();
		await page.getByRole("heading", { name: "To do" }).waitFor();
		await page.evaluate(() => window.projectSwitch.goB());
		await page.getByRole("heading", { level: 1, name: "Project B" }).waitFor();
		expect(await page.getByRole("tab", { name: "Board" }).getAttribute("aria-selected")).toBe("false");
		expect(await page.getByRole("tab", { name: "List" }).getAttribute("aria-selected")).toBe("true");
		expect([...reads].sort()).toEqual(["/api/database/records/notes", "/api/database/records/tasks"]);
		const saved = await page.evaluate(() => window.projectSwitch.notes());
		expect(saved.find((n: { title: string }) => n.title === "Project A").body).toBe("Saved A");
		expect(saved.find((n: { title: string }) => n.title === "Project B").body).toBe("Saved B");
	} finally {
		await browser.close();
	}
}, 60000);

declare global {
	interface Window {
		pageSwitch: {
			pageA: string;
			pageB: string;
			notes: () => Promise<{ title: string; body: string }[]>;
			goA: () => void;
			goB: () => void;
			drafts: unknown;
		};
		projectSwitch: {
			projectA: string;
			projectB: string;
			notes: () => Promise<{ title: string; body: string }[]>;
			goA: () => void;
			goB: () => void;
		};
	}
}
