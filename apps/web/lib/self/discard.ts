import { clearTabState, type TabStateStore } from "../tab-state";

type Store = TabStateStore & Pick<Storage, "getItem">;
type Stores = { localStorage: Store; sessionStorage: Store };

/** Where this browser keeps typed words that were not saved. The person's id and a colon follow. */
const DRAFTS = [
  "tempo:page:", // pages, daily and weekly notes
  "tempo:planner:", // edits of tasks, steps and goals
  "tempo:removed-event:", // an event that was removed while it was edited
];
const TAB = "tempo:flow:tab:v1";

/**
 * The mark of this person's last chosen sign-out in this browser. It stays after the next sign-in. A draft carries the
 * mark it was opened under, and the two are only compared for being the same: a clock that was set back changes nothing.
 */
export const signOutKey = (id: string) => "tempo:flow:sign-out:" + id;
/** A time and a random number, always of the same length. No two sign-outs share one, whatever the clock says. */
export const newMark = () =>
  Date.now() + Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => String(n).padStart(10, "0")).join("");
/** The place of a mark that could not be read. Words under it are kept: a failed look says nothing about a sign-out. */
export const IN_DOUBT = "?";
/** Empty without a sign-out, null when the browser does not let us look. */
export function signOutNote(id: string) {
  try {
    return localStorage.getItem(signOutKey(id)) ?? "";
  } catch {
    return null;
  }
}
/** Read before the server is asked who is signed in, when nobody knows yet whose note counts. */
export function signOutNotes() {
  try {
    const start = signOutKey("");
    return new Map(Object.keys(localStorage).filter((key) => key.startsWith(start)).map((key) => [key.slice(start.length), localStorage.getItem(key) ?? ""]));
  } catch {
    return null;
  }
}
/** Was there a chosen sign-out since `note`? Without any note in the browser nobody can tell, and the words stay. */
export function leftSince(id: string, note = "") {
  const last = signOutNote(id);
  return !!last && note !== IN_DOUBT && last !== note;
}

/** The note each person was let in under on this page. */
const entered = new Map<string, string>();
export const enter = (id: string, note: string) => void entered.set(id, note);
/** Once the browser lets us look again, the note of that moment counts. */
export function enteredUnder(id: string) {
  const known = entered.get(id) ?? IN_DOUBT;
  if (known !== IN_DOUBT) return known;
  const note = signOutNote(id) ?? IN_DOUBT;
  enter(id, note);
  return note;
}

/** One key that will not go does not keep the others. */
function removeAll(store: Store, prefixes: string[], stale: (raw: string | null) => boolean = () => true) {
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
  for (const key of keys) {
    if (key === null || !prefixes.some((prefix) => key.startsWith(prefix))) continue;
    try {
      if (stale(store.getItem(key))) store.removeItem(key);
    } catch {
      // This one stays.
    }
  }
}
const draftsOf = (id: string) => DRAFTS.map((prefix) => `${prefix}${id}:`);

/** Drafts on this device from before the last chosen sign-out go. Newer ones stay, whoever asks and however late. */
export function dropOld(id: string) {
  try {
    removeAll(localStorage, draftsOf(id), (raw) => {
      let note: string | undefined;
      try {
        note = JSON.parse(raw ?? "null")?.session;
      } catch {
        // Nobody can open it either.
      }
      return leftSince(id, note);
    });
  } catch {
    // Storage is optional.
  }
}

/** What this tab alone keeps. Work of somebody else stays. */
export function discardTab(id: string, browser: Pick<Stores, "sessionStorage"> = window) {
  try {
    const tab = browser.sessionStorage;
    const saved = tab.getItem(TAB);
    if (saved && JSON.parse(saved).owner !== id) return;
    tab.removeItem(TAB);
    clearTabState(tab);
  } catch {
    // Storage is optional.
  }
}

/** The names of chats and what this tab keeps. Drafts on the device stay: whether the sign-out is confirmed is not known here. */
export function discardWork(id: string, browser: Stores = window) {
  try {
    removeAll(browser.localStorage, [`tempo:coach:live:${id}:name:`]);
  } catch {
    // Tab storage can still be available.
  }
  discardTab(id, browser);
}

/** Only for a confirmed, chosen sign-out, in the tab where it was chosen. It waits for no note. */
export function discardAll(id: string, browser: Stores = window) {
  try {
    removeAll(browser.localStorage, draftsOf(id));
  } catch {
    // Tab storage can still be available.
  }
  discardWork(id, browser);
}
