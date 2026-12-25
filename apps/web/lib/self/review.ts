// The list a person looks through before anything is saved, and the calls that save what they kept.
import type { Fields } from "../insforge/flow/contract";
import { uuid } from "../insforge/flow/contract";
import { MAX_FACT, MAX_MEANING, readSkill, type Skill, splitFacts, splitWords, type Word, wordSize } from "./split";
import type { Doc } from "./zip";

export type Box = "memories" | "words" | "skills";
export type Source = NonNullable<Fields["memories"]["source"]>;
export type Candidate = {
  id: string;
  box: Box;
  /** What the list shows. For a memory it is also what is saved. */
  content: string;
  source: Source;
  /** The same line a second time in this list. */
  duplicate: boolean;
  /** The person has it already. Kept with a tick, it belongs to this import too, so undoing the older one keeps it. */
  here: boolean;
  selected: boolean;
  /** What the person should know about this line. */
  note: string | null;
  /** False for a line that cannot be saved. */
  fits: boolean;
  day: string | null;
  word?: Word;
  skill?: Skill;
};
const HERE = "You already have this";
const TWICE = "the same line twice";
/** More new lines than this in one go are for a second import. */
export const MAX_LINES = 2000;

// The browser may call a line "You already have this" only when the database would surely call it the same row, so it uses the narrow part both sides share on every server: upper and lower case of A to Z only, and runs of ordinary white space (space, tab, line breaks) as one space, trimmed. Nothing else is folded: no NFKC, no NFC, no no-break space, no É/é, no Turkish letters. If the database then finds a line the same that the browser called new, that is harmless; the other way round must never happen.
export const normalize = (line: string) =>
  line
    .replace(/^ +| +$/g, "")
    .replace(/[ \t\n\r]+/g, " ")
    .replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32));

function candidate(box: Box, content: string, source: Source, note: string | null, more: Partial<Candidate> = {}): Candidate {
  return { id: uuid(), box, content, source, duplicate: false, here: false, selected: !note, note, fits: true, day: null, ...more };
}

export function reviewMemories(raw: string, source: Source, memories: readonly { content: string }[]): Candidate[] {
  const mine = new Set(memories.map((m) => normalize(m.content)));
  const known = new Set<string>();
  return splitFacts(raw).map(({ content, day }) => {
    const key = normalize(content);
    const duplicate = known.has(key);
    known.add(key);
    const fits = content.length <= MAX_FACT;
    const here = fits && !duplicate && mine.has(key);
    return candidate("memories", content, source, duplicate ? TWICE : fits ? (here ? HERE : null) : "too long", { duplicate, here, fits, day, selected: fits && !duplicate });
  });
}

export function reviewWords(raw: string, source: Source, words: readonly Word[]): Candidate[] {
  const az = (text: string) => text.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32));
  const key = (w: Word) => az(w.word ?? `\n${w.meaning}`);
  const same = (w: Word) => az(`${w.word ?? ""}\n${w.meaning}`);
  const mine = new Set(words.map(same));
  const known = new Set<string>();
  const live = new Map(words.map((w) => [key(w), w]));
  return splitWords(raw).map((word) => {
    const duplicate = known.has(same(word));
    known.add(same(word));
    const fits = word.meaning.length <= MAX_MEANING;
    const old = live.get(key(word));
    const text = word.word === null ? word.meaning : `${word.word} = ${word.meaning}`;
    const here = fits && !duplicate && mine.has(same(word));
    const made = candidate("words", text, source, duplicate ? TWICE : fits ? (here ? HERE : null) : "too long", { duplicate, here, fits, word, selected: fits && !duplicate });
    return old && !duplicate && !here && old.word !== null ? { ...made, note: `instead of “${old.meaning}”` } : made;
  });
}

export function reviewSkills(docs: readonly Doc[], source: Source): Candidate[] {
  // A ZIP of skill folders also holds other notes. Only the skills themselves count there. A pasted text has no name.
  const isSkill = (doc: Doc) => /(?:^|\/)SKILL\.md$/i.test(doc.name);
  const folders = new Set(docs.filter(isSkill).map((doc) => doc.pack));
  const known = new Set<string>();
  return docs.filter((doc) => !doc.name || isSkill(doc) || !folders.has(doc.pack)).map((doc) => {
    const skill = readSkill(doc.text, doc.name);
    if (typeof skill === "string") return candidate("skills", doc.name || "Pasted text", source, skill, { fits: false });
    const duplicate = known.has(skill.name.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32)));
    known.add(skill.name.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32)));
    return candidate("skills", `${skill.name}: ${skill.description}`, source, duplicate ? "the same name twice" : null, { duplicate, skill });
  });
}

/**
 * The part of a long list that is shown now, and how many new lines wait for the next time. Only new lines count. What the
 * person has already always stays, so this import claims it too. Skills are not lines: each file has its own limit.
 */
export function firstLines(all: Candidate[]): { list: Candidate[]; more: number } {
  let room = MAX_LINES;
  let more = 0;
  const list = all.filter((c) => {
    // The first copy is in the list, or waits with the rest.
    if (c.duplicate) return all.length <= MAX_LINES;
    if (c.box === "skills" || c.here || !c.fits) return true;
    if (room > 0) {
      room--;
      return true;
    }
    more++;
    return false;
  });
  return { list, more };
}

/** An old export does not bring a changed or forgotten fact back with a tick. A fact that is live now is not old. */
export function untickOld(list: Candidate[], old: ReadonlySet<string>): Candidate[] {
  return list.map((c) => (old.has(c.id) && c.selected && !c.here ? { ...c, selected: false, note: "you changed or forgot this before" } : c));
}

/** What the words take after this import: a new meaning takes the place of the old one. */
export function wordsAfter(words: readonly Word[], list: readonly Candidate[]): number {
  const all = new Map<string, Word>();
  const key = (w: Word) => (w.word ?? `\n${w.meaning}`).replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32));
  for (const w of words) all.set(key(w), w);
  for (const c of list) if (c.word && c.selected) all.set(key(c.word), c.word);
  return [...all.values()].reduce((sum, w) => sum + wordSize(w), 0);
}

/** Parts that each fit in one request. */
export function parts<T>(items: readonly T[], most = 200, bytes = 300_000): T[][] {
  const out: T[][] = [];
  const encoder = new TextEncoder();
  let size = 0;
  for (const item of items) {
    const own = encoder.encode(JSON.stringify(item)).length;
    const last = out.at(-1);
    if (!last || last.length >= most || size + own > bytes) {
      out.push([item]);
      size = own;
    } else {
      last.push(item);
      size += own;
    }
  }
  return out;
}

/** The requests of one import. The words come first: when they are full, nothing else has been saved. */
export function importCalls(id: string, list: readonly Candidate[]): Record<string, unknown>[] {
  const kept = list.filter((c) => c.selected && c.fits);
  const source = kept[0]?.source ?? "other";
  const calls = [];
  for (const words of parts(kept.flatMap((c) => (c.word ? [c.word] : [])))) calls.push({ id, source, words });
  for (const memories of parts(
    kept.flatMap((c) => (c.box === "memories" ? [{ content: c.content, ...(c.day ? { validFrom: Date.parse(`${c.day}T00:00:00Z`) } : {}) }] : []))
  ))
    calls.push({ id, source, memories });
  for (const skills of parts(kept.flatMap((c) => (c.skill ? [c.skill] : [])))) calls.push({ id, source, skills });
  return calls;
}
