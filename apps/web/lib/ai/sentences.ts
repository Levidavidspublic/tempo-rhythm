export type Sentence = { text: string; start: number; end: number };
export const BULLET = /^\s*(?:(?:[-*•]|\d{1,3}[.)]|\[[ xX]?\])\s+)*/;
/** Does a sentence end at this "."? Not after "Dr." or "e.g.", and after "p.m." or "I.U." only before a new sentence. */
export function endsAt(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 6), at);
  const after = text.slice(at + 1, at + 40);
  if ((/(?<!\p{L})i$/iu.test(before) && /^\s+u(?:\.|\s|$)/i.test(after)) || (/(?<!\p{L})i\.? ?u$/iu.test(before) && /^\s+[^\s\p{Lu}]/u.test(after))) return false;
  return !/(?<!\p{L})(?:[DM]rs?|Ms|St|Prof|vs|e\.g|i\.e)$/iu.test(before) && !(/(?<!\p{L})[ap]\.?m$/iu.test(before) && /^\s+[a-z]/.test(after));
}
/** The sentences without bullets, and where they stand. */
export function sentencesOf(text: string): Sentence[] {
  const out: Sentence[] = [];
  for (const { 0: line, index } of text.matchAll(/[^\r\n]+/g)) {
    let from = BULLET.exec(line)?.[0].length ?? 0;
    for (const { 0: mark, index: at } of line.matchAll(/(?<![.!?])[.!?]+(?=\s)|$/g)) {
      if (mark === "." && !endsAt(line, at)) continue;
      const part = line.slice(from, at + mark.length);
      const start = index + from + part.search(/\S|$/);
      if (/[\p{L}\p{N}]/u.test(part)) out.push({ text: part.trim(), start, end: start + part.trim().length });
      from = at + mark.length;
    }
  }
  return out;
}
