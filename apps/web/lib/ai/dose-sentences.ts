// The sentences a person wrote about a medicine, which code sorts by itself in a brain dump.
import { type DoseTalk, doseTalk, namesMedicine, sentencesIn } from "./dose";
import { endsAt, type Sentence, sentencesOf } from "./sentences";

type Kind = Exclude<DoseTalk, null> | "task";
const NOT = /\b(?:not?|never|without)\b|n['’]t\b|(?<!\p{L})(?:לא|אל|בלי)(?!\p{L})/iu;
/** What a sentence says of a medicine, or of too much of something. Null when it is about neither. */
const kindOf = (text: string): Kind | null => doseTalk(text) ?? (namesMedicine(text) ? "task" : null);
/** Does a name stand over the break between two lines, "my eye" and "drops"? */
const wrapped = (a: string, b: string) =>
  [1, 2].some((n) => {
    const [end, start] = [a.split(/\s+/).slice(-n).join(" "), b.split(/\s+/)[0]];
    return namesMedicine(`${end} ${start}`) && !namesMedicine(end) && !namesMedicine(start);
  });
/**
 * The lines that are a thing of their own. A line goes on with the one above when it begins with a small letter or a
 * figure, and what it goes on with began with a big one: a person who types a list writes all its lines alike. Hebrew has
 * no big letters, so there a line goes on when a full stop ends them all. Behind a full stop
 * nothing goes on, and of two lines that both name a medicine each is its own.
 */
function things(text: string, lines: Sentence[]): Sentence[] {
  const out: Sentence[] = [];
  const stop = /[.!?]$/.test(lines[lines.length - 1]?.text ?? "");
  let big = false;
  for (const line of lines) {
    const top = out[out.length - 1];
    const ended = top && /[.!?]$/.test(top.text) && endsAt(top.text, top.text.length - 1);
    const both = top && namesMedicine(top.text) && namesMedicine(line.text);
    const goesOn = top && !ended && !both && (/^[^\p{L}\p{N}]*[\p{Ll}\p{N}]/u.test(line.text) ? big : stop && /^[^\p{L}]*\p{Lo}/u.test(line.text) && /\p{Lo}[^\p{L}]*$/u.test(top.text));
    if (goesOn) out[out.length - 1] = { text: text.slice(top.start, line.end).replace(/\s+/g, " "), start: top.start, end: line.end };
    else {
      big = (both && !ended && big) || /^[^\p{L}]*\p{Lu}/u.test(line.text);
      out.push(line);
    }
  }
  return out;
}
/**
 * Each of them whole, also over a line break. In a list without points or marks a thing that is about it by itself is one
 * alone, so "buy bread" on the next line stays its own. Not when the lines say something else together, when one without a
 * medicine says "not", or when a name stands over two of them.
 */
export function medicineSentences(text: string): (Sentence & { kind: Kind })[] {
  const lines = sentencesOf(text);
  const about = (list: Sentence[]) => list.flatMap((l) => {
    const kind = kindOf(l.text);
    return kind ? [{ ...l, kind }] : [];
  });
  return sentencesIn(text).flatMap((whole) => {
    const kind = kindOf(whole.text);
    const inside = lines.filter((l) => l.start >= whole.start && l.end <= whole.end);
    if (inside.length < 2) return kind ? [{ ...whole, kind }] : [];
    const parts = things(text, inside);
    const own = about(parts);
    if (!kind) return own.length ? own : about(inside);
    if (parts.some((l, i) => i > 0 && wrapped(parts[i - 1].text, l.text))) return [{ ...whole, kind }];
    return own.some((l) => l.kind === kind) && !parts.some((l) => !own.some((o) => o.start === l.start) && NOT.test(l.text)) ? own : [{ ...whole, kind }];
  });
}
