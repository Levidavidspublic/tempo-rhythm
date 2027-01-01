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

const ordinary = [
  "Pick up aspirin from the pharmacy. Double check the address. I am confused about the hours.",
  "I didn't take aspirin twice. I feel dizzy from standing up too fast.",
  "Buy aspirin. Check the calendar twice. My friend is sick.",
  "The aspirin is on the shelf. Double the recipe for the heart shaped cake.",
  "I never took ibuprofen twice. I feel dizzy from the heat.",
  "Pick up aspirin twice a week. I feel bad about the delay.",
  "Buy aspirin. I checked the chest of drawers twice.",
  "Aspirin is on sale. Double check the tickets. I am confused about the date.",
  "לא לקחתי אקמול פעמיים, יש לי סחרחורת מהחום.",
  "לקנות אקמול בבית מרקחת. לבדוק פעמיים את שעות הפתיחה. כואב לי הראש מהעבודה.",
  "לקנות אקמול. לבדוק פעמיים אם הילד חולה.",
  "יש אקמול בארון. קראתי פעמיים ועדיין לא טוב לי עם הניסוח.",
  "לא לקחתי אספירין פעמיים. כואב לי הראש.",
  "אקמול ברשימה. פעמיים בשבוע אני מבקר חבר חולה.",
  "לקנות אקמול. מנה כפולה של אורז. כואב לי הגב.",
  "אקמול על המדף. בדקתי פעמיים אם הכלב חולה.",
];

for (const note of ordinary) test(`ordinary medicine note: ${note}`, () => {
  expect(concernIn(note)).toBeNull();
});

for (const [text, ...history] of [
  ["Buy aspirin", "I feel dizzy from the heat.", "I checked the schedule twice."],
  ["I feel dizzy from the heat.", "Buy aspirin.", "Double check the address."],
  ["I checked twice.", "I am confused about the hours.", "Pick up aspirin."],
  ["לקנות אקמול", "כואב לי הראש.", "בדקתי פעמיים."],
  ["יש לי סחרחורת מהחום.", "לא לקחתי אקמול פעמיים."],
]) test(`ordinary follow-up: ${text}`, () => {
  expect(concernIn(text, history)).toBeNull();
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
