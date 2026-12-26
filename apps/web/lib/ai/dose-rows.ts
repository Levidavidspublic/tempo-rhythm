// A list for a trip often has "personal medication" in it. When a model writes that twice, only such rows are taken out.
import { cardsOf } from "../openui/chat-artifact";
import { medicineFree, namesMedicine } from "./dose";

const ROW = /^([ \t]*)(?:(\d{1,3})([.)])|[-*•+–—])[ \t]+|^([ \t]*)\[[ xX]?\][ \t]+/;
const LEAST = 3;
/** Every word of a row that may go is one of these, so nothing else is lost with it. */
const BARE = new Set("medicine medicines medication medications meds pills tablets vitamins vitamin supplements prescription prescriptions first aid kit personal regular daily basic small any my your own the a and or of for if needed trip travel תרופות תרופה אישיות אישית קבועות קבועה ויטמינים ויטמין תוספים תוספי תזונה מרשם מרשמים כדורים ערכת ערכה תיק עזרה ראשונה קטנה קטן בסיסית בסיסי אישי או אם יש צריך לפי הצורך שלי שלך שלכם לטיול לדרך עם של".split(" "));
const isBare = (row: string) => (row.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).every((word) => BARE.has(word) || BARE.has(word.replace(/^[והל]/, "")));

/** The lines of a text without its bare rows about a medicine, or null when one stands anywhere else. */
function textRows(text: string): string | null {
  const lines = text.split("\n");
  // Short lines without a mark, and nothing else: each one is a row.
  const plain = lines.filter((line) => line.trim());
  if (plain.length > LEAST && plain.every((line) => /^[^\d.:!?|#*`-]{1,40}$/.test(line.trim()) && line.trim().split(/\s+/).length <= 4)) {
    const kept = plain.filter((line) => !namesMedicine(line));
    return kept.length < LEAST || plain.some((line) => namesMedicine(line) && !isBare(line)) ? null : kept.join("\n");
  }
  const out: string[] = [];
  let [gone, indent, last] = [0, "", 0];
  for (const [n, line] of lines.entries()) {
    const row = ROW.exec(line);
    if (namesMedicine(line)) {
      const next = lines[n + 1] ?? "";
      // Not a row, one that says more, or one that goes on in the next line.
      if (!row || !isBare(line.slice(row[0].length)) || (next.trim() && !(ROW.test(next) && next.search(/\S/) <= line.search(/\S/)) && !/^\s*(?:#|\*\*|```|~~~)/.test(next))) return null;
      if (row[2]) [gone, indent, last] = [gone + 1, row[1], Number(row[2])];
      out.push("\0");
      continue;
    }
    // The numbers behind a row that is gone close up, until another list begins.
    if (gone && row?.[2] && row[1] === indent) {
      if (Number(row[2]) <= last) gone = 0;
      last = Number(row[2]);
      out.push(gone ? line.replace(/\d{1,3}/, String(last - gone)) : line);
    } else {
      if (/^#/.test(line)) gone = 0;
      out.push(line);
    }
  }
  if (!out.includes("\0")) return text;
  const kept = out.filter((line, n) => {
    if (line === "\0") return false;
    // A heading that has only lost rows under it goes with them.
    if (ROW.test(line) || !line.trim() || out[n + 1 + out.slice(n + 1).findIndex((l) => l.trim())] !== "\0") return true;
    const rest = out.slice(n + 1).filter((l) => l.trim());
    const end = rest.findIndex((l) => l !== "\0");
    return end >= 0 && ROW.test(rest[end]);
  });
  return kept.filter((line) => ROW.test(line)).length < LEAST ? null : kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const STRING = '"(?:[^"\\\\\\n]|\\\\.)*"';
const LIST = new RegExp(`\\[\\s*${STRING}(?:\\s*,\\s*${STRING})*\\s*,?\\s*\\]`, "g");
/** The same for the items of a card. A table, a title or a text about a medicine is no item. */
function cardRows(card: string): string | null {
  if (!namesMedicine(card) && !(card.match(new RegExp(STRING, "g")) ?? []).some((one) => namesMedicine(one.slice(1, -1)))) return card;
  if (/\bTable\b|\[\s*\[/.test(card)) return null;
  let bad = false;
  const out = card.replace(LIST, (list) => {
    const items = list.match(new RegExp(STRING, "g")) ?? [];
    const kept = items.filter((item) => !namesMedicine(item.slice(1, -1)));
    if (kept.length === items.length) return list;
    bad ||= kept.length < LEAST || items.some((item) => !kept.includes(item) && !isBare(item.slice(1, -1)));
    return `[${kept.join(", ")}]`;
  });
  return bad ? null : out;
}

/** What is left of an answer without its bare rows about a medicine. Empty when that is not enough, or not clean. */
export function withoutRows(answer: string): string {
  const parts: (string | null)[] = [];
  let at = 0;
  for (const { start, end } of cardsOf(answer)) {
    parts.push(textRows(answer.slice(at, start)), cardRows(answer.slice(start, end)));
    at = end;
  }
  parts.push(textRows(answer.slice(at)));
  if (parts.includes(null)) return "";
  // Between the parts a line break stays, also where the end of a text was trimmed.
  const out = parts.filter((part) => part?.trim()).map((part) => part?.trim()).join("\n\n");
  return medicineFree([out]).length ? out : "";
}
