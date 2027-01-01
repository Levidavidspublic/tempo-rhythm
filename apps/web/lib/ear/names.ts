// The person's own names help to spell. They are read from what this page already holds and never leave it.
const common = new Set(("I I'm I'll A The My Our Your Call Ask Meet Tell Buy Get Go Do Make Send Write Read Plan Pay Book Move Take Pick Talk " +
  "Start Finish Clean Water Email Text Phone Check Find Fix Open Set Try Visit Order Return Clear Prepare Remind Add Put Turn Wash Cook " +
  "Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December").split(" "));

/** At most 24 short names, the newest first. English: words with a capital after the first word. Hebrew has none, so rare words of titles help. */
export function namesIn(titles: readonly string[], lang: "en" | "he") {
  const found = new Set<string>();
  for (const title of titles) {
    const words = lang === "he" ? title.match(/[\u05d0-\u05ea]{3,}/g) : title.trim().replace(/^\S+/, "").match(/\p{Lu}[\p{Ll}'’]+/gu);
    for (const word of words ?? []) if (!common.has(word)) found.add(word);
    if (found.size >= 24) break;
  }
  return [...found].slice(0, 24);
}

const sound = (word: string) => word.toLowerCase().replace(/[^a-z]/g, "").replace(/ph/g, "f").replace(/[ck]h?|q/g, "k")
  .replace(/(?!^)[aeiouyhw]/g, "").replace(/(.)\1+/g, "$1");
const asked = /\b(call|ask|meet|phone|text|email|message|visit|invite) ([a-z]+)\b(?! (?:one|more|other|body|longer))/gi;
/** "Call no on Thursday" becomes "Call Noa on Thursday", when Noa is one of the person's own names and sounds the same. */
export function spell(text: string, names: readonly string[]) {
  return text.replace(asked, (whole, verb: string, word: string) => {
    if (names.some((name) => name.toLowerCase() === word.toLowerCase())) return whole;
    const same = names.filter((name) => sound(name) === sound(word) && name[0].toLowerCase() === word[0].toLowerCase() &&
      Math.abs(name.length - word.length) <= 1);
    return same.length === 1 ? verb + " " + same[0] : whole;
  });
}
