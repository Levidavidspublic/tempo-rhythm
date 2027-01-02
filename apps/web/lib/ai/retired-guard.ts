// The one guard between the database and the AI: nothing that holds the wording of a corrected or forgotten fact
// goes into a prompt or into search results. It compares here, not in SQL, because SQL folds case and white space
// by the locale of the database.

import { cleanHitText } from "../sources/search";
import { MAX_TEXT, normalizeText, onTextLimit } from "./text-normalization";

/** One line of data as it goes into a prompt: it cannot open or close a block, and it is cut to its length. */
export const asSent = (text: string, max = Number.POSITIVE_INFINITY) => cleanHitText(text.replace(/<<<|>>>/g, " "), max);

/** Only case and runs of white space do not count. Every other character does, also the shape of a quote. */
export const fold = (text: string) => normalizeText(text, MAX_TEXT, "NFC").toLowerCase().replace(/\s+/gu, " ").trim();

/**
 * The folded wordings that are out, from the `retired` operation of our SQL: each corrected or forgotten fact,
 * and the message it came from. A fact that is live again in exactly the same folded words is not retired.
 * Null when the answer cannot be read. That never means "nothing is retired".
 */
export function retiredWordings(raw: unknown): string[] | null {
  return onTextLimit(() => readWordings(raw), null);
}
function readWordings(raw: unknown): string[] | null {
  const { gone, live } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(gone) || !Array.isArray(live)) return null;
  const now = new Set(live.filter((text) => typeof text === "string").map(fold));
  const out = new Set<string>();
  for (const row of gone) {
    const { said, source, by } = (row ?? {}) as Record<string, unknown>;
    if (typeof said !== "string" || [source, by].some((value) => typeof value !== "string" && (value ?? null) !== null)) return null;
    const wording = fold(said);
    if (now.has(wording)) continue;
    out.add(wording);
    if (typeof source === "string") out.add(fold(source));
  }
  out.delete("");
  return [...out];
}

/**
 * What one request needs to know. `wordings` is null when they could not be read: then nothing that was saved may go to
 * the AI or into search results. `own` pairs a live fact with every wording in its own chain of corrections, by the links
 * in the data (A to B to C: C is paired with A and B). Those do not hold it back ("I am Will from Brighton" after "I am
 * Will"). Every other retired wording does, and a chain whose last fact is forgotten has no pair anymore.
 * `now` has the words of those live facts, with the same wordings, for a text that has no id of its own.
 */
export type Retired = { wordings: string[] | null; own: ReadonlyMap<string, ReadonlySet<string>>; now?: ReadonlyMap<string, ReadonlySet<string>> };
const UNKNOWN: Retired = { wordings: null, own: new Map() };

function readRetired(raw: unknown): Retired {
  const wordings = retiredWordings(raw);
  if (!wordings) return UNKNOWN;
  const own = new Map<string, Set<string>>();
  const now = new Map<string, Set<string>>();
  for (const row of (raw as { gone: { said: string; by?: string | null; now?: unknown }[] }).gone) {
    const pair = (map: Map<string, Set<string>>, key: string) => map.set(key, (map.get(key) ?? new Set()).add(fold(row.said)));
    if (row.by) pair(own, row.by);
    if (row.by && typeof row.now === "string") pair(now, fold(row.now));
  }
  return { wordings, own, ...(now.size ? { now } : {}) };
}
/** The wordings that hold back the fact with this id. */
export const wordingsAgainst = (id: unknown, { wordings, own }: Retired): string[] | null => {
  const replaced = typeof id === "string" ? own.get(id) : undefined;
  return replaced && wordings ? wordings.filter((wording) => !replaced.has(wording)) : wordings;
};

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

/**
 * Does one of the texts of this item hold a retired wording? It looks at each text as it was saved and as it is sent: without
 * its markers "Pier >>> Nine" says "Pier Nine". A text that is cut holds nothing that the whole one does not hold.
 * Yes for every item when the wordings are not known.
 */
export function tellsRetired(item: unknown, retired: readonly string[] | null): boolean {
  if (!retired) return true;
  if (!retired.length) return false;
  return onTextLimit(() => {
    const texts = textsOf(item).flatMap((text) => {
      const first = fold(text);
      const sent = asSent(text);
      return sent === text ? [first] : [first, fold(sent)];
    });
    return retired.some((wording) => texts.some((text) => text.includes(wording) || endsInside(text, wording)));
  }, true);
}
/** The items that hold no retired wording. */
export const withoutRetired = <T>(items: readonly T[], retired: readonly string[] | null): T[] =>
  items.filter((item) => !tellsRetired(item, retired));

/**
 * A text the person brings, without the lines and sentences that hold a retired wording. The newest version of a corrected
 * fact may stand in it, also when that holds the older ones ("I am Will from Brighton" after "I am Will").
 */
export function textWithoutRetired(text: string, retired: Retired): string {
  return onTextLimit(() => keptText(text, retired), "");
}
function keptText(text: string, { wordings, now }: Retired): string {
  const tells = (part: string) =>
    !wordings ||
    [fold(part), fold(asSent(part))].some((form) =>
      wordings.some((wording) => {
        let rest = form;
        for (const [fact, old] of now ?? []) if (old.has(wording)) rest = rest.replaceAll(fact, "\u0001");
        return tellsRetired(rest, [wording]);
      })
    );
  if (!tells(text)) return text;
  const kept: string[] = [];
  for (const part of text.split(/(?<=\n)|(?<=[.!?…]\s)/)) {
    kept.push(part);
    if (!tells(kept.join(""))) continue;
    // The wording can begin some lines back.
    let from = kept.length - 1;
    while (from > 0 && !tells(kept.slice(from).join(""))) from--;
    kept.length = from;
  }
  return kept.join("").trim();
}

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
