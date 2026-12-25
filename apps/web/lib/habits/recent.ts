import type { Journal } from "./model";

const key = "tempo:habits:recent:v1";
type Store = Pick<Storage, "getItem" | "setItem"> | null;
type Now = Pick<Journal, "day" | "seen">;

/** Remembers, in this tab only, the habit this person last made or touched. Its id, never its name. */
export function touch(store: Store, uid: string, now: Now, id: string) {
  try {
    store?.setItem(key, JSON.stringify({ uid, day: now.day, seen: now.seen, id }));
  } catch {
    // Without storage a small day shows the choice or the first habit, as before.
  }
}

/** It counts on that day only, and until another habit is chosen: a choice changes `seen`. */
export function recall(store: Store, uid: string, now: Now): string | null {
  try {
    const saved = JSON.parse(store?.getItem(key) ?? "null");
    return saved?.uid === uid && saved.day === now.day && saved.seen === now.seen ? saved.id : null;
  } catch {
    return null;
  }
}
