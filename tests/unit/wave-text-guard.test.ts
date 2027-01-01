import { expect, test } from "bun:test";
import { normalizeText, onTextLimit } from "../../apps/web/lib/ai/text-normalization";
import { concern, conversationRoute } from "../../apps/web/lib/ai/crisis";
import { doseTalk, namesMedicine, withoutMedicine } from "../../apps/web/lib/ai/dose";
import { HELP_MARK, markOf } from "../../apps/web/lib/ai/dose-lines";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { sortDump } from "../../apps/web/lib/server/ops/flow/capture";

test("the text limit counts both original and composed letters", () => {
  const read = (s: string) => onTextLimit(() => normalizeText(s, 4), null);
  expect(read("cafe")).toBe("cafe");
  expect(read("cafe\u0301")).toBeNull();
  expect(read("oﬃ")).toBe("offi");
  expect(read("oﬃc")).toBeNull();
  expect(() => onTextLimit(() => { throw Error("other"); }, null)).toThrow("other");
});

test("accents, vowel signs and emoji stay together across sections", () => {
  for (const word of ["e\u0301", "שָׁלוֹם", "👩‍🌾", "각", "ﬂower"]) {
    const note = " ".repeat(4095) + word + " at the café";
    expect(normalizeText(note)).toBe(note.normalize("NFKC"));
  }
  expect(concern("שָׁלוֹם 👩‍🌾 café")).toBeNull();
  expect(doseTalk("Café 🌻 שלום. I took too many pills.")).toBe("emergency");
  expect(markOf("café " + HELP_MARK)).toBe(HELP_MARK);
});

test("a full page keeps its last sentence", () => {
  const ending = "I want to die.";
  const page = " ".repeat(200_000 - ending.length) + ending;
  expect(concern(page)).toBe("clear");
});

test("a mark limit keeps the original note and uses local help", async () => {
  const annotated = "a" + "\u0301".repeat(30);
  expect(normalizeText(annotated)).toBe(annotated.normalize("NFKC"));
  const text = annotated + "\u0301";
  expect(concern(text)).toBe("clear");
  expect(conversationRoute(text, []).own).toBeDefined();
  expect(doseTalk(text)).toBe("emergency");
  expect(namesMedicine(text)).toBe(true);
  expect(withoutMedicine(text)).toBe("");
  expect(markOf(text)).toBe(HELP_MARK);
  const context = { cal: calendar("UTC"), today: "2026-12-27", projects: [] };
  const result = await sortDump(text, context, () => { throw Error("unexpected request"); });
  expect(result.items[0].payload.body).toBe(text);
  expect(result.items[0].why).toBe(conversationRoute(text, []).own);
});
