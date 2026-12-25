// The list a person looks through before anything is saved, and the calls that save what they kept.
import type { Fields } from "../insforge/flow/contract";
import { fail, uuid } from "../insforge/flow/contract";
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
  /** The database's name for it. Two with one key are the same for the save. Empty until the database was asked. */
  key: string;
  /** What the database had there when this list was made. The save sends it back, and saves the line only when it is still so. */
  seen: string;
  /** This import has it already, so it can't be changed here any more. */
  saved: boolean;
  /** The same line a second time in this list. It can't be ticked. */
  duplicate: boolean;
  /** Another one above has the same name and says something else. Only one of them can be kept, and the person chooses. */
  second: boolean;
  /** The person has it already. Kept with a tick, it belongs to this import too, so undoing the older one keeps it. */
  here: boolean;
  /** The person corrected or forgot it before, and it is not live now. */
  gone: boolean;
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
const GONE = "you changed or forgot this before";
const RATHER = "Tick this one to keep it instead";
const SAVED = "Saved";
const CHANGED = "Changed after you made this list";
const AWAY = "you don’t have it any more";
/** More new lines than this in one go are for a second import. */
export const MAX_LINES = 2000;

function candidate(box: Box, content: string, source: Source, problem: string | null, more: Partial<Candidate> = {}): Candidate {
  return { id: uuid(), box, content, source, key: "", seen: "", saved: false, duplicate: false, second: false, here: false, gone: false, selected: !problem, note: problem, fits: !problem, day: null, ...more };
}

export const reviewMemories = (raw: string, source: Source): Candidate[] =>
  splitFacts(raw).map(({ content, day }) => candidate("memories", content, source, content.length <= MAX_FACT ? null : "too long", { day }));

export const reviewWords = (raw: string, source: Source): Candidate[] =>
  splitWords(raw).map((word) =>
    candidate("words", word.word === null ? word.meaning : `${word.word} = ${word.meaning}`, source, word.meaning.length <= MAX_MEANING ? null : "too long", { word })
  );

export function reviewSkills(docs: readonly Doc[], source: Source): Candidate[] {
  // A ZIP of skill folders also holds other notes. Only the skills themselves count there. A pasted text has no name.
  const isSkill = (doc: Doc) => /(?:^|\/)SKILL\.md$/i.test(doc.name);
  const folders = new Set(docs.filter(isSkill).map((doc) => doc.pack));
  return docs.filter((doc) => !doc.name || isSkill(doc) || !folders.has(doc.pack)).map((doc) => {
    const skill = readSkill(doc.text, doc.name);
    if (typeof skill === "string") return candidate("skills", doc.name || "Pasted text", source, skill);
    return candidate("skills", `${skill.name}: ${skill.description}`, source, null, { skill });
  });
}

/** What the database says about one line (flow_self 'check'). Only it knows which two texts are the same when it saves. */
export type Answer = { key: string; seen: string; saved?: boolean } & (
  | { is: "live" | "gone" | "new" }
  | { line: string; same: boolean; old: { word: string | null; meaning: string } | null }
  | { same: boolean; old: string | null }
);
export type Answers = Partial<Record<Box, Answer[]>>;
type Asked = Partial<Record<Box | "id", unknown>>;

/** Puts the answers beside the lines: what is here, what is out, what is there twice, and what takes the place of what. */
export function judge(all: readonly Candidate[], answers: ReadonlyMap<string, Answer>): Candidate[] {
  const names = new Set<string>();
  const lines = new Set<string>();
  return all.map((c) => {
    const said = answers.get(c.id);
    if (!c.fits || !said) return c;
    const name = `${c.box} ${said.key}`;
    const again = names.has(name);
    names.add(name);
    const one = { ...c, key: said.key, seen: said.seen, saved: false, duplicate: false, second: false, here: false, gone: false, selected: true, note: null };
    if (again && (c.box === "memories" || ("line" in said && lines.has(said.line)))) return { ...one, duplicate: true, selected: false, note: TWICE };
    if ("line" in said) lines.add(said.line);
    if (again) return { ...one, second: true, selected: false, note: `${c.skill ? "the same name twice" : c.word?.word === null ? "the same rule twice" : "the same word twice"}. ${RATHER}` };
    if ("is" in said) return said.is === "live" ? { ...one, here: true, note: HERE } : said.is === "gone" ? { ...one, gone: true, selected: false, note: GONE } : one;
    if (said.same) return { ...one, here: true, note: HERE };
    if (!said.old) return one;
    return { ...one, note: typeof said.old === "string" ? `instead of your skill “${said.old}”` : `instead of “${said.old.meaning}”` };
  });
}

