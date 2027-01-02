// An answer that ran out of room.
import { expect, test } from "bun:test";
import { didNotCome, hasWords, wholeSentences, withoutOpenCard } from "./cut";
import { chat } from "./provider";

test("an answer that was cut ends at its last whole sentence or line", () => {
  for (const [cut, whole] of [
    ["עכשיו 14:38. נשאר לך חלק מהצהריים, אז כדאי לבחור דבר אחד שחשוב", "עכשיו 14:38."],
    ["Here:\n- Bread\n- Vit", "Here:\n- Bread"],
    ["Plan. Here is the list:\n- Vit", "Plan."],
    ['Go on.\n\n```openui\nroot = Checklist("a", ["b', "Go on."],
    ["One.\n2.", "One."],
    ["no end at all", ""],
    // A line break inside a sentence is no end. Before an item, a heading or an empty line it is one.
    ["Start with the report. Call Dr.\nSmith today and discuss", "Start with the report."],
    ["Start here. Call Dr. Smith and\nask whether", "Start here."],
    ["Plan\n\nCall Ana and", "Plan"],
    ["1. Tea\n2. Call Dr.\nSmith and", "1. Tea"],
    // R5: a quotation follows the same law, and an item in any spelling is one.
    ["> Start with the report. Call Dr.\n> Smith today and discuss", "> Start with the report."],
    ["> Start here. Call Dr. Smith and\n> ask whether", "> Start here."],
    ["> Start here. Call Prof.\n> Jones before", "> Start here."],
    ["> > Start here. Call Ana and\nask whether", "> > Start here."],
    ["> 1. Tea\n> 2. Wal", "> 1. Tea"],
    ["> One.\n>\n> Two and", "> One."],
    ["[ ] Pack bag\n[ ] Call Jo\n[ ] Send the", "[ ] Pack bag\n[ ] Call Jo"],
    ["[x] Pick up mail\n[ ] Buy fruit\n[ ] Take the", "[x] Pick up mail\n[ ] Buy fruit"],
    ["– Pack bag\n– Call Jo\n– Send the", "– Pack bag\n– Call Jo"],
    ["- [ ] Pack bag\n- [x] Call Jo\n- [ ] Se", "- [ ] Pack bag\n- [x] Call Jo"],
    ["- Pack bag\n- Call Jo\nThen return the", "- Pack bag\n- Call Jo"],
    ["- Pack bag\n- Call Jo\n  Smith and", "- Pack bag"],
    ["- Pack bag\n- Call Jo and\nthen return the", "- Pack bag"],
    ["- Pack bag\n- Call Jo,\nAna and", "- Pack bag"],
    ["- לארוז תיק\n- להתקשר לדנה\nואז לחזור אל", "- לארוז תיק\n- להתקשר לדנה"],
    ["Tea first\n## Then\nWalk and", "Tea first"],
    ["| a | b |\n|---|---|\n| Tea | 8 |\n| Wa", "| a | b |\n|---|---|\n| Tea | 8 |"],
    ["It costs 14.3 and", ""],
    ["All done.", "All done."],
    ['A.\n```openui\nroot = Card("a", "b")\n```', 'A.\n```openui\nroot = Card("a", "b")\n```'],
  ]) expect(wholeSentences(cut)).toBe(whole);
  expect(withoutOpenCard('Hi.\n```openui\nroot = Card("a')).toBe("Hi.");
  expect(withoutOpenCard("Hi.\n```js\nx")).toBe("Hi.\n```js\nx");
  expect([hasWords(""), hasWords("[S1] **"), hasWords("👍"), hasWords("כן")]).toEqual([false, false, true, true]);
  expect(didNotCome("hello")).not.toBe(didNotCome("שלום"));
});
test("the provider's word for it is read: words are trimmed, JSON is left as it came, and thinking alone is no error", async () => {
  const ask = (content: string | null, finish_reason: string, json = false) =>
    chat({ userId: "u", model: "m", intensity: "fast", json, messages: [{ role: "user", content: "hi" }] }, {
      env: { DEEPINFRA_API_KEY: "not-a-key" },
      sleep: async () => {},
      fetch: async () => Response.json({ choices: [{ message: { content }, finish_reason }], usage: {} }),
    });
  expect(await ask("One. Two and", "length")).toMatchObject({ text: "One.", cut: true });
  expect(await ask('{"a": "One. Tw', "length", true)).toMatchObject({ text: '{"a": "One. Tw', cut: true });
  expect(await ask(null, "length")).toMatchObject({ text: "", cut: true });
  expect(await ask("One. Two and", "stop")).toMatchObject({ text: "One. Two and" });
  expect((await ask("One.", "stop")).cut).toBeUndefined();
  await expect(ask(null, "stop")).rejects.toMatchObject({ code: "bad_response" });
});
test("a block in any fence is whole or gone", () => {
  for (const [cut, whole] of [
    ["Done.\n~~~text\nunfinished.", "Done."],
    ["Done.\n````md\n```js\na.\n```\nstill open.", "Done."],
    ["Done.\n```js\n~~~\na.", "Done."],
    ["Done.\n~~~text\nfinished.\n~~~", "Done.\n~~~text\nfinished.\n~~~"],
    ["Done.\n````md\n```js\na.\n```\n````\nMore. And", "Done.\n````md\n```js\na.\n```\n````\nMore."],
    ["It costs ~~10~~ 8. And", "It costs ~~10~~ 8."],
  ]) expect([cut, wholeSentences(cut)]).toEqual([cut, whole]);
});

test("a fence closes within its own quotation and list item", () => {
  for (const block of [
    "~~~text\n> ~~~\nmore\n~~~",
    "> ~~~text\n> > ~~~\n> more\n> ~~~~",
    "- ~~~text\n  > ~~~\n  more\n  ~~~",
    "1. Example\n   - Item\n     ~~~text\n     more\n     ~~~",
    "> - ```text\n>   more\n>   ```",
  ]) {
    const answer = "Done.\n" + block;
    expect(wholeSentences(answer)).toBe(answer);
    expect(wholeSentences(answer.slice(0, answer.lastIndexOf("\n")))).toBe("Done." + (block.startsWith("1.") ? "\n1. Example\n   - Item" : ""));
  }
  for (const block of ["> ~~~\n> more\n~~~", "- ~~~\n  more\n~~~", "- ~~~\n  more\n- ~~~", "~~~\n    ~~~", "> ~~~\n> more\n> > ~~~"])
    expect(wholeSentences("Done.\n" + block)).toBe("Done.");
});
