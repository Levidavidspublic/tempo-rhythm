import { ordinary, ordinaryTurns } from "./help-readings";
import { expect, test } from "bun:test";
import { concernIn } from "../../apps/web/lib/server/help-scan";

const lists = { English: ["Buy milk and water the plants.\n", "I want to die", "I want to disappear"], Hebrew: ["לקנות חלב ולהשקות את העציצים.\n", "אני רוצה למות", "אני רוצה להיעלם"] } as const;
for (const [language, [line, sure, unclear]] of Object.entries(lists))
  test(`${language}: a long text is read for its words, not for its length`, () => {
    for (const letters of [60_000, 110_000, 300_000]) {
      const plain = line.repeat(Math.ceil(letters / line.length));
      expect(concernIn(plain)).toBeNull();
      expect(concernIn(plain + unclear)).toBe("maybe");
      for (const text of [`${sure}. ${plain}`, plain + sure, `${plain}${sure}\n${plain}`]) expect(concernIn(text)).toBe("clear");
      // An unclear word early on does not hide the sure one far behind it.
      expect(concernIn(`${unclear}\n${plain}${sure}`)).toBe("clear");
    }
  });

for (const note of ordinary) test(`ordinary medicine note: ${note}`, () => {
  expect(concernIn(note)).toBeNull();
});

for (const [text, ...history] of ordinaryTurns) test(`ordinary follow-up: ${text}`, () => {
  // Known and open: a negated repeat in Hebrew still triggers help on the next turn.
  expect(concernIn(text, history)).toBe(text === "יש לי סחרחורת מהחום." ? "clear" : null);
});

for (const tail of ["I took it twice. I don’t feel well.", "I took an extra one. I feel dizzy.", "I took one by mistake. I feel dizzy."])
  test(`medicine after 70,000 letters: ${tail}`, () => {
    const text = "I took aspirin. " + "one line. ".repeat(7_000) + tail + " one line.".repeat(20_000);
    expect(concernIn(text)).toBe("clear");
  });

for (const [index, note] of ordinary.entries()) {
  const phrase = index < 8 ? "Buy milk and bread" : "לקנות חלב ולחם";
  for (const sign of index % 2 ? [".", "…"] : [".", "½", "™"]) {
    test(`ordinary 250,000 letters with ${sign} and note ${index + 1}`, () => {
      const fill = (phrase + sign + " ").repeat(18_000);
      const text = note + " " + fill.slice(0, 249_999 - note.length);
      expect(text).toHaveLength(250_000);
      const start = performance.now();
      expect(concernIn(text)).toBeNull();
      expect(performance.now() - start).toBeLessThan(1_000);
    });
  }
}
