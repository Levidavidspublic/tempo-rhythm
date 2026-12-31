import { describe, expect, it } from "bun:test";
import { markedRanges, partToMark, splitMarked } from "./read-along";
import { MAX_SENTENCE_CHARS, MAX_SENTENCES, sentencesOf } from "./sentences";
import { speakable } from "./speakable";

describe("Sentences for reading aloud", () => {
  it("splits complete sentences and keeps their punctuation", () => {
    expect(sentencesOf("Hello there. How are you? Fine!")).toEqual([
      "Hello there.",
      "How are you?",
      "Fine!",
    ]);
    expect(sentencesOf("  One line.\n\nNext line.  ")).toEqual(["One line.", "Next line."]);
    expect(sentencesOf("")).toEqual([]);
    expect(sentencesOf(null)).toEqual([]);
  });

  it("does not split a decimal, and keeps three dots together", () => {
    expect(sentencesOf("It costs 3.50 a day.")).toEqual(["It costs 3.50 a day."]);
    expect(sentencesOf("Now wait... then go.")).toEqual(["Now wait...", "then go."]);
  });

  it("cuts very long text between words, and reads long answers past 30 sentences", () => {
    const long = sentencesOf(`${"word ".repeat(400)}end.`);
    expect(long.length).toBe(5);
    for (const piece of long) expect(piece.length).toBeLessThanOrEqual(MAX_SENTENCE_CHARS);
    expect(sentencesOf("Hi. ".repeat(80)).length).toBe(80);
    expect(sentencesOf("Hi. ".repeat(MAX_SENTENCES + 50)).length).toBe(MAX_SENTENCES);
    expect(sentencesOf("Hi. ".repeat(80), 30).length).toBe(30);
  });
});

describe("Follow along while it reads", () => {
  it("marks the sentence being read, and nothing once it stops", () => {
    const parts = splitMarked("One. Two? Three!");
    expect(parts.map((_, i) => partToMark(parts, i, true))).toEqual([0, 1, 2]);
    expect(partToMark(parts, 1, false)).toBe(-1);
    expect(partToMark(parts, 3, true)).toBe(-1);
    expect(partToMark([], 0, true)).toBe(-1);
  });

  it("finds each sentence in the original text, spaces and line breaks included", () => {
    const text = "  Hi\t there.\n\nHi there.  ";
    const found = markedRanges(text, splitMarked(text)).map((r) => text.slice(r.start, r.end));
    expect(found).toEqual(["Hi\t there.", "Hi there."]);
  });
});

describe("Words for the ear", () => {
  it("says units, ranges, fractions and links as words", () => {
    expect(speakable("Mix 200 g flour")).toBe("Mix 200 grams flour");
    expect(speakable("Rest 5-10 min")).toBe("Rest 5 to 10 minutes");
    expect(speakable("Add 1½ tsp salt")).toBe("Add 1 and a half teaspoons salt");
    expect(speakable("Add 2 1/4 cm")).toBe("Add 2 and a quarter centimetres");
    expect(speakable("Add ½ tsp salt")).toBe("Add half teaspoon salt");
    expect(speakable("See https://example.com/a")).toBe("See the link");
  });

  it("drops marks that mean nothing aloud", () => {
    expect(speakable("**Bold** and `code`")).toBe("Bold and code");
  });
});
