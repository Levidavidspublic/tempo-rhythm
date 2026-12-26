/** A name in every form: any mark or nothing between its parts, and a plural. */
export const english = (names: string) => `(?:${names.replaceAll(" ", "[ /-]{0,3}").replace(/y(?=\|)/g, "(?:y|ies)")})(?:e?s)?`;
/** "My" to "their". */
const MY = "(?:י{0,2}(?:נו|[ךוה]|[כה][םן])|יי?|[םן])";
/** With the plural, and "my" behind both. */
export const he = (names: string) => names.split("|").map((name) => {
  const [stem, end] = [name.slice(0, -1).replaceAll(" ", "[ /-]{0,3}[הל]{0,2}"), name.slice(-1)];
  return end === "ה" ? `${stem}(?:ה|ו?ת${MY}?)` : `${stem}[${end}${{ ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" }[end] ?? ""}](?:ים|(?:ות)?${MY}|ות)?`;
}).join("|");
/** Two patterns: one for both languages reads every word twice. */
export const words = (en: string, hebrew: string) => {
  const [a, b] = [new RegExp(`\\b(?:${en})\\b`), new RegExp(`(?<!\\p{L})[ושהבלכמ]{0,3}(?:${hebrew})(?!\\p{L})`, "u")];
  return { test: (t: string) => a.test(t) || (/[א-ת]/.test(t) && b.test(t)) };
};
/** For words with two meanings. */
export const TAKE = "(?:תי?)?קחי?|קחו|לקח\\p{L}*|בלע\\p{L}*|בולעת?|ליטול|לבלוע|נטל\\p{L}*|נוטלת?|לוקח(?:ת|ים|ות)?";
/** Every form of both. */
export const SWALLOW = `${TAKE}|[אתני]{1,2}קח[יו]?|(?:תי?)?קחנה|(?:[אתל]י?|ני|יי?)?ט(?:ול(?:נה)?|ל[יו])|נוטל(?:ים|ות)|בולע(?:ים|ות)|[אתינ]בלע(?:[יו]|נה)?`;
/** "שתי" is a number, and a verb only directly before what one drinks: "שתי את הסירופ". */
const DRINK_YOU = "שתי(?= (?:את|סירופ|כדור)(?!\\p{L}))";
/** With to drink. */
export const TAKE_HE = `${SWALLOW}|[אתינ]שת[היו]|שות(?:ה|ים|ות)|שתת?ה|שתו|שתי(?:ת[יםן]?|נו)|ת?שתינה|לשתות|${DRINK_YOU}`;
export const DRANK = `(?!שתי(?:י?ם)?(?!\\p{L}))ש(?:ות|ת)\\p{L}*|${DRINK_YOU}`;
