// The sentences a person wrote about a medicine, which code sorts by itself in a brain dump.
import { type DoseTalk, doseTalk, namesMedicine, sentencesIn } from "./dose";
import { type Sentence, sentencesOf } from "./sentences";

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
 * Each of them whole, also over a line break. In a list without points or marks a line that is about it by itself is one
 * alone, so "buy bread" on the next line stays its own thing. Not when the lines say something else together, when one
 * without a medicine says "not", or when a name stands over two of them.
 */
export function medicineSentences(text: string): (Sentence & { kind: Kind })[] {
  const lines = sentencesOf(text);
  return sentencesIn(text).flatMap((whole) => {
    const kind = kindOf(whole.text);
    const inside = lines.filter((l) => l.start >= whole.start && l.end <= whole.end);
    if (inside.length < 2) return kind ? [{ ...whole, kind }] : [];
    const read = inside.map((l) => ({ ...l, kind: kindOf(l.text) }));
    const own = read.flatMap((l) => (l.kind ? [{ ...l, kind: l.kind }] : []));
    if (!kind) return own;
    if (inside.some((l, i) => i > 0 && wrapped(inside[i - 1].text, l.text))) return [{ ...whole, kind }];
    return own.some((l) => l.kind === kind) && !read.some((l) => !l.kind && NOT.test(l.text)) ? own : [{ ...whole, kind }];
  });
}
