import type { Journal } from "./model";

const key = "tempo:habits:recent:v1";
type Store = Pick<Storage, "getItem" | "setItem"> | null;
type Now = Pick<Journal, "day" | "seen">;

// One order of taps for this tab and account, whichever screen they were made on.
let order = { uid: "", taps: 0, kept: 0 };
/** A tap: its place in that order, and the choice for the day (`seen`) that was on screen when it was made. */
export type Tap = { order: typeof order; n: number; seen: string | null };
export function tap(uid: string, seen: string | null): Tap {
  if (order.uid !== uid) order = { uid, taps: 0, kept: 0 };
  return { order, n: ++order.taps, seen };
}

/** Remembers, in this tab only, the habit this person last made or touched. Its id, never its name. */
export function touch(store: Store, now: Now & Pick<Journal, "keep">, id: string, at: Tap) {
  // Late: another account or a later tap came since, or a choice this tab had not shown yet.
  if (at.order !== order || at.n < order.kept || (now.keep && now.seen !== at.seen)) return;
  order.kept = at.n;
  try {
    store?.setItem(key, JSON.stringify({ uid: order.uid, day: now.day, seen: now.seen, id }));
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
