// Only for fixed-width or bounded phrases, without g or y. Keep the same
// allowance for a gap of 300 Unicode characters and 32 characters
// per side and two UTF-16 units per character, plus one character of context.
const WIDTH = 4096;
const OVERLAP = (32 + 300 + 32 + 1) * 2;

export function hasPhrase(text: string, rule: RegExp): boolean {
  if (text.length <= WIDTH) return rule.test(text);
  const pattern = new RegExp(rule.source, rule.flags + "g");
  let start = 0;
  while (start < text.length) {
    // Keep a full preceding character for anchors, boundaries and lookbehind.
    // Own only starts in this window. A match in the overlap belongs to the next.
    let end = Math.min(start + WIDTH, text.length);
    if (/[\uDC00-\uDFFF]/.test(text.charAt(end))) end++;
    const from = Math.max(0, start - 2);
    pattern.lastIndex = start - from;
    const match = pattern.exec(text.slice(from, end + OVERLAP));
    if (match && from + match.index < end) return true;
    start = end;
  }
  return false;
}

// For open gaps on a normalized line, the earliest match leaves the most
// room for each subsequent part. Do not retry the same suffix.
export function inOrder(s: string, ...parts: RegExp[]) {
  for (const part of parts) {
    const match = part.exec(s);
    if (!match) return false;
    s = s.slice(match.index + match[0].length);
  }
  return true;
}

// A normalized sentence has no line breaks. The two alternatives are
// disjoint: group 1 opens a range and the other alternative closes it.
// Only the latest opening can have the shortest gap. Check a gap once.
export function within(text: string, terms: RegExp, limit: number) {
  let after = -1;
  for (const match of text.matchAll(terms)) {
    if (match[1]) {
      after = match.index + match[0].length;
    } else if (after >= 0) {
      const units = match.index - after;
      if (units <= limit || (units <= 2 * limit && [...text.slice(after, match.index)].length <= limit)) return true;
      after = -1;
    }
  }
  return false;
}
