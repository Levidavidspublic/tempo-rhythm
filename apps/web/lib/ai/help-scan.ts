// Reads a text of any length for words of danger, one piece at a time, so memory stays bounded.
// A piece that is only long is not a match. A screen may import this file.
import { concern } from "./crisis";
import { markedAnswer } from "./dose";

const PIECE = 131_072;
/** Each piece begins with the end of the one before it, so words across a seam are read whole. */
const SEAM = 2_048;
/** So many words beside a cut decide nothing: "a dead" is no danger when "battery" comes next. */
const EDGE = 3;

export type Danger = { risk: "clear" | "maybe"; words: string };
type Risk = Danger["risk"] | null;

const isSpace = (text: string, i: number) => /\s/.test(text.charAt(i));
/** Where the last word before `end` begins. */
function wordBefore(text: string, end: number) {
  let i = end;
  while (i > 0 && isSpace(text, i - 1)) i--;
  while (i > 0 && !isSpace(text, i - 1)) i--;
  return i;
}
/** Where the second word after `start` begins. */
function wordAfter(text: string, start: number) {
  let i = start;
  while (i < text.length && !isSpace(text, i)) i++;
  while (i < text.length && isSpace(text, i)) i++;
  return i;
}
/** A place between two words near `end`, or `end` itself in a word that never stops. */
function cutAt(text: string, end: number) {
  for (let i = end; i > 0 && i > end - SEAM; i--) if (isSpace(text, i - 1)) return i;
  return end;
}
const weaker = (a: Risk, b: Risk): Risk => (!a || !b ? null : a === "clear" && b === "clear" ? "clear" : "maybe");

/** An older turn that is too long to read at once: its danger, or else its end. */
const shortTurn = (turn: string) =>
  turn.length <= PIECE ? turn : findDanger(turn)?.risk === "clear" ? markedAnswer("help", turn) : turn.slice(-PIECE);

export function dangerScan(earlier: readonly string[] = [], piece = PIECE) {
  const turns = earlier.slice(-3).map(shortTurn);
  let rest = "";
  /** `rest` begins in the middle of the text. */
  let inside = false;
  let found: Danger | null = null;
  const sure = () => found?.risk === "clear";
  function look(words: string, cutEnd: boolean) {
    let risk: Risk = concern(words, turns);
    // What stands beside a cut is read whole in the piece next to it. It counts here only without those last words.
    for (let i = 0, from = 0, to = words.length; risk && i < EDGE && (inside || cutEnd); i++) {
      if (cutEnd) {
        to = wordBefore(words, to);
        risk = weaker(risk, concern(words.slice(0, to), turns));
      }
      if (inside && risk) {
        from = wordAfter(words, from);
        risk = weaker(risk, concern(words.slice(from), turns));
      }
    }
    if (risk && (!found || risk === "clear")) found = { risk, words };
  }
  return {
    add(words: string) {
      if (sure()) return;
      rest += words;
      while (!sure() && rest.length > piece) {
        const cut = cutAt(rest, piece);
        look(rest.slice(0, cut), true);
        rest = rest.slice(cutAt(rest, cut - SEAM));
        inside = true;
      }
    },
    /** What was found up to now. `last` also reads what is left, `broken` when the text goes on behind it. */
    found(last = false, broken = false): Danger | null {
      if (last && !sure() && rest) look(rest, broken);
      return found;
    },
  };
}

export function findDanger(text: string, earlier: readonly string[] = []): Danger | null {
  const scan = dangerScan(earlier);
  scan.add(text);
  return scan.found(true);
}
