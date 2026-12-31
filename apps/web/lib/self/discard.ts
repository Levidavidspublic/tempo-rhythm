import { clearTabState, type TabStateStore } from "../tab-state";

// A blocked session store must not let drafts outlive a chosen sign-out.
export const roadmapFallback = new Map<string, string>();

type Stores = {
  localStorage: TabStateStore & Pick<Storage, "getItem">;
  sessionStorage: TabStateStore & Pick<Storage, "getItem">;
};

/** Only for a chosen sign-out, including its announcement to the person's other tabs. */
export function discardWork(id: string, browser: Stores = window) {
  roadmapFallback.clear();
  try {
    // Roadmap also runs outside Flow, so its work can exist without a matching Flow tab.
    const tab = browser.sessionStorage;
    tab.removeItem("tempo:tasks:accounts:draft:" + id);
    for (let i = tab.length - 1; i >= 0; i--) {
      const key = tab.key(i);
      if (key?.startsWith("tempo:roadmap:")) tab.removeItem(key);
    }
  } catch {
    // Keep clearing other stores independently.
  }
  try {
    const store = browser.localStorage;
    // Clear the active pointer first so in-flight saves cannot recreate the vault.
    if (store.getItem("tempo:offline:active") === id) store.removeItem("tempo:offline:active");
    store.removeItem("tempo:offline:v1:" + id);
    store.removeItem("tempo:looks:v1:" + id);
    store.removeItem("tempo:looks:opening");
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
