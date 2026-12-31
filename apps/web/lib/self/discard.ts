import { clearTabState, type TabStateStore } from "../tab-state";

type Stores = {
  localStorage: TabStateStore & Pick<Storage, "getItem">;
  sessionStorage: TabStateStore & Pick<Storage, "getItem">;
  addEventListener?: (type: "pagehide", look: () => void) => void;
};

/** Where this browser keeps typed words that were not saved. The person's id and a colon follow. */
const DRAFTS = [
  "tempo:page:", // pages, daily and weekly notes
  "tempo:planner:", // edits of tasks, steps and goals
  "tempo:removed-event:", // an event that was removed while it was edited
];
/**
 * Auth.tsx leaves this note once a chosen sign-out is confirmed, and takes it away when the same person is let in again.
 * So while it is there, no draft of this person belongs in this browser. A failed sign-out or an ended session leaves none.
 */
const SIGNED_OUT = "tempo:flow:sign-out:";
const TAB = "tempo:flow:tab:v1";
const LOOK_AGAIN_MS = 500;

/** One key that will not go does not keep the others. */
function removeAll(store: TabStateStore, prefixes: string[]) {
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
  for (const key of keys) {
    if (key === null || !prefixes.some((prefix) => key.startsWith(prefix))) continue;
    try {
      store.removeItem(key);
    } catch {
      // This one stays.
    }
  }
}

/** False when the tab holds the work of somebody else. */
function clearTab(id: string, tab: Stores["sessionStorage"]) {
  const saved = tab.getItem(TAB);
  if (saved && JSON.parse(saved).owner !== id) return false;
  tab.removeItem(TAB);
  return true;
}

/** Does nothing until the sign-out is confirmed. */
function clearSignedOut(id: string, browser: Stores) {
  try {
    const store = browser.localStorage;
    if (!store.getItem(SIGNED_OUT + id)) return;
    removeAll(store, DRAFTS.map((prefix) => `${prefix}${id}:`));
  } catch {
    // Without the note nobody knows, so nothing more goes.
    return;
  }
  try {
    clearTab(id, browser.sessionStorage);
  } catch {
    // Storage is optional.
  }
}

const watched = new Set<string>();
/**
 * The server answers after discardWork, and an editor or a late reply can still write until its screen is gone.
 * So this page looks again until it closes. Once the person is let in again the note is gone, and new drafts stay.
 */
function keepClear(id: string, browser: Stores) {
  if (!browser.addEventListener || watched.has(id)) return;
  watched.add(id);
  const look = () => clearSignedOut(id, browser);
  setInterval(look, LOOK_AGAIN_MS);
  browser.addEventListener("pagehide", look);
}

/** Only for a chosen sign-out, including its announcement to the person's other tabs. */
export function discardWork(id: string, browser: Stores = window) {
  try {
    removeAll(browser.localStorage, [`tempo:coach:live:${id}:name:`]);
  } catch {
    // Tab storage can still be available.
  }
  try {
    if (clearTab(id, browser.sessionStorage)) clearTabState(browser.sessionStorage);
  } catch {
    // Storage is optional.
  }
  clearSignedOut(id, browser);
  keepClear(id, browser);
}
