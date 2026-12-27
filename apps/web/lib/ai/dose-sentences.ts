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
function things(text: string, lines: Sentence[], named: (line: string) => boolean): Thing[] {
  const out: Thing[] = [];
  const stop = /[.!?]$/.test(lines[lines.length - 1]?.text ?? "");
  // Materialize the joined text only at a decision about its name or
  // when the group ends. Each such decision either ends it or sets hit.
  function read(group: Thing) {
    if (group.lines.length === 1) return;
    group.text = text.slice(group.start, group.end).replace(/\s+/g, " ");
    group.hit ||= named(group.text);
  }
  let big = false;
  let tail = "";
  let hebrewEnd = false;
  for (const line of lines) {
    const top = out[out.length - 1];
    const ended = top && /[.!?]$/.test(tail) && endsAt(tail, tail.length - 1);
    const hit = named(line.text);
    const oneWord = /^\p{L}+\.$/u.test(line.text);
    const pronoun = stop && /^I\b/.test(line.text);
    if (top && !ended && !top.hit && (hit || (pronoun && !oneWord))) read(top);
    const both = top?.hit && hit;
    const goesOn = top && !ended && !both && (/^[^\p{L}\p{N}]*[\p{Ll}\p{N}]/u.test(line.text) ? big :
      (hit && hangs(top.lines[top.lines.length - 1].text)) || (top.hit && pronoun) || oneWord ||
      (stop && /^[^\p{L}]*\p{Lo}/u.test(line.text) && hebrewEnd));
    if (goesOn) {
      top.end = line.end;
      top.lines.push(line);
      top.hit ||= hit;
    } else {
      if (top) read(top);
      big = (both && !ended && big) || /^[^\p{L}]*\p{Lu}/u.test(line.text);
      out.push({ ...line, lines: [line], hit });
    }
    // endsAt reads up to six preceding units. Keep the final letter even
    // when an intervening line contains only digits.
    tail = (goesOn ? tail + " " + line.text.replace(/\s+/g, " ") : line.text).slice(-7);
    if (!goesOn || /\p{L}/u.test(line.text)) hebrewEnd = /\p{Lo}[^\p{L}]*$/u.test(line.text);
  }
  if (out.length) read(out[out.length - 1]);
  return out;
}
type Found = Sentence & { kind: Kind };
const found = ({ text, start, end }: Sentence, kind: Kind | null): Found[] => (kind ? [{ text, start, end, kind }] : []);
/** What a thing is about: all of it when it or one of its lines names a medicine, else only the line that tells of too much. */
const foundIn = (thing: Thing, kind: typeof kindOf) => {
  const whole = kind(thing.text);
  if (whole || thing.lines.length === 1) return found(thing, whole);
  const lines = thing.lines.flatMap((l) => found(l, kind(l.text)));
  return thing.hit ? found(thing, (lines.find((l) => l.kind !== "task") ?? lines[0])?.kind ?? null) : lines;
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
  const kinds = new Map<string, Kind | null>();
  const names = new Map<string, boolean>();
  const named = (line: string) => {
    if (!names.has(line)) names.set(line, namesMedicine(line));
    return names.get(line)!;
  };
  const classify = (line: string) => {
    if (!kinds.has(line)) kinds.set(line, kindOf(line));
    return kinds.get(line)!;
  };
  // Both lists are ordered and spans in each list are disjoint.
  let cursor = 0;
  return sentencesIn(text).flatMap((whole) => {
    const kind = classify(whole.text);
    while (cursor < lines.length && lines[cursor].start < whole.start) cursor++;
    const first = cursor;
    while (cursor < lines.length && lines[cursor].end <= whole.end) cursor++;
    const inside = lines.slice(first, cursor);
    if (inside.length < 2) return found(whole, kind);
    const parts = things(text, inside, named);
    const own = parts.flatMap((group) => foundIn(group, classify));
    if (!kind) return own;
    if (parts.some((l, i) => i > 0 && wrapped(parts[i - 1].text.slice(-WRAP_CONTEXT), l.text.slice(0, WRAP_CONTEXT)))) return found(whole, kind);
    const starts = new Set(own.map((o) => o.start));
    return own.some((l) => l.kind === kind) && !parts.some((l) => !starts.has(l.start) && NOT.test(l.text)) ? own : found(whole, kind);
  });
}
