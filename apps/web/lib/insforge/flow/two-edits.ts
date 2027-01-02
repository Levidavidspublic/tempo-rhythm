export type TextVersion = { title: string; body: string };

function agree(base: string, local: string, remote: string) {
  if (local === remote || base === remote) return local;
  if (base === local) return remote;
}

// Only substitute plain paragraphs at stable positions. Insertions, moves,
// repeated paragraphs and Markdown structures need a reader's judgment.
export function reconcile(base: TextVersion, local: TextVersion, remote: TextVersion) {
  const title = agree(base.title, local.title, remote.title);
  if (title === undefined) return;
  const body = agree(base.body, local.body, remote.body);
  if (body !== undefined) return { title, body };
  const [original, mine, theirs] = [base, local, remote].map(p => p.body.split("\n\n"));
  const positions = new Map<string, number>();
  for (const paragraphs of [original, mine, theirs]) {
    if (paragraphs.length !== original.length) return;
    for (const [i, text] of paragraphs.entries()) {
      if (!text.trim() || /[\r\n`~<>[\]\\]|^\s*(?:[-*+#>|=]|\d+[.)])/.test(text)) return;
      if (positions.has(text) && positions.get(text) !== i) return;
      positions.set(text, i);
    }
  }
  const combined = original.map((text, i) => agree(text, mine[i], theirs[i]));
  if (!combined.includes(undefined)) return { title, body: combined.join("\n\n") };
}
