// Sentence boundaries for read-aloud. A phrase is split only at real ends of sentences,
// keeps punctuation, and stays short enough to speak one piece at a time.
export const MAX_SENTENCES = 200;
export const MAX_SENTENCE_CHARS = 480;
const END = /[.!?…]+["'”’)\]]*(?=\s|$)/g;

export function sentencesOf(text: unknown, max = MAX_SENTENCES): string[] {
  const clean = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return [];
  const out: string[] = [];
  let rest = clean;
  while (rest && out.length < max) {
    END.lastIndex = 0;
    const m = END.exec(rest);
    let cut = m ? m.index + m[0].length : rest.length;
    if (cut > MAX_SENTENCE_CHARS) {
      const room = rest.slice(0, MAX_SENTENCE_CHARS);
      const space = room.lastIndexOf(" ");
      cut = space > MAX_SENTENCE_CHARS / 2 ? space : MAX_SENTENCE_CHARS;
    }
    const piece = rest.slice(0, cut).trim();
    if (piece) out.push(piece);
    rest = rest.slice(cut).trim();
  }
  return out;
}
