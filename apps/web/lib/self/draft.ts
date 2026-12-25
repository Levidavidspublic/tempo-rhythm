// What stands in the three boxes of "Bring yourself in", so a reload of this tab does not lose it. It goes into the drafts of
// the Workspace (components/flow/Pages.tsx, openDrafts): sessionStorage of this tab only, tied to the signed-in account, gone
// after signing out or two hours. Only the words and the source. No import, no list and no file.
import type { SessionDrafts } from "@/components/flow/Pages";
import type { Box, Source } from "./review";

export type Typed = Record<Box, string> & { source: Source };
/** The coach's prefix: the Workspace asks nothing at a reload for these, because the words come back. See `atRisk`. */
const KEY = "tempo:coach:self-import";
const STORED = "tempo:flow:tab:v1";
export const NOTHING: Typed = { memories: "", words: "", skills: "", source: "other" };
const SOURCES: readonly string[] = ["chatgpt", "claude", "grok", "other"];

export function readTyped(drafts: SessionDrafts | null): Typed {
  const kept = drafts?.pages.get(KEY)?.fields;
  if (!kept) return NOTHING;
  const { memories = "", words = "", skills = "", source = "" } = kept;
  return { memories, words, skills, source: SOURCES.includes(source) ? (source as Source) : "other" };
}

export function keepTyped(drafts: SessionDrafts | null, typed: Typed) {
  if (!drafts) return;
  if (typed.memories || typed.words || typed.skills) drafts.pages.set(KEY, { title: "", body: "", inline: "", base: { title: "", body: "" }, fields: { ...typed } });
  else drafts.pages.delete(KEY);
  drafts.flush();
}

/** Are there words here that a reload would lose, because the browser did not keep them (blocked, or full)? */
export function atRisk(drafts: SessionDrafts | null): boolean {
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

let watched: SessionDrafts | null = null;
let listening = false;
/** Asks before a reload while words are at risk, also when the person is on another screen by then. */
export function watchTyped(drafts: SessionDrafts | null) {
  watched = drafts;
  if (listening) return;
  listening = true;
  window.addEventListener("beforeunload", (event) => {
    if (!atRisk(watched)) return;
    event.preventDefault();
    event.returnValue = true;
  });
}
