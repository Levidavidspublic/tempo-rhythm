// Uploads (contract P07): cut a file's text into chunks for search (P09). Pure, no I/O.
// One chunk per paragraph. A short line such as a heading joins the paragraph after it.
// A long paragraph is split at sentence ends; a very long sentence is cut hard.

export const CHUNK_MAX_CHARS = 1500;
export const JOIN_BELOW_CHARS = 80;
export const MAX_CHUNKS = 2000;
export class ChunkLimit extends Error {
  constructor() {
    super("This text has too many sections. Please split it into smaller parts.");
  }
}

function splitLong(block: string): string[] {
  if (block.length <= CHUNK_MAX_CHARS) return [block];
  const out: string[] = [];
  let current = "";
  for (const sentence of block.split(/(?<=[.!?…])\s+/)) {
    if (sentence.length > CHUNK_MAX_CHARS) {
      if (current) out.push(current);
      current = "";
      for (let i = 0; i < sentence.length; ) {
        let end = Math.min(sentence.length, i + CHUNK_MAX_CHARS);
        if ((sentence.codePointAt(end - 1) ?? 0) > 0xffff) end--;
        out.push(sentence.slice(i, end));
        i = end;
      }
      continue;
    }
    const next = current ? `${current} ${sentence}` : sentence;
    if (next.length > CHUNK_MAX_CHARS) {
      out.push(current);
      current = sentence;
    } else {
      current = next;
    }
  }
  if (current) out.push(current);
  return out;
}

/** Chunks in reading order. Empty text gives no chunks. At most MAX_CHUNKS. */
export function chunkText(text: string): string[] {
  const blocks = text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  const joined: string[] = [];
  let carry = "";
  for (const block of blocks) {
    const withCarry = carry ? `${carry}\n${block}` : block;
    if (withCarry.length < JOIN_BELOW_CHARS) {
      carry = withCarry;
      continue;
    }
    carry = "";
    joined.push(withCarry);
  }
  if (carry) {
    if (joined.length > 0 && joined[joined.length - 1].length + carry.length < CHUNK_MAX_CHARS) {
      joined[joined.length - 1] = `${joined[joined.length - 1]}\n\n${carry}`;
    } else {
      joined.push(carry);
    }
  }
  const out: string[] = [];
  for (const block of joined) {
    for (const piece of splitLong(block)) {
      const clean = piece.trim();
      if (clean) out.push(clean);
      if (out.length > MAX_CHUNKS) throw new ChunkLimit();
    }
  }
  return out;
}
