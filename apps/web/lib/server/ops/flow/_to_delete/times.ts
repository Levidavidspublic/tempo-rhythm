// Clock times in a person's words. Brain dump keeps a time for a medicine only when the person wrote it (lib/ai/dose.ts).

const EN = "one two three four five six seven eight nine ten eleven twelve".split(" ");
const HE = ["אחת", "שתיים", "שלוש", "ארבע", "חמש", "שש", "שבע", "שמונה", "תשע", "עשר", "אחת עשרה", "שתים עשרה"];
const HOUR = `\\d{1,2}|${EN.join("|")}|${HE.toReversed().join("|")}`;
/** "At 8", "8pm", "08:00", "20.00", "half past eight", "eight thirty", "ב-8", "בשמונה וחצי", "רבע לשמונה". */
const CLOCK = new RegExp(
  `(?<![\\p{L}\\d:.])(?:(?<to>quarter to |רבע ל-?)|(?<half>half past )|(?<past>quarter past )|(?<at>at |by |around |from |ב-? ?|ל-? ?|בשעה |לשעה ))?(?<h>${HOUR})(?:[:.](?<m>\\d\\d)|(?<thirty> thirty| וחצי)|(?<fifteen> fifteen| ורבע))?(?: ?(?<ap>[ap])\\.?m\\b\\.?|(?<clock> o'clock))?(?![\\p{L}\\d]|[:.]\\d)`,
  "gu",
);
const PM = /\b(?:afternoon|evening|tonight|night)\b|(?<!\p{L})[הב]?(?:ערב|לילה|צהריים|צהרים)(?!\p{L})/u;
const AM = /\bmorning\b|(?<!\p{L})[הב]?בוקר(?!\p{L})/u;

/** The minutes of the day that these words may mean. "At 8" alone is morning or evening. */
function timesIn(words: string): number[] {
  const text = words.normalize("NFKC").toLowerCase().replace(/[’׳]/g, "'").replace(/־/g, "-").replace(/\b(?:12 )?noon\b/g, "12:00").replace(/\bmidnight\b/g, "0:00");
  return [...text.matchAll(CLOCK)].flatMap(({ groups: g = {} }) => {
    // A bare number may be an amount.
    if (!(g.to || g.half || g.past || g.at || g.m || g.thirty || g.fifteen || g.ap || g.clock)) return [];
    const said = /\d/.test(g.h) ? Number(g.h) : (EN.includes(g.h) ? EN : HE).indexOf(g.h) + 1;
    const minute = g.m ? Number(g.m) : g.to ? -15 : g.half || g.thirty ? 30 : g.past || g.fifteen ? 15 : 0;
    if (said > 23 || minute > 59) return [];
    const [am, pm] = [said % 12, (said % 12) + 12].map((h) => h * 60 + minute);
    if (g.ap) return [g.ap === "a" ? am : pm];
    if (said > 12 || said === 0 || /^0\d/.test(g.h)) return [said * 60 + minute];
    if (PM.test(text) !== AM.test(text)) return [PM.test(text) ? pm : am];
    return [am, pm];
  });
}

/** Did the person write this time, "HH:MM", in any form? */
export function wroteTime(words: string, time: unknown): boolean {
  const [, h, m] = /^(\d{1,2}):(\d\d)$/.exec(String(time)) ?? [];
  return h !== undefined && timesIn(words).includes(Number(h) * 60 + Number(m));
}
export const wroteAnyTime = (words: string) => timesIn(words).length > 0;
