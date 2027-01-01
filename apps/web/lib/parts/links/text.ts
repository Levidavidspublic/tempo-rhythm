// "@Name" in a text. The words are plain everywhere; only the list of names says which of them is a link.
export const kinds = ["task", "page", "goal", "habit", "run", "crew"] as const;
export type Kind = (typeof kinds)[number];
export type Match = { kind: Kind; id: string; title: string; name: string };
/** A name whose item is gone or hidden has no id. It is drawn as plain words. */
export type Name = { name: string; kind: Kind | null; id: string | null };
export type Place = { kind: "task" | "page" | "talk"; id: string; title: string };

export const kindWords: Record<Kind, string> = {
  task: "Task", page: "Page", goal: "Goal", habit: "Habit", run: "Agent run", crew: "Agent run",
};

/** What was typed after an @ up to the caret. An email address, "@" alone and a finished sentence are nothing. */
export function typedAt(before: string): { start: number; query: string } | null {
  const line = before.slice(-64);
  const at = line.lastIndexOf("@");
  if (at < 0 || (at > 0 && /[A-Za-z0-9._%+@-]/.test(line[at - 1]))) return null;
  const query = line.slice(at + 1);
  if (!/^[\p{L}\p{N}]/u.test(query) || /[\n\r.,;:!?@]|\s$|\s\s/.test(query) || query.split(" ").length > 4) return null;
  return { start: before.length - line.length + at, query };
}

export type Part = { text: string; name?: string };
/** The text in parts. At each @ the longest known name wins, so "@Gym (2)" is never read as "@Gym". */
export function splitAt(text: string, names: readonly string[]): Part[] {
  const parts: Part[] = [];
  if (!names.length || !text.includes("@")) return [{ text }];
  let end = 0;
  for (let at = text.indexOf("@"); at >= 0; at = text.indexOf("@", at + 1)) {
    if (at < end || (at > 0 && /[A-Za-z0-9._%+-]/.test(text[at - 1]))) continue;
    let name = "";
    for (const one of names) {
      if (one.length > name.length && text.startsWith(one, at + 1) && !/^[\p{L}\p{N}]/u.test(text.slice(at + 1 + one.length, at + 3 + one.length)))
        name = one;
    }
    if (!name) continue;
    if (at > end) parts.push({ text: text.slice(end, at) });
    end = at + 1 + name.length;
    parts.push({ text: text.slice(at, end), name });
  }
  if (end < text.length || !parts.length) parts.push({ text: text.slice(end) });
  return parts;
}

/** What the page editor must know to draw links. The names of gone items count too, so "@Gym (2)" is not read as "@Gym". */
export type AtRoot = HTMLElement & { tempoNames?: { all: readonly string[]; live: ReadonlySet<string> } };
