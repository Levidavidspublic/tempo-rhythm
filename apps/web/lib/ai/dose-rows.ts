// A list for a trip often has "personal medication" in it. When a model writes that twice, every such row is taken out.
import { cardsOf } from "../openui/chat-artifact";
import { isStrong, medicineFree, namesMedicine } from "./dose";

const ROW = /^([ \t]*)(?:(\d{1,3})([.)])|[-*•+–—])[ \t]+|^([ \t]*)\[[ xX]?\][ \t]+/;
const LEAST = 3;
const depth = (line: string) => line.search(/\S/);

/** Only a heading can go as an empty one. Any other line is running text, and so is one that tells somebody what to do. */
const isHeading = (line: string) => {
  const t = line.trim();
  return (/:[\s*_]*$|^#|^\*\*.*\*\*$/.test(t) || (t.split(/\s+/).length <= 4 && !/[.!?][\s*_)"']*$/.test(t))) && !isStrong(t);
};
/** The lines of a text without its rows about a medicine, or null when too few are left or one is followed by its own prose. */
function textRows(text: string): string | null {
  const lines = text.split("\n");
  const full = lines.filter((line) => line.trim());
  // Short lines without a mark, and nothing else but headings: each one is a row.
  const bare = !full.some((line) => ROW.test(line)) && full.every((line) => /:\s*$/.test(line) || (/^[^.:!?|#*`]{1,40}$/.test(line.trim()) && line.trim().split(/\s+/).length <= 6));
  const isRow = (line: string) => (bare ? !!line.trim() && !/:\s*$/.test(line) : ROW.test(line));
  const gone = lines.map((line) => isRow(line) && namesMedicine(line));
  if (!gone.includes(true)) return text;
  // What stands deeper under such a row goes with it. Prose right behind it leans on it.
  let under = -1;
  for (const [n, line] of lines.entries()) {
    if (gone[n]) under = depth(line);
    else if (!line.trim()) continue;
    else if (under >= 0 && depth(line) > under) gone[n] = true;
    else {
      if (under >= 0 && lines[n - 1].trim() && !isRow(line) && !/^\s*(?:#|\*\*)|:\s*$/.test(line)) return null;
      under = -1;
    }
  }
  // A heading, also one that is a row, goes when all that stood under it is gone. The last ones first.
  for (let n = lines.length - 1; n >= 0; n--) {
    const line = lines[n];
    if (gone[n] || !line.trim() || (isRow(line) && !/:[\s*_]*$/.test(line)) || !isHeading(line)) continue;
    const next = lines.findIndex((other, i) => i > n && other.trim());
    if (next < 0 || !gone[next]) continue;
    const left = lines.findIndex((other, i) => i > n && other.trim() && !gone[i]);
    gone[n] = left < 0 || !isRow(lines[left]) || (isRow(line) && depth(lines[left]) <= depth(line));
  }
  // The numbers behind a row that is gone close up, for each depth and until its list begins again.
  const lists = new Map<number, { last: number; less: number }>();
  const out = lines.flatMap((line, n) => {
    const row = bare ? null : ROW.exec(line);
    if (row) for (const at of lists.keys()) if (at > depth(line)) lists.delete(at);
    if (row?.[2]) {
      const [number, was] = [Number(row[2]), lists.get(depth(line))];
      const list = { last: number, less: was && number > was.last ? was.less : 0 };
      lists.set(depth(line), list);
      if (gone[n]) list.less++;
      else if (list.less) return [line.replace(/\d{1,3}/, String(number - list.less))];
    } else if (/^#/.test(line)) lists.clear();
    return gone[n] ? [] : [line];
  });
  return out.filter(isRow).length < LEAST ? null : out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const STRING = '"(?:[^"\\\\\\n]|\\\\.)*"';
const LIST = new RegExp(`\\[\\s*${STRING}(?:\\s*,\\s*${STRING})*\\s*,?\\s*\\]`, "g");
/** The same for the items of a card. */
function cardRows(card: string): string | null {
  let few = false;
  const out = card.replace(LIST, (list) => {
    const items = list.match(new RegExp(STRING, "g")) ?? [];
    const kept = items.filter((item) => !namesMedicine(item.slice(1, -1)));
    if (kept.length === items.length) return list;
    few ||= kept.length < LEAST;
    return `[${kept.join(", ")}]`;
  });
  return few || (out !== card && /\bTable\b|\[\s*\[/.test(card)) ? null : out;
}

/** What is left of an answer without its rows about a medicine. Empty when that is not enough, or names one elsewhere. */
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
