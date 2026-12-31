// What a signed-in person has typed on this page: the drafts of the Workspace, and the words in "Plan my day with me".
// One holder above the Workspace, in memory only. It outlives every screen, a failed read and an access check that comes
// back for the same person. It is empty after a reload, at sign-out and for anyone else.
import { useCallback, useSyncExternalStore } from "react";
import { personChanged } from "../access/person-changed";
import type { SessionDrafts } from "@/components/flow/Pages";

export type Morning = {
  text: string;
  opened: boolean;
  /** What the last answer was. The page works out from this, and from the cards it shows, what it says. */
  answer?: { answeredBy?: string; day: string; question: string; is: "plan" | "waiting" | "full" | "empty" | "lost" | "own"; own?: string; ids?: string[]; cut?: boolean };
  /** The words went out, and the answer is not here yet. */
  asking: boolean;
};
const START: Morning = { text: "", opened: false, asking: false };
let held: { person: string; drafts: SessionDrafts; morning: Morning } | undefined;
const heard = new Set<() => void>();
const hear = (tell: () => void) => {
  heard.add(tell);
  return () => void heard.delete(tell);
};
/** An early version of this branch stored the words in the tab. */
const STORED_ONCE = "tempo:coach:self-morning";

/** The drafts of this person: the same ones for as long as the page lives. Another person empties what was held. */
export function holdDrafts(person: string, open: () => SessionDrafts): SessionDrafts {
  if (typeof window === "undefined") return open();
  if (held?.person !== person) {
    personChanged();
    held = { person, drafts: open(), morning: START };
    if (held.drafts.pages.delete(STORED_ONCE)) held.drafts.flush();
  }
  return held.drafts;
}
export const heldDrafts = () => held?.drafts ?? null;
/** At sign-out. */
export function letGo() {
  held = undefined;
  personChanged();
  for (const tell of heard) tell();
}

export const readMorning = (of: SessionDrafts | null): Morning => (held && held.drafts === of ? held.morning : START);
/** Only spaces are no words. */
export const hasWords = (of: SessionDrafts | null) => readMorning(of).text.trim() !== "";

export function useMorning(drafts: SessionDrafts | null) {
  const read = useCallback(() => readMorning(drafts), [drafts]);
  // An answer that comes after a sign-out, or for someone else, changes nothing.
  const change = useCallback((next: Partial<Morning>) => {
    if (!held || held.drafts !== drafts) return;
    held.morning = { ...held.morning, ...next };
    for (const tell of heard) tell();
  }, [drafts]);
  return { morning: useSyncExternalStore(hear, read, () => START), read, change };
}
