import { expect, test } from "bun:test";
import {
	asBoard,
	change,
	example,
	formats,
	preview,
	sheetSchema,
} from "../../apps/web/lib/parts/workshop/model";
import type { Data } from "../../apps/web/lib/dashboards/data";
import { checked } from "../../apps/web/lib/dashboards/definition";
for (const kind of formats)
	test(kind + " preserves the person's words", () => {
		const sheet = example.propose(kind, "ביקור\nBring tea | coffee\nשלום");
		expect(sheet.rows.map((r) => r.text)).toEqual([
			"Bring tea | coffee",
			"שלום",
		]);
		const edit = change(sheet, "Rename Visit");
		expect(edit.title).toBe("Visit");
		expect(sheet.title).toBe("ביקור");
		expect(change(edit, "Add fruit").rows.at(-1)?.text).toBe("fruit");
	});
test("only displayed values leave the preview", () => {
	const sheet = example.propose(
		"Page",
		"My week and energy\nTea for my sister",
	);
	expect(checked(sheet.board)).toEqual(sheet.board);
	const data = {
		week: [{ text: "Bake", task: { private: "hidden" } }],
		energy: [],
	} as unknown as Data;
	const frozen = preview(sheet, data);
	data.week[0].text = "later";
	expect(frozen.lines).toContain("Bake");
	expect(JSON.stringify(frozen)).not.toMatch(/hidden|later/);
	expect(asBoard(sheet)?.purpose).toBe("Tea for my sister");
	expect(
		sheetSchema.safeParse({
			...sheet,
			board: { ...sheet.board, html: "script" },
		}).success,
	).toBe(false);
});
for (const attack of [
	"<script>",
	"javascript:go()",
	"https://example.org",
	"test.example",
	"//bad",
	"onload=1",
	"data:text",
	"ＨＴＴＰ：／／host",
	"alert(1)",
])
	test("reject " + attack, () => {
		expect(() => example.propose("Page", attack)).toThrow();
		expect(() => change(example.propose("Page", "Week"), attack)).toThrow();
	});

import { previewSchema } from "../../apps/web/lib/parts/workshop/model";
import { word } from "../../apps/web/lib/parts/workshop/word";
test("snapshot rejects hidden fields and unsafe input", () => {
	const view = preview(example.propose("Checklist", "Tea\nBread"), {} as Data);
	expect(previewSchema.safeParse(view).success).toBe(true);
	expect(previewSchema.safeParse({ ...view, user_id: "another" }).success).toBe(
		false,
	);
	expect(
		previewSchema.safeParse({ ...view, lines: ["https://example.org"] })
			.success,
	).toBe(false);
});
test("replace a single line without changing the saved version", () => {
	const original = example.propose("Letter", "Hello\nDear Lee\nSee you soon");
	const edited = change(original, "Change 1 to Dear Sam");
	expect(original.rows[0].text).toBe("Dear Lee");
	expect(edited.rows[0].text).toBe("Dear Sam");
	expect(edited.rows[1]).toEqual(original.rows[1]);
	expect(() => change(original, "Change 3 to something")).toThrow();
	expect(asBoard(original)).toBeNull();
});
test("Word document encodes Hebrew and ampersands as text", () => {
	const doc = word({
		format: "Letter",
		title: "שלום",
		lines: ["Tea & milk"],
		headings: [],
	});
	expect(new TextDecoder().decode(doc)).toContain("Tea &amp; milk");
	expect(new TextDecoder().decode(doc)).toContain("<w:bidi/>");
});

for (const text of ["Show Dana the calendar photos from Haifa", "Show weekly ideas", "Title deeds for the flat", "שם המשפחה שלי"]) {
	test("keeps literal line " + text, () => {
		const sheet = example.propose(text.startsWith("Show") ? "Page" : "Letter", "Aunt\nTea");
		expect(change(sheet, text)).toEqual({ ...sheet, rows: [...sheet.rows, { text, done: false }] });
	});
}
test("a complete Show command still adds blocks", () => {
	expect(change(example.propose("Page", "Tea"), "Show my week and energy").board?.blocks.map(b => b.source)).toEqual(["week", "energy"]);
});
for (const text of ["A | 2.50 | small", "Train at 10.30", "See you soon.Love, Sam"]) {
	test("allows " + text, () => {
		expect(change(example.propose("Table", "Tea"), text).rows.at(-1)?.text).toBe(text);
	});
}
test("week preview accepts prices", () => {
	const sheet = example.propose("Page", "My week\nTea");
	expect(previewSchema.safeParse(preview(sheet, {week: [{text:"Buy milk 2.50"}]} as unknown as Data)).success).toBe(true);
});
for (const address of ["127.0.0.1", "example.COM", "2.50.example.com", "abc@host.org", "host。org", "host.love"])
	test("reject address " + address, () => expect(() => example.propose("Letter", address)).toThrow());
