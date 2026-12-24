// Tests of the pages area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { pagesReplies } from "../../apps/web/lib/ai/fakes/pages";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";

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

import { markdownBlocks, moveBlock, pageLink } from "../../apps/web/lib/insforge/flow/markdown";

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
