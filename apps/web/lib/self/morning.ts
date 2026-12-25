// The words in "Plan my day with me". They live in the memory of the running Workspace only, with its drafts: so they stay
// when the form goes away (a small day, another screen), and are gone after a reload, at sign-out and for anyone else.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { SessionDrafts } from "@/components/flow/Pages";

export type Morning = {
  text: string;
  opened: boolean;
  /** What the page says under the form. */
  note: string;
  /** The words went out, and the answer is not here yet. */
  asking: boolean;
  /** A plan was made, and the open Today has not read its cards yet. */
  stale: boolean;
};
const START: Morning = { text: "", opened: false, note: "", asking: false, stale: false };
const all = new WeakMap<object, Morning>();
const heard = new Set<() => void>();
const hear = (tell: () => void) => {
  heard.add(tell);
  return () => void heard.delete(tell);
};
export const readMorning = (of: object | null): Morning => (of && all.get(of)) || START;
/** Only spaces are no words. */
export const hasWords = (of: object | null) => readMorning(of).text.trim() !== "";

/** An early version of this branch stored the words in the tab. */
const STORED_ONCE = "tempo:coach:self-morning";

export function useMorning(drafts: SessionDrafts | null) {
  const [own] = useState({});
  const of = drafts ?? own;
  const read = useCallback(() => readMorning(of), [of]);
  const change = useCallback((next: Partial<Morning>) => {
    all.set(of, { ...readMorning(of), ...next });
    for (const tell of heard) tell();
  }, [of]);
  useEffect(() => {
    if (drafts?.pages.delete(STORED_ONCE)) drafts.flush();
  }, [drafts]);
  return { morning: useSyncExternalStore(hear, read, read), read, change };
}
