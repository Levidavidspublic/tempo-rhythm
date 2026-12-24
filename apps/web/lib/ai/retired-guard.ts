// The one guard between the database and the AI: nothing that holds the wording of a corrected or forgotten fact
// goes into a prompt or into search results. It compares here, not in SQL, because SQL folds case and white space
// by the locale of the database.

/** Only case and runs of white space do not count. Every other character does, also the shape of a quote. */
export const fold = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();

/**
 * The folded wordings that are out, from the `retired` operation of our SQL: each corrected or forgotten fact,
 * and the message it came from. A fact that is live again in exactly the same folded words is not retired.
 * Null when the answer cannot be read. That never means "nothing is retired".
 */
export function retiredWordings(raw: unknown): string[] | null {
  const { gone, live } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(gone) || !Array.isArray(live)) return null;
  const now = new Set(live.filter((text) => typeof text === "string").map(fold));
  const out = new Set<string>();
  for (const row of gone) {
    const { said, source } = (row ?? {}) as Record<string, unknown>;
    if (typeof said !== "string" || (typeof source !== "string" && (source ?? null) !== null)) return null;
    if (now.has(fold(said))) continue;
    out.add(fold(said));
    if (typeof source === "string") out.add(fold(source));
  }
  out.delete("");
  return [...out];
}

/**
 * What one request needs to know. `wordings` is null when they could not be read: then nothing that was saved may go to
 * the AI or into search results. `current` has the ids of the live facts that replaced an old one, by the link in the
 * data. Such a fact is what is true now, so it is given as it is, also when it holds the old words ("I am Will from
 * Brighton"). Nothing else is excused, and a fact that is forgotten is no longer in it.
 */
export type Retired = { wordings: string[] | null; current: ReadonlySet<string> };
const UNKNOWN: Retired = { wordings: null, current: new Set() };

function readRetired(raw: unknown): Retired {
  const wordings = retiredWordings(raw);
  const ids = (raw as Record<string, unknown> | null)?.current ?? [];
  return wordings && Array.isArray(ids) ? { wordings, current: new Set(ids.filter((id) => typeof id === "string")) } : UNKNOWN;
}

/** One guard for one request. It always asks, once. */
export function retiredGuard(load: () => Promise<unknown>) {
  let answer: Promise<Retired> | undefined;
  return () => {
    answer ??= Promise.resolve().then(load).then(readRetired).catch(() => UNKNOWN);
    return answer;
  };
}

const FIELDS = ["title", "name", "body", "content", "text", "description", "url", "source"] as const;
/** Every text of an item that a person or an AI could read. */
const textsOf = (item: unknown): string[] =>
  typeof item === "string"
    ? [item]
    : FIELDS.map((field) => (item as Record<string, unknown> | null)?.[field]).filter((text) => typeof text === "string");

/** The title of a chat is its first message, cut short with "…". The cut may be in the middle of a retired wording. */
const CUT_AT_LEAST = 12;
function endsInside(text: string, wording: string): boolean {
  if (!text.endsWith("…")) return false;
  const rest = text.slice(0, -1).trimEnd();
  for (let n = Math.min(rest.length, wording.length); n >= CUT_AT_LEAST; n--) if (rest.endsWith(wording.slice(0, n))) return true;
  return false;
}

/** Does one of the texts of this item hold a retired wording? Yes for every item when the wordings are not known. */
export function tellsRetired(item: unknown, retired: readonly string[] | null): boolean {
  if (!retired) return true;
  if (!retired.length) return false;
  const texts = textsOf(item).map(fold);
  return retired.some((wording) => texts.some((text) => text.includes(wording) || endsInside(text, wording)));
}
/** The items that hold no retired wording. */
export const withoutRetired = <T>(items: readonly T[], retired: readonly string[] | null): T[] =>
  items.filter((item) => !tellsRetired(item, retired));

type Task = { title: string; description?: string | null; checklist?: unknown };
/** A task for a prompt. Null when its title is out. Its description and checklist lose only what is out. */
export function taskWithoutRetired<T extends Task>(task: T | null, retired: readonly string[] | null): T | null {
  if (!task || tellsRetired(task.title, retired)) return null;
  return {
    ...task,
    description: tellsRetired(task.description, retired) ? null : task.description,
    checklist: Array.isArray(task.checklist) ? withoutRetired(task.checklist, retired) : task.checklist,
  };
}
