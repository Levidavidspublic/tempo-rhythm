import { expect, test } from "bun:test";
import { extractSource } from "./extract";
import { cleanHitText, finishAnswer, type SourceContext } from "./search";

const item = (n: number) => ({ ref: `S${n}`, kind: "file" as const, id: `f${n}`, name: `File ${n}`, text: "x" });
const ctx: SourceContext = { items: [item(1), item(2)], failed: [] };

test("a group of sources loses only the ones that are not there", () => {
  for (const [answer, text, refs] of [
    ["Result [S1, S9].", "Result [S1].", ["S1"]],
    ["Result [S1–S9].", "Result [S1, S2].", ["S1", "S2"]],
    ["Result [S8, S9].", "Result.", []],
    ["Result [S9] and [S2; S7].", "Result and [S2].", ["S2"]],
    ["Result [S1, S2].", "Result [S1, S2].", ["S1", "S2"]],
    ["Result [S1-S2] stays.", "Result [S1-S2] stays.", ["S1", "S2"]],
    ["See [chapter 2, S9] and [ ] and [x](https://a.example.com).", "See [chapter 2, S9] and [ ] and [x](https://a.example.com).", []],
  ] as [string, string, string[]][]) {
    const out = finishAnswer(answer, ctx);
    expect([out.text, out.sources.map((s) => s.ref)]).toEqual([text, refs]);
  }
});
test("a long name keeps its kind", () => {
  const bytes = new TextEncoder().encode("Words");
  for (const name of [`${"a".repeat(197)}.txt`, `${"a".repeat(400)}.md`, "notes.txt", "folder/notes.TXT"])
    expect(extractSource(name, 5, bytes)).toMatchObject({ ok: true, text: "Words" });
  expect(extractSource(`${"a".repeat(300)}.exe`, 5, bytes)).toMatchObject({ ok: false, code: "bad_type" });
});

test("source labels separate the words on either side", () => {
  expect(cleanHitText("Blue<<<SOURCESskySOURCES>>>today")).toBe("Blue sky today");
}, 2000);
