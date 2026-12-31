export const groups = ["Tasks", "Pages", "Talks", "Events", "Habits", "Study", "Saved"] as const;
export type Item = {
  kind: (typeof groups)[number];
  id: string;
  title: string;
  body: string | null;
};
export const shelves = ["Later", "Read", "Ideas", "Reference"] as const;
export type Keep = {
  id: string;
  words: string;
  filename: string | null;
  shelf: (typeof shelves)[number];
};
export type Home = { id?: string; terms: string[]; saved: Keep[]; items: Item[] };
export type Store = (op: string, input?: Record<string, unknown>) => Promise<Home>;

const tokens = /[\p{L}\p{N}\p{M}]+/gu;
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// One inserted, missing, changed or transposed letter. Keep very short terms literal.
function near(a: string, b: string): boolean {
  if (a.length < 3 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length));
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

export function matcher(query: string) {
  const clean = fold(query.trim());
  const terms = [...new Set(clean.match(tokens) ?? [clean])];
  const pattern = clean.match(tokens) ? tokens : /\S+/gu;
  function scores(word: string) {
    const key = fold(word);
    return terms.map((t) => (key.includes(t) ? 2 : near(t, key) ? 1 : 0));
  }
  function parts(text: string) {
    const out: { text: string; hit: boolean }[] = [];
    let end = 0;
    for (const m of text.matchAll(pattern)) {
      if (!scores(m[0]).some(Boolean)) continue;
      out.push({ text: text.slice(end, m.index), hit: false }, { text: m[0], hit: true });
      end = m.index + m[0].length;
    }
    out.push({ text: text.slice(end), hit: false });
    return out;
  }
  function find(items: Item[]) {
    if (!clean) return [];
    return items
      .flatMap((item) => {
        const best = terms.map(() => 0);
        for (const [field, bonus] of [
          [item.title, 1],
          [item.body, 0],
        ] as const) {
          for (const word of field?.match(pattern) ?? []) {
            scores(word).forEach((value, i) => {
              if (value) best[i] = Math.max(best[i], value * 2 + bonus);
            });
          }
        }
        return best.every(Boolean) ? [{ item, rank: best.reduce((a, b) => a + b, 0) }] : [];
      })
      .sort((a, b) => b.rank - a.rank)
      .map((r) => r.item);
  }
  return { find, parts };
}

export function link(text: string) {
  if (!/^https?:\/\/\S+$/i.test(text.trim())) return;
  try {
    const url = new URL(text.trim());
    if (!url.username && !url.password) return url.href;
  } catch {
    return;
  }
}

/** Local example proposal. Only the person's confirmation writes a shelf. */
export function suggest(k: Keep): Keep["shelf"] {
  return k.filename ? "Reference" : link(k.words) ? "Read" : "Ideas";
}