/** The most lines and bytes in one question to the server, which reads 512 kB. A longer text takes a few. */
export const MOST_ASKED = 5000;
const BYTES_ASKED = 450_000;

/** The first list: asks about every line that can be saved. */
export const checked = async (all: readonly Candidate[], ask: Ask): Promise<Candidate[]> => judge(all, await answersTo(all, ask));

/**
 * The same list after a save that did not go through whole. What this import (`id`) has is locked. A line that is still as it
 * was keeps its tick or its empty box. Where something else is there now, the line says what, and the person chooses again.
 */
export async function checkedAgain(all: readonly Candidate[], id: string, ask: Ask): Promise<Candidate[]> {
  const answers = await answersTo(all, (input) => ask({ ...input, id }));
  const now = judge(all, answers);
  return all.map((c, i) => {
    const said = answers.get(c.id);
    if (!said || c.duplicate) return c;
    const one = { ...now[i], duplicate: false };
    if (said.saved && (c.selected || c.saved)) return { ...one, saved: true, second: false, here: false, gone: false, selected: true, note: SAVED };
    if (said.seen === c.seen && !c.saved) return c;
    return { ...one, selected: false, note: `${CHANGED}: ${one.note ?? AWAY}` };
  });
}

type Ask = (input: Asked) => Promise<Answers>;
/** One question to the server, unless the text is very long. */
async function answersTo(all: readonly Candidate[], ask: Ask): Promise<Map<string, Answer>> {
  const answers = new Map<string, Answer>();
  const lines = all.filter((c) => c.fits);
  for (const part of parts(lines, MOST_ASKED, BYTES_ASKED, sentOf)) {
    const byBox = requests(part, MOST_ASKED, BYTES_ASKED);
    const said = await ask(Object.fromEntries(byBox.map(({ box, items }) => [box, items])));
    for (const { box, ids } of byBox) {
      const own = said[box];
      // An answer that misses a line could call something new that is not.
      if (own?.length !== ids.length) return fail("unavailable");
      for (const [i, id] of ids.entries()) answers.set(id, own[i]);
    }
  }
  return answers;
}

/** The server's side of that question: SQL gets as much at once as in one save, a few at a time. */
export async function askInParts(input: Asked, run: (part: Asked) => Promise<Answers>): Promise<Answers> {
  const lists = (["words", "memories", "skills"] as const).map((box) => ({ box, items: input[box] ?? [] }));
  if (lists.some(({ items }) => !Array.isArray(items) || items.length > MOST_ASKED)) return fail("validation");
  const waiting = lists.flatMap(({ box, items }) => parts(items as unknown[]).map((part, at) => ({ box, part, at })));
  const said: Record<Box, Answer[][]> = { words: [], memories: [], skills: [] };
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const answer = (await run({ [next.box]: next.part, ...(input.id === undefined ? {} : { id: input.id }) }))[next.box];
        if (answer?.length !== next.part.length) return fail("unavailable");
        said[next.box][next.at] = answer;
      }
    })
  );
  return { words: said.words.flat(), memories: said.memories.flat(), skills: said.skills.flat() };
}

