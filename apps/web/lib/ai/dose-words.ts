// How the words of dose.ts are made: every form of a name, and the Hebrew verbs of taking.
/** A name in every form: any mark or nothing between its parts, and a plural. */
export const english = (names: string) => `(?:${names.replaceAll(" ", "[ /-]{0,3}").replace(/y(?=\|)/g, "(?:y|ies)")})(?:e?s)?`;
/** "My" to "their", with one yod or two. */
const MY = "(?:י{0,2}(?:נו|[ךוה]|[כה][םן])|יי?|[םן])";
/** With the plural, and "my" or "your" behind both. */
export const he = (names: string) => names.split("|").map((name) => {
  const [stem, end] = [name.slice(0, -1).replaceAll(" ", "[ /-]{0,3}ה?"), name.slice(-1)];
  return end === "ה" ? `${stem}(?:ה|ו?ת${MY}?)` : `${stem}[${end}${{ ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" }[end] ?? ""}](?:ים|(?:ות)?${MY}|ות)?`;
}).join("|");
/** Two patterns: one for both languages reads every word twice. */
export const words = (en: string, hebrew: string) => {
  const [a, b] = [new RegExp(`\\b(?:${en})\\b`), new RegExp(`(?<!\\p{L})[ושהבלכמ]{0,3}(?:${hebrew})(?!\\p{L})`, "u")];
  return { test: (t: string) => a.test(t) || (/[א-ת]/.test(t) && b.test(t)) };
};
/** To take, to swallow and to drink, by root: past, present, future, imperative and infinitive. "שתי" before a plural is "two". */
const PAST = "(?:תי|ת[םן]?|נו|ה|ו)?";
const NOW = "(?:ת|ים|ות)?";
export const TAKE_HE = `לקח${PAST}|לוקח${NOW}|(?:[אתנ]י?|יי?)?קח[יו]?|נטל${PAST}|נוטל${NOW}|(?:[אתל]י?|ני|יי?)?ט(?:ול|ל[יו])|בלע${PAST}|בולע${NOW}|[אתינ]?בלע[יו]?|לבלוע|שתי(?:ת[יםן]?|נו)|שתת?ה|שתו|שות(?:ה|ים|ות)|[אתינ]שת[היו]|לשתות|שתי(?! \\p{L}+(?:ות|ים)(?!\\p{L}))`;
