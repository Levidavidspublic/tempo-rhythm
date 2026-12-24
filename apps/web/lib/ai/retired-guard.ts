// The one guard between the database and the AI: nothing that holds the wording of a corrected or forgotten fact
// goes into a prompt or into search results. It compares here, not in SQL, because SQL folds case and white space
// by the locale of the database.

/** Only case and runs of white space do not count. Every other character does, also the shape of a quote. */
export const fold = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();

/**
 * The folded wordings that are out, from the `retired` operation of our SQL: each corrected or forgotten fact,
 * and the message it came from. A fact that is live again in exactly the same folded words is not retired.
 */
export function retiredWordings(raw: unknown): string[] {
  const { gone, live } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const now = new Set((Array.isArray(live) ? live : []).filter((text) => typeof text === "string").map(fold));
  const out = new Set<string>();
  for (const row of Array.isArray(gone) ? gone : []) {
    const { said, source } = (row ?? {}) as Record<string, unknown>;
    if (typeof said !== "string" || now.has(fold(said))) continue;
    out.add(fold(said));
    if (typeof source === "string") out.add(fold(source));
  }
  out.delete("");
  return [...out];
}

/**
 * One guard for one request. A reply of our SQL says how many facts are retired (`guarded`), and only then the wordings
 * are asked for, once. Null when they could not be read: then nothing that came with that reply may go to the AI.
 */
export function retiredGuard(load: () => Promise<unknown>) {
  let wordings: Promise<string[] | null> | undefined;
  return async (reply: Record<string, unknown>): Promise<string[] | null> => {
    if (!(Number(reply.guarded) > 0)) return [];
    wordings ??= load().then(retiredWordings, () => null);
    return wordings;
  };
}

const FIELDS = ["title", "name", "body", "content", "text", "description", "url"] as const;
/** Every text of an item that a person or an AI could read. */
const textsOf = (item: unknown): string[] =>
  typeof item === "string"
    ? [item]
    : FIELDS.map((field) => (item as Record<string, unknown> | null)?.[field]).filter((text) => typeof text === "string");

/** Does one of the texts of this item hold a retired wording? Yes for every item when the wordings are not known. */
export function tellsRetired(item: unknown, retired: readonly string[] | null): boolean {
  if (!retired) return true;
  if (!retired.length) return false;
  const texts = textsOf(item).map(fold);
  return retired.some((wording) => texts.some((text) => text.includes(wording)));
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
