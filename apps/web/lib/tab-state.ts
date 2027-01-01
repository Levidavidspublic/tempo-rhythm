import { useEffect, useRef } from "react";
import { IN_DOUBT, look, opens, put, signOutNote, UNREADABLE } from "./self/look";

/**
 * What this tab keeps of the signed-in person's work, in sessionStorage only: the /brain-dump
 * dump and sorted plan (`tempo:brain-dump:session`), the pages it saved
 * (`tempo:brain-dump:saved-pages:v1`) and the task draft (`tempo:tasks:draft`). None of it is
 * tied to an account, so when this tab's session goes from signed in to signed out it is all
 * cleared, and the next person to sign in here starts empty. localStorage is never touched.
 *
 * components/providers/providers.tsx runs the watcher below inside the Convex auth provider.
 */

/** Every sessionStorage key that starts with one of these is cleared on sign-out. */
export const TAB_STATE_PREFIXES: readonly string[] = ["tempo:brain-dump:", "tempo:tasks:"];

/** The part of `Storage` clearing needs, so tests can pass a fake. */
export type TabStateStore = Pick<Storage, "length" | "key" | "removeItem">;

/** `useConvexAuth()`'s answer. */
export type AuthSnapshot = { isLoading: boolean; isAuthenticated: boolean };

/** This tab's sessionStorage, or null where there is none or it is blocked. */
export function tabStateStore(): TabStateStore | null {
  try {
    return typeof window === "undefined" ? null : (window.sessionStorage ?? null);
  } catch {
    return null;
  }
}

export function isTabStateKey(key: string): boolean {
  return TAB_STATE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/**
 * Remove every key that starts with a tab-state prefix; other keys stay. Storage that throws
 * is ignored: a key it won't remove stays and the rest still go. Returns how many went.
 */
export function clearTabState(store: TabStateStore | null): number {
  if (!store) return 0;
  let removed = 0;
  for (const key of tabStateKeys(store)) {
    try {
      store.removeItem(key);
      removed += 1;
    } catch {
      // This one stays; keep clearing the others.
    }
  }
  return removed;
}

/**
 * One step of the sign-out watcher. `wasSignedIn` is whether this page has seen a signed-in
 * session since it last cleared. Loading changes nothing: a session being checked or renewed
 * (signed in, loading, signed in) is not a sign-out, and a first load that ends signed out
 * never had anyone signed in. Signed out after signed in, with or without a loading step
 * between, clears once.
 */
export function tabAuthStep(
  wasSignedIn: boolean,
  auth: AuthSnapshot
): { wasSignedIn: boolean; clear: boolean } {
  if (auth.isLoading) return { wasSignedIn, clear: false };
  if (auth.isAuthenticated) return { wasSignedIn: true, clear: false };
  return { wasSignedIn: false, clear: wasSignedIn };
}

/**
 * The watcher: pass `useConvexAuth()`'s answer on every render. When the session goes from
 * signed in to signed out (any sign-out button, account deletion, an expired session), this
 * tab's kept work is cleared, once. Nothing on a first load, nor for a visitor who was never
 * signed in.
 */
export function useClearTabStateOnSignOut({ isLoading, isAuthenticated }: AuthSnapshot): void {
  const wasSignedIn = useRef(false);
  useEffect(() => {
    const step = tabAuthStep(wasSignedIn.current, { isLoading, isAuthenticated });
    wasSignedIn.current = step.wasSignedIn;
    if (step.clear) clearTabState(tabStateStore());
  }, [isLoading, isAuthenticated]);
}

/** Whose words these are: the person's id and the mark of the session they were typed in. */
const PERSON = "tempo:tab-person";
let person = "";
/** The records of this tab wait, unseen and untouched, until their person can be read. */
let waiting = false;
export const tabPerson = () => person;
const idOf = (who: string) => who.split(" ")[0] ?? "";
const opensFor = (id: string, who: string) => idOf(who) === id && opens(id, who.slice(id.length + 1));
/** For a screen that saves late: is this still the tab of the session it was opened in? */
export const stillFor = (who: string) => !who || who === person || who === `${idOf(person)} ${IN_DOUBT}`;
/** True while nothing may be written over the records, not even by a form that opened empty. */
export const recordsWait = () => waiting;
/** What a record carries. Nothing where no session is taken on (the Convex sign-in). */
export const ofNow = () => (person ? { of: person } : {});
/** May this record be shown? Its own session decides, never the one that is open now. Not yet is UNREADABLE. */
export function opensHere(of: unknown): boolean | typeof UNREADABLE {
  if (waiting) return UNREADABLE;
  // Without a session of its own it was let through with the tab.
  const open = typeof of !== "string" || opensFor(idOf(person), of);
  if (open === UNREADABLE) waiting = true;
  return open;
}

/**
 * Call it with every approved person before anything of theirs is drawn. The records above go unless they are from this
 * person's present session. UNREADABLE: nobody can say yet. Nothing was changed, ask again. With `anyway` the person is
 * let in while the records wait. "changed" means that what is on the screen is not to be kept.
 */
export function adoptTab(id: string, anyway = false): "same" | "changed" | typeof UNREADABLE {
  const note = signOutNote(id);
  const mine = look("sessionStorage", PERSON);
  const flow = mine === "" ? look("sessionStorage", "tempo:flow:tab:v1") : "";
  if (note === UNREADABLE || mine === UNREADABLE || flow === UNREADABLE) {
    if (idOf(person) === id) waiting = true;
    if (!anyway) return UNREADABLE;
    person = `${id} ${IN_DOUBT}`;
    waiting = true;
    return "same";
  }
  let before = mine || person;
  try {
    const { owner, session = "" } = JSON.parse(flow || "{}");
    if (owner) before = `${owner} ${session}`;
  } catch {
    // Then whoever this page knew last.
  }
  const same = idOf(before) === id && (note === "" || before.endsWith(` ${IN_DOUBT}`) || before === `${id} ${note}`);
  const changed = waiting || (!same && idOf(person) === id);
  waiting = false;
  // Words without a mark yet get the present one. Otherwise the session keeps its own.
  person = same && !before.endsWith(IN_DOUBT) ? before : `${id} ${note}`;
  if (!same) clearTabState(tabStateStore());
  put("sessionStorage", PERSON, person);
  return changed ? "changed" : "same";
}

/** List first, then remove: removing while walking `key(i)` would skip keys. */
function tabStateKeys(store: TabStateStore): string[] {
  const keys: string[] = [];
  try {
    const count = store.length;
    for (let index = 0; index < count; index += 1) {
      const key = store.key(index);
      if (key !== null && isTabStateKey(key)) keys.push(key);
    }
  } catch {
    // Storage stopped answering: clear what was listed before it did.
  }
  return keys;
}
