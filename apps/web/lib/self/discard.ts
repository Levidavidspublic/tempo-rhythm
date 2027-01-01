import { clearTabState, type TabStateStore } from "../tab-state";
import { IN_DOUBT, lookIn, opens, signOutKey, signOutNote, UNREADABLE } from "./look";

export { IN_DOUBT, signOutKey, signOutNote };

// A blocked session store must not let drafts outlive a chosen sign-out.
export const roadmapFallback = new Map<string, string>();

type Store = TabStateStore & Pick<Storage, "getItem">;
type Stores = { localStorage: Store; sessionStorage: Store };

/** Where this browser keeps typed words that were not saved. The person's id and a colon follow. */
const DRAFTS = [
  "tempo:page:", // pages, daily and weekly notes
  "tempo:planner:", // edits of tasks, steps and goals
  "tempo:removed-event:", // an event that was removed while it was edited
];
const TAB = "tempo:flow:tab:v1";

/** A time and a random number, always of the same length. No two sign-outs share one, whatever the clock says. */
export const newMark = () =>
  Date.now() + Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => String(n).padStart(10, "0")).join("");
/** Read before the server is asked who is signed in, when nobody knows yet whose note counts. */
export function signOutNotes() {
  try {
    const start = signOutKey("");
    const notes = new Map<string, string>();
    for (const key of Object.keys(localStorage).filter((key) => key.startsWith(start))) {
      const note = lookIn(localStorage, key);
      if (note === UNREADABLE) return null;
      notes.set(key.slice(start.length), note);
    }
    return notes;
  } catch {
    return null;
  }
}
/** Was there surely a chosen sign-out since `note`? A failed look is no yes. */
export const leftSince = (id: string, note?: string) => opens(id, note) === false;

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

/** The same for a page outside the workspace. The note lies in the tab, beside the words it is about. */
const metKey = (id: string) => "tempo:flow:met:" + id;
const met = new Map<string, string>();
export function leftHere(id: string) {
  let note = met.get(id);
  try {
    note = sessionStorage.getItem(metKey(id)) ?? note;
  } catch {
    // This page still knows it.
  }
  return leftSince(id, note);
}
/** The server named this person. `notes` were read before it was asked. */
export function meet(id: string, notes: ReturnType<typeof signOutNotes>) {
  const note = notes ? (notes.get(id) ?? "") : IN_DOUBT;
  met.set(id, note);
  try {
    sessionStorage.setItem(metKey(id), note);
  } catch {
    // As above.
  }
}
/** Who left, from a message of another tab. Nobody when this page let that person in again after it. */
export function whoLeft(data: unknown) {
  const { id, mark } = (data && typeof data === "object" ? data : { id: data }) as { id?: unknown; mark?: unknown };
  if (typeof id !== "string" || !id) return;
  return mark && signOutNote(id) && !leftHere(id) ? undefined : id;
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
  roadmapFallback.clear();
  try {
    const tab = browser.sessionStorage;
    // These pages also run outside the workspace, so their work can exist without its tab copy.
    removeAll(tab, ["tempo:roadmap:"]);
    tab.removeItem("tempo:tasks:accounts:draft:" + id);
    const saved = lookIn(tab, TAB);
    if (saved === UNREADABLE || (saved && JSON.parse(saved).owner !== id)) return;
    tab.removeItem(TAB);
    clearTabState(tab);
  } catch {
    // Storage is optional.
  }
}

/** The names of chats, the looks and the locked offline copy on this device, and what this tab keeps. Drafts have their own rule. */
export function discardWork(id: string, browser: Stores = window) {
  try {
    const store = browser.localStorage;
    // Clear the active pointer first so in-flight saves cannot recreate the vault.
    if (store.getItem("tempo:offline:active") === id) store.removeItem("tempo:offline:active");
    for (const key of ["tempo:offline:v1:" + id, "tempo:looks:v1:" + id, "tempo:looks:opening"]) store.removeItem(key);
    removeAll(store, [`tempo:coach:live:${id}:name:`]);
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
