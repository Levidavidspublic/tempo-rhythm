// What stands in the three boxes of "Bring yourself in", so a reload of this tab does not lose it. It goes into the drafts of
// the Workspace (components/flow/Pages.tsx, openDrafts): sessionStorage of this tab only, tied to the signed-in account, gone
// after signing out. Only the words and the source. No import, no list and no file.
// The Workspace has one time for all its drafts, and any edit moves it. So these words carry their own: two hours after the
// person last changed them they are gone, whatever else was typed since.
import type { SessionDrafts } from "@/components/flow/Pages";
import { TASK_DRAFT_TTL_MS } from "../task-draft-session";
import { hasWords } from "./morning";
import type { Box, Source } from "./review";
import type { Doc } from "./zip";

export type Typed = Record<Box, string> & { source: Source };
/** The coach's prefix: the Workspace asks nothing at a reload for these, because the words come back. See `atRisk`. */
const KEY = "tempo:coach:self-import";
const STORED = "tempo:flow:tab:v1";
export const NOTHING: Typed = { memories: "", words: "", skills: "", source: "other" };
const SOURCES: readonly string[] = ["chatgpt", "claude", "grok", "other"];

/** What is kept of the typed words. Over after two hours, and words without a time of their own are over too. */
export function readTyped(drafts: SessionDrafts | null): Typed {
  const kept = drafts?.pages.get(KEY)?.fields;
  if (!drafts || !kept) return NOTHING;
  const age = Date.now() - Number(kept.changedAt ?? Number.NaN);
  if (!(age >= 0 && age < TASK_DRAFT_TTL_MS)) {
    drafts.pages.delete(KEY);
    drafts.flush();
    return NOTHING;
  }
  const { memories = "", words = "", skills = "", source = "" } = kept;
  return { memories, words, skills, source: SOURCES.includes(source) ? (source as Source) : "other" };
}

/** Takes these words out of the stored drafts, also when the whole map is too big to write. The other drafts stay as stored. */
function forgetStored() {
  try {
    const all = JSON.parse(window.sessionStorage.getItem(STORED) ?? "");
    const data = JSON.parse(all.data);
    const pages = data.pages.filter(([key]: [string]) => key !== KEY);
    if (pages.length === data.pages.length) return;
    if (pages.length || data.focus || data.capture) window.sessionStorage.setItem(STORED, JSON.stringify({ ...all, data: JSON.stringify({ ...data, pages }) }));
    else window.sessionStorage.removeItem(STORED);
  } catch {
    // Nothing stored, or the browser refuses. Then the rest stays as it is.
  }
}

/** Only an edit of the text gives the words a new time. Another source changes a draft that is still there, and makes none. */
export function keepTyped(drafts: SessionDrafts | null, typed: Typed, edited: "text" | "source" = "text") {
  if (!drafts || (edited === "source" && readTyped(drafts) === NOTHING)) return;
  const before = drafts.pages.get(KEY)?.fields;
  const sameWords = before && (["memories", "words", "skills"] as const).every((box) => before[box] === typed[box]);
  const changedAt = (sameWords && before.changedAt) || String(Date.now());
  const empty = !typed.memories && !typed.words && !typed.skills;
  if (!empty) drafts.pages.set(KEY, { title: "", body: "", inline: "", base: { title: "", body: "" }, fields: { ...typed, changedAt } });
  else drafts.pages.delete(KEY);
  drafts.flush();
  if (empty) forgetStored();
}

export type Files = Record<Box, Doc[]>;
export const NO_FILES: Files = { memories: [], words: [], skills: [] };
/** The chosen files stay in memory only, for this signed-in session: so leaving the screen does not lose the rest of a long one. */
const chosen = new WeakMap<SessionDrafts, Files>();
export const readFiles = (drafts: SessionDrafts | null): Files => (drafts && chosen.get(drafts)) || NO_FILES;
export function keepFiles(drafts: SessionDrafts | null, files: Files) {
  if (drafts) chosen.set(drafts, files);
}

/** Is there something here that a reload would lose: a chosen file, words for the plan of the day, or words that the browser did not keep (blocked, or full)? */
export function atRisk(drafts: SessionDrafts | null): boolean {
  if (Object.values(readFiles(drafts)).some((docs) => docs.length) || hasWords(drafts)) return true;
  const typed = readTyped(drafts);
  if (typed === NOTHING) return false;
  try {
    const pages = JSON.parse(JSON.parse(window.sessionStorage.getItem(STORED) ?? "").data).pages as [string, { fields?: Partial<Typed> }][];
    const kept = pages.find(([key]) => key === KEY)?.[1].fields;
    return (["memories", "words", "skills"] as const).some((box) => kept?.[box] !== typed[box]);
  } catch {
    return true;
  }
}

const watched = new Set<{ drafts: SessionDrafts | null }>();
let listening = false;
/** Asks before a reload while something is at risk. Each open screen of the Workspace says whose drafts these are. */
export function watchTyped(drafts: SessionDrafts | null) {
  const one = { drafts };
  watched.add(one);
  if (!listening) {
    listening = true;
    window.addEventListener("beforeunload", (event) => {
      if (![...watched].some((open) => atRisk(open.drafts))) return;
      event.preventDefault();
      event.returnValue = true;
    });
  }
  return () => void watched.delete(one);
}
