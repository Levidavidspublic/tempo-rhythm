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

import { moveBlock, pageLink } from "../../apps/web/lib/insforge/flow/markdown";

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
		input: { noteId: target, ask: "Add labels", before: "forged" },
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
				after: "Seeds\n\n- [ ] Label the pots",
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
