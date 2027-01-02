// An answer that ran out of room (finish_reason "length"). It ends at its last whole sentence or line, and a card
// that has no end is no card.

import { endsAt } from "./sentences";

export { withoutOpenCard } from "../openui/chat-artifact";

// A quotation repeats its marker. A list item continues at its content column.
type Container = ">" | number;
const QUOTE = /^ {0,3}> ?/;
const LIST = /^ {0,3}(?:[-*+]|\d{1,9}[.)]) {1,4}/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** Takes away a block that was opened and never closed. */
export function withoutOpenBlock(text: string): string {
  let open: { mark: string; at: number } | null = null;
  const parents: Container[] = [];
  let at = 0;
  for (const raw of text.split("\n")) {
    const start = at;
    at += raw.length + 1;
    let line = raw.replace(/\r$/, "").replaceAll("\t", "    ");
    if (!line.trim()) continue;
    let depth = 0;
    for (const parent of parents) {
      const prefix = parent === ">" ? QUOTE.exec(line)?.[0] : " ".repeat(parent);
      if (!prefix || !line.startsWith(prefix)) break;
      line = line.slice(prefix.length);
      depth++;
    }
    if (open) {
      // Additional quotation or list markers here are part of the code.
      const close = depth === parents.length && FENCE.exec(line);
      if (close && close[1].startsWith(open.mark) && !close[2].trim()) open = null;
      continue;
    }
    parents.length = depth;
    for (;;) {
      const prefix = QUOTE.exec(line)?.[0] ?? LIST.exec(line)?.[0];
      if (!prefix) break;
      parents.push(prefix.includes(">") ? ">" : prefix.length);
      line = line.slice(prefix.length);
    }
    const fence = FENCE.exec(line);
    if (fence) open = { mark: fence[1], at: start };
  }
  return open ? text.slice(0, open.at).trimEnd() : text;
}

const QUOTED = /^[ \t]*(?:>[ \t]?)+/gm;
const ITEM = /^[ \t]*(?:(?:[-*+•–—]|\d{1,3}[.)])(?:[ \t]+\[[ xX]?\])?|\[[ xX]?\])[ \t]/;
/** What a line is, without the ">" of a quotation. */
const kindOf = (line: string) => (!line.trim() ? "empty" : /^[ \t]*(?:#{1,6}[ \t]|\||```|~~~)/.test(line) ? "block" : ITEM.test(line) ? "item" : "words");
/**
 * The line breaks that are an end: at a heading, a row, a block or an empty line, and before an item. Behind an item too,
 * unless the next line goes on with it: with an indent, a small letter, or after a comma or an abbreviation.
 */
function lineEnds(text: string): Set<number> {
  const ends = new Set<number>();
  const lines = text.replace(QUOTED, "").split("\n");
  let [at, inItem] = [-1, false];
  for (const [n, raw] of text.split("\n").entries()) {
    at += raw.length + 1;
    const [line, next] = [lines[n].trimEnd(), lines[n + 1]];
    const kind = kindOf(line);
    inItem = kind === "item" || (kind === "words" && inItem && !ends.has(at - raw.length - 1));
    if (next === undefined) break;
    const goesOn = /^(?:[ \t]|\p{Ll})/u.test(next) || line.endsWith(",") || (line.endsWith(".") && !endsAt(line, line.length - 1));
    if (kind === "block" || kindOf(next) !== "words" || (inItem && !goesOn)) ends.add(at);
  }
  return ends;
}

/** Up to the last whole sentence, list line or block. Empty when there is none. */
export function wholeSentences(answer: string): string {
  const text = withoutOpenBlock(answer);
  if (text !== answer && !text) return "";
  // The marks of a quotation are spaces here, so every sign keeps its place.
  const read = text.replace(QUOTED, (marks) => " ".repeat(marks.length));
  const ends = lineEnds(text);
  let end = 0;
  for (const hit of read.matchAll(/(?:(?<!^[ \t]*\d{1,3})[.!?…]["”')*\]_]*(?=\s|$)|(?:```|~~~)(?=\s*$)|\n)/gm)) if (hit[0] === "\n" ? ends.has(hit.index) : hit[0][0] !== "." || endsAt(read, hit.index)) end = hit.index + hit[0].length;
  // Drop trailing empty items and titles, examining only the last remaining line.
  const lines = (text === answer ? text.slice(0, end) : text).split("\n");
  const emptyItem = /^[ \t>]*(?:#[^\n]*|(?:\d{1,3}[.)]|[-*+•–—])?(?:[ \t]*\[[ xX]?\])?)$/;
  while (lines.length) {
    const last = lines.pop()!.trimEnd();
    if (emptyItem.test(last)) continue;
    const words = last.replace(/(?:^|(?<=[.!?…]\s))[^.!?…]*:$/, "").trimEnd();
    if (words !== last && emptyItem.test(words)) continue;
    lines.push(words);
    break;
  }
  return lines.join("\n");
}

/** For an answer with no words at all. Nothing is remembered from it. */
export const didNotCome = (said: string) =>
  /\p{Script=Hebrew}/u.test(said)
    ? "התשובה לא הגיעה. אפשר לשאול שוב."
    : "My answer did not come through. Please ask again.";
/** Are there words in it, next to source marks and Markdown? */
export const hasWords = (text: string) => /[\p{L}\p{N}\p{So}]/u.test(text.replace(/\[S\d{1,2}\]/g, ""));
