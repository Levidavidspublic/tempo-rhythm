import { type Description, draw } from "./model";

export type Page = { items: Description[]; note: string; question: string };
export const blank = (): Page => ({ items: [], note: "", question: "" });

// One synchronous write per completed gesture or keystroke. A stale tab forks
// a new page instead of overwriting another tab's work.
export function notebook(store: Storage, owner: string) {
  if (!owner) throw new Error("Choose an account first.");
  const prefix = "tempo.board.1." + encodeURIComponent(owner) + ":";
  let id = store.getItem(prefix + "current") || "1";
  let previous: string | null = null;
  function list() {
    const ids: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(prefix + "page:")) ids.push(key.slice(prefix.length + 5));
    }
    return ids.sort((a, b) => Number(a) - Number(b));
  }
  function next() {
    return String(Math.max(0, ...list().map(Number)) + 1);
  }
  return {
    list,
    current: () => id,
    read(page = id): Page {
      const raw = store.getItem(prefix + "page:" + page);
      const data = raw === null ? blank() : JSON.parse(raw);
      if (typeof data.note !== "string" || typeof data.question !== "string")
        throw new Error("Unreadable page");
      const items = data.items.map(draw);
      store.setItem(prefix + "current", page);
      previous = raw;
      id = page;
      return { ...data, items };
    },
    save(page: Page, copy = false) {
      const value = JSON.stringify(page);
      const target = copy || store.getItem(prefix + "page:" + id) !== previous ? next() : id;
      store.setItem(prefix + "page:" + target, value);
      previous = value;
      id = target;
      store.setItem(prefix + "current", id);
      return id;
    },
  };
}
