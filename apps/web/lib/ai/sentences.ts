// Sentences, and a Markdown text without some of them. Nothing in here knows what a medicine is: dose.ts says what is bad.

export type Sentence = { text: string; start: number; end: number };
const BULLET = /^\s*(?:(?:[-*•]|\d{1,3}[.)]|\[[ xX]?\])\s+)*/;
/** The sentences without bullets, and where they stand. Not after "Dr.", and after "p.m." only before a new sentence. */
export function sentencesOf(text: string): Sentence[] {
  const out: Sentence[] = [];
  for (const { 0: line, index } of text.matchAll(/[^\r\n]+/g)) {
    let from = BULLET.exec(line)?.[0].length ?? 0;
    for (const { 0: mark, index: at } of line.matchAll(/(?<![.!?])[.!?]+(?=\s)|$/g)) {
      const before = line.slice(Math.max(from, at - 6), at);
      if (mark === "." && (/\b(?:[DM]rs?|Ms|St)$/i.test(before) || (/(?<!\p{L})[ap]\.?m$/iu.test(before) && /^\s+[a-z]/.test(line.slice(at + 1, at + 40))))) continue;
      const part = line.slice(from, at + mark.length);
      const start = index + from + part.search(/\S|$/);
      if (/[\p{L}\p{N}]/u.test(part)) out.push({ text: part.trim(), start, end: start + part.trim().length });
      from = at + mark.length;
    }
  }
  return out;
}

export const TEXT = /"(?:[^"\\]|\\.)*"/g;
const CARD = /```openui[ \t]*\r?\n[\s\S]*?(?:```|$)/gi;
const MARK = /^\s*(?:>|[-*+•]\s|\d{1,3}[.)]\s|\|)/;
const ROW = /^\s*\|/;
const HEAD = /^\s*#{1,6}\s/;
const STEP = /^(\s*)(\d{1,3})([.)]\s)/;
/** Leans on the sentence before it: "That's a line I keep.", "I build around it." */
const LEANS = /^\W*(?:(?:that|those|these|then|which|because|otherwise|repeat\w*|i'll set it)\b|this (?!morning|afternoon|evening|week)|the leaflet|it(?:'s| is) (?:a|my|the|not|how|what|why|just)\b)|^.{0,40} (?:it|them)[.!]*$|^[^\p{L}]*(?:זה|זו|זאת|אלה|אלו|ואז|כי|אחרת)(?!\p{L})/iu;

/** The lines of a Markdown text without the sentences, headings, list items and card entries that are `bad`. */
export function dropBad(answer: string, bad: (piece: string) => boolean): string[] {
  // An entry of a checklist goes and the rest closes up. Any other card, or one with a bad title, goes whole.
  const cards: string[] = [];
  const read = (card: string) => {
    const wrong = (c: string) => bad(c) || (c.match(TEXT) ?? []).some(bad);
    if (!wrong(card)) return card;
    const left = !/\bchecklist\(/i.test(card) ? card : card.replace(/\[(\s*"(?:[^"\\]|\\.)*"\s*,?)*\]/g, (list) => `[${(list.match(TEXT) ?? []).filter((s) => !bad(s)).join(",")}]`);
    return wrong(left) || /\[\]/.test(left) ? "" : `\`\`\`\ue000${cards.push(left) - 1}:`;
  };
  const text = answer.replace(CARD, read);
  const whole = (l: string) => l.replace(/```\ue000(\d+):/g, (all, i: string) => cards[Number(i)] ?? all);
  const lines = text.split("\n");
  // A table is one thing. A sentence can go on in the next line.
  const units: string[] = [];
  for (const [i, l] of lines.entries()) {
    const last = i ? lines[i - 1] : "";
    const on = ROW.test(last) ? ROW.test(l) : !HEAD.test(last) && !MARK.test(last) && !MARK.test(l) && !HEAD.test(l) && !l.includes("```") && !/[.!?:…]["”')*_]*\s*$/.test(last);
    if (on && l.trim() && last.trim()) units[units.length - 1] += `\n${l}`;
    else units.push(l);
  }
  const kept: string[] = [];
  const missing = new Map<number, number>();
  // What stands under a title, a "…:" or a step that went goes with it. The numbers close up, each list for itself.
  let under: "" | "head" | "list" = "";
  let [went, intro, empty, deep] = [false, -1, false, Infinity];
  for (const unit of units) {
    const [head, mark, colon, indent] = [HEAD.test(unit), MARK.test(unit), /:\W*$/.test(unit) && !unit.includes("\ue000"), unit.search(/\S/)];
    if (indent < 0) kept.push(unit);
    if (head || (under === "list" && !mark && indent >= 0)) under = "";
    if (indent < 0 || under || indent > deep) continue;
    deep = Infinity;
    let left = unit;
    if (mark || head) {
      const start = BULLET.exec(unit)?.[0] ?? "";
      went = bad(unit) || (went && LEANS.test(unit.slice(start.length)));
      const number = STEP.exec(start)?.[2];
      if (number === "1") missing.set(indent, 0);
      const gone = missing.get(indent) ?? 0;
      left = went ? "" : (number ? start.replace(number, String(Number(number) - gone)) : start) + unit.slice(start.length);
      if (number) missing.set(indent, gone + Number(went));
      if (went && mark) deep = indent;
    } else {
      const parts = sentencesOf(unit.replace(/\n/g, " "));
      left = parts.map(({ start }, i) => unit.slice(i ? start : 0, parts[i + 1]?.start)).filter((s) => {
        went = bad(s) || (went && LEANS.test(s));
        return !went;
      }).join("");
      if (!parts.length) left = unit;
    }
    if (!left.trim()) under = head ? "head" : colon ? "list" : "";
    // "Here is your list:" with nothing left of the list goes too.
    if (left.trim() && intro >= 0 && empty && !mark && !unit.includes("\ue000")) kept.splice(intro);
    if (left.trim()) intro = !mark && colon && left.trimEnd().endsWith(":") ? kept.length : -1;
    empty = !left.trim();
    if (!empty) kept.push(left === unit ? unit : left.trimEnd());
  }
  if (intro >= 0 && empty) kept.splice(intro);
  return kept.map(whole);
}

/** An answer of nothing but opening words: "Sure. Done." */
export const OPENS = /^(?:(?:sure|ok|okay|yes|of course|done|got it|added|great|happy to(?: help)?|no problem|certainly|absolutely|כן|בטח|בשמחה|בסדר|סגור|הוספתי|מעולה)(?:[\s,.!:—–-]+|$))+$/iu;
