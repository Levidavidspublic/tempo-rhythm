import { clearTabState, type TabStateStore } from "../tab-state";

type Stores = {
  localStorage: TabStateStore;
  sessionStorage: TabStateStore & Pick<Storage, "getItem">;
};

/** Only for a chosen sign-out, including its announcement to the person's other tabs. */
export function discardWork(id: string, browser: Stores = window) {
  try {
    const store = browser.localStorage;
    const prefix = `tempo:coach:live:${id}:name:`;
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i);
      if (key?.startsWith(prefix)) store.removeItem(key);
    }
  } catch {
    // Tab storage can still be available.
  }
  try {
    const tab = browser.sessionStorage;
    const key = "tempo:flow:tab:v1";
    const saved = tab.getItem(key);
    if (saved && JSON.parse(saved).owner !== id) return;
    tab.removeItem(key);
    clearTabState(tab);
  } catch {
    // Storage is optional.
  }
}
