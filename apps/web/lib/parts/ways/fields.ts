/**
 * What a person wrote in the fields of a tool, ready for the help check: every text as it was typed, and the JSON
 * itself, for words that run over two fields. In JSON a line break is two signs, and words around it are not recognised.
 */
export function fieldWords(fields: unknown): string[] {
  const texts: string[] = [];
  const names: string[] = [];
  const json = JSON.stringify(fields, (name, value) => {
    if (/\s/.test(name)) names.push(name);
    if (typeof value === "string") texts.push(value);
    return value;
  });
  return [...new Set([...texts, ...names, json ?? ""])].filter(text => text.trim());
}

/** The same for a field somebody is still typing in. */
export function draftWords(draft: string): string[] {
  try {
    return [...fieldWords(JSON.parse(draft)), draft];
  } catch {
    return [draft.replace(/\\[nrt]/g, "\n"), draft];
  }
}
