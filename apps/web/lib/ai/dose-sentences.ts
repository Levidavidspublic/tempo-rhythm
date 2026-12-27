// The sentences a person wrote about a medicine, which code sorts by itself in a brain dump.
import { type DoseTalk, doseTalk, isNameOver, isTaking, itemsApart, namesMedicine, sentencesIn } from "./dose";
import { endsAt, type Sentence, sentencesOf } from "./sentences";

type Kind = Exclude<DoseTalk, null> | "task";
const NOT = /\b(?:not?|never|without)\b|n['’]t\b|(?<!\p{L})(?:לא|אל|בלי)(?!\p{L})/iu;
/** What a sentence says of a medicine, or of too much of something. Null when it is about neither. */
const kindOf = (text: string): Kind | null => doseTalk(text) ?? (namesMedicine(text) ? "task" : null);
/** Does a name stand over the break between two lines, "my eye" and "drops"? */
const WRAP_CONTEXT = 200;
const wrapped = (a: string, b: string) => {
  const end = a.split(/\s+/).slice(-2);
  const start = b.split(/\s+/, 1)[0];
  return isNameOver(end[end.length - 1], start) || (end.length === 2 && isNameOver(end.join(" "), start));
};
/** Does a line end with a word of taking, so that the next one says what? "Take" and "INSULIN at 8". */
const hangs = (line: string) => {
  const last = line.split(/\s+/).at(-1) ?? "";
  return !namesMedicine(last) && isTaking(last);
};
type Thing = Sentence & { lines: Sentence[]; hit: boolean };
/**
 * The lines that are a thing of their own. A line goes on with the one above when it begins with a small letter or a
 * figure, and what it goes on with began with a big one: a person who types a list writes all its lines alike. One word
 * with a full stop goes on too. Hebrew has no big letters, so there a line goes on when a full stop ends them all. Behind
 * a full stop nothing goes on, and of two lines that both name a medicine each is its own. "I" is always big, so behind a
 * line about a medicine it says nothing when a full stop ends them all.
 */
function things(text: string, lines: Sentence[]): Thing[] {
  const out: Thing[] = [];
  const stop = /[.!?]$/.test(lines[lines.length - 1]?.text ?? "");
  let big = false;
  for (const line of lines) {
    const top = out[out.length - 1];
    const ended = top && /[.!?]$/.test(top.text) && endsAt(top.text, top.text.length - 1);
    const hit = namesMedicine(line.text);
    const both = top?.hit && hit;
    const goesOn = top && !ended && !both && (/^[^\p{L}\p{N}]*[\p{Ll}\p{N}]/u.test(line.text) ? big : (hit && hangs(top.text)) || (top.hit && stop && /^I\b/.test(line.text)) || /^\p{L}+\.$/u.test(line.text) || (stop && /^[^\p{L}]*\p{Lo}/u.test(line.text) && /\p{Lo}[^\p{L}]*$/u.test(top.text)));
    if (goesOn) {
      const whole = text.slice(top.start, line.end).replace(/\s+/g, " ");
      out[out.length - 1] = { text: whole, start: top.start, end: line.end, lines: [...top.lines, line], hit: top.hit || hit || namesMedicine(whole) };
    } else {
      big = (both && !ended && big) || /^[^\p{L}]*\p{Lu}/u.test(line.text);
      out.push({ ...line, lines: [line], hit });
    }
  }
  return out;
}
type Found = Sentence & { kind: Kind };
const found = ({ text, start, end }: Sentence, kind: Kind | null): Found[] => (kind ? [{ text, start, end, kind }] : []);
/** What a thing is about: all of it when it or one of its lines names a medicine, else only the line that tells of too much. */
const foundIn = (thing: Thing) => {
  const lines = thing.lines.flatMap((l) => found(l, kindOf(l.text)));
  return found(thing, kindOf(thing.text) ?? (thing.hit ? (lines.find((l) => l.kind !== "task") ?? lines[0])?.kind : null) ?? null).concat(thing.hit || kindOf(thing.text) ? [] : lines);
};
/**
 * Each of them whole, also over a line break. In a list without points or marks a thing that is about it by itself is one
 * alone, so "buy bread" on the next line stays its own. Not when the lines say something else together, when one without a
 * medicine says "not", or when a name stands over two of them.
 */
export function medicineSentences(given: string): Found[] {
  // A bullet inside a line begins a new thing. Every sign keeps its place.
  const text = itemsApart(given).replace(/ - (?<=\S - )(?=\p{Lu})/gu, "\n- ").replace(/\n- /g, (mark, at: number) => (given[at] === " " && wrapped(given.slice(Math.max(0, at - WRAP_CONTEXT), at), given.slice(at + 3, at + 3 + WRAP_CONTEXT)) ? " - " : mark));
  const lines = sentencesOf(text);
  return sentencesIn(text).flatMap((whole) => {
    const kind = kindOf(whole.text);
    const inside = lines.filter((l) => l.start >= whole.start && l.end <= whole.end);
    if (inside.length < 2) return found(whole, kind);
    const parts = things(text, inside);
    const own = parts.flatMap(foundIn);
    if (!kind) return own;
    if (parts.some((l, i) => i > 0 && wrapped(parts[i - 1].text.slice(-WRAP_CONTEXT), l.text.slice(0, WRAP_CONTEXT)))) return found(whole, kind);
    return own.some((l) => l.kind === kind) && !parts.some((l) => !own.some((o) => o.start === l.start) && NOT.test(l.text)) ? own : found(whole, kind);
  });
}