/** A tick, or no tick. Of two with one name only one can be kept, so a tick on the one takes it from the other. */
export function tick(list: readonly Candidate[], id: string): Candidate[] {
  const one = list.find((c) => c.id === id);
  if (!one || one.duplicate || one.saved || !one.fits) return [...list];
  const rival = (c: Candidate) => !one.selected && !c.saved && c.key !== "" && c.box === one.box && c.key === one.key;
  return list.map((c) => (c.id === id ? { ...c, selected: !c.selected } : rival(c) && c.selected ? { ...c, selected: false } : c));
}

/**
 * The part of a long list that is shown now, and how many new lines wait for the next time. Only new lines count: what the
 * database knows, live or out, takes no place, so the same file again goes on where the last time stopped. What the person
 * has already always stays, so this import claims it too. Skills are not lines: each file has its own limit.
 */
export function firstLines(all: Candidate[]): { list: Candidate[]; more: number } {
  let room = MAX_LINES;
  let more = 0;
  const list = all.filter((c) => {
    // The first copy is in the list, or waits with the rest.
    if (c.duplicate) return all.length <= MAX_LINES;
    if (c.box === "skills" || c.here || c.gone || !c.fits) return true;
    if (room > 0) {
      room--;
      return true;
    }
    more++;
    return false;
  });
  return { list, more };
}

type Kept = Word & { key: string };
/** What the words take after this import: a new meaning takes the place of the one with the same key. */
export function wordsAfter(words: readonly Kept[], list: readonly Candidate[]): number {
  const all = new Map<string, Word>(words.map((w) => [w.key, w]));
  for (const c of list) if (c.word && c.selected) all.set(c.key, c.word);
  return [...all.values()].reduce((sum, w) => sum + wordSize(w), 0);
}

/** As many as the server takes in one request. */
const MOST = 200;
/** Parts that each fit in one request. */
export function parts<T>(items: readonly T[], most = MOST, bytes = 300_000, sent: (item: T) => unknown = (item) => item): T[][] {
  const out: T[][] = [];
  const encoder = new TextEncoder();
  let size = 0;
  for (const item of items) {
    const own = encoder.encode(JSON.stringify(sent(item))).length;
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

const factOf = (c: Candidate) => ({ content: c.content, ...(c.day ? { validFrom: Date.parse(`${c.day}T00:00:00Z`) } : {}) });
/** What goes to the server of one line. */
const sentOf = (c: Candidate) => c.word ?? c.skill ?? factOf(c);
/** The lines in parts for the server, the words first, and which line each part holds. */
function requests(list: readonly Candidate[], most?: number, bytes?: number): { box: Box; ids: string[]; seen: string[]; items: unknown[] }[] {
  return (["words", "memories", "skills"] as const).flatMap((box) => {
    const mine = list.filter((c) => c.box === box);
    let at = 0;
    return parts(mine.map(sentOf), most, bytes).map((items) => {
      const own = mine.slice(at, at + items.length);
      at += items.length;
      return { box, ids: own.map((c) => c.id), seen: own.map((c) => c.seen), items };
    });
  });
}

/** The lines that Save sends: ticked, and not saved yet. */
export const toSave = (list: readonly Candidate[]) => list.filter((c) => c.selected && c.fits && !c.saved);

/**
 * The requests of one import. Each line goes with what the list said about it (`seen`). The words come first: when they are full, nothing else has been saved. When they need more than
 * one request, the ones that make the list shorter go first (`words` is what is saved now). So a list that fits in the end
 * also fits in between.
 */
export function importCalls(id: string, list: readonly Candidate[], words: readonly Kept[] = [], turn = 0): Record<string, unknown>[] {
  let kept = toSave(list);
  const source = kept[0]?.source ?? "other";
  if (kept.filter((c) => c.word).length > MOST) {
    const old = new Map(words.map((w) => [w.key, wordSize(w)]));
    const grows = (c: Candidate) => (c.word ? wordSize(c.word) - (old.get(c.key) ?? 0) : 0);
    kept = [...kept].sort((a, b) => grows(a) - grows(b));
  }
  return requests(kept).map(({ box, items, seen }) => ({ id, source, [box]: items, seen: { [box]: seen }, ...(turn ? { turn } : {}) }));
}
