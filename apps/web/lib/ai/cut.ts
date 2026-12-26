// An answer that ran out of room (finish_reason "length"). It ends at its last whole sentence or line, and a card
// that has no end is no card.

import { endsAt } from "./sentences";

/** Takes away a block that was opened and never closed. */
export function withoutOpenBlock(text: string): string {
  const fences = [...text.matchAll(/^[ \t]*```/gm)];
  return fences.length % 2 ? text.slice(0, fences[fences.length - 1].index).trimEnd() : text;
}

/** The same for a card only: also when nobody said that the answer was cut. */
export function withoutOpenCard(text: string): string {
  const at = text.toLowerCase().lastIndexOf("```openui");
  return at >= 0 && !text.includes("```", at + 9) ? text.slice(0, at).trimEnd() : text;
}

const ITEM = /^[ \t]*(?:[-*+•]|\d{1,3}[.)])[ \t]/;
/** Is this line break an end? Behind a heading or a row, and before an item, a heading, a row, a block or an empty line. Inside a sentence it is not. */
function lineEnds(text: string, at: number): boolean {
  const [line, next] = [text.slice(text.lastIndexOf("\n", at - 1) + 1, at), text.slice(at + 1).split("\n", 1)[0]];
  return /^[ \t]*[#|]/.test(line) || ITEM.test(next) || /^[ \t]*(?:$|[#|>]|```)/.test(next);
}

/** Up to the last whole sentence, list line or block. Empty when there is none. */
export function wholeSentences(answer: string): string {
  const text = withoutOpenBlock(answer);
  if (text !== answer && !text) return "";
  let end = 0;
  for (const hit of text.matchAll(/(?:(?<!^[ \t]*\d{1,3})[.!?…]["”')*\]_]*(?=\s|$)|```(?=\s*$)|\n)/gm)) if (hit[0] === "\n" ? lineEnds(text, hit.index) : hit[0][0] !== "." || endsAt(text, hit.index)) end = hit.index + hit[0].length;
  let out = (text === answer ? text.slice(0, end) : text).trimEnd();
  // A title, a bare number, or "Here is the list:" with nothing under it says nothing.
  for (let before = ""; before !== out; ) {
    before = out;
    out = out.replace(/(?:^|\n)[ \t]*(?:#[^\n]*|\d{1,3}[.)]|[-*+•])$/, "").replace(/(?:^|(?<=[.!?…]\s)|(?<=\n))[^\n.!?…]*:$/, "").trimEnd();
  }
  return out;
}

/** For an answer with no words at all. Nothing is remembered from it. */
export const didNotCome = (said: string) =>
  /\p{Script=Hebrew}/u.test(said)
    ? "התשובה לא הגיעה. אפשר לשאול שוב."
    : "My answer did not come through. Please ask again.";
/** Are there words in it, next to source marks and Markdown? */
export const hasWords = (text: string) => /[\p{L}\p{N}\p{So}]/u.test(text.replace(/\[S\d{1,2}\]/g, ""));
