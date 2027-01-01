/**
 * The one way to read or write whose words this browser keeps and when that person left. A read has three answers: a
 * value, empty, or UNREADABLE. "I could not read it" never counts as "there is nothing there": the caller then shows no
 * saved words, deletes nothing, puts nobody else's name on anything, and looks again later.
 */
export const UNREADABLE = null;
type Area = "localStorage" | "sessionStorage";
type Readable = Pick<Storage, "getItem">;

/** At once a second time. After that it is up to the caller to come back. */
export function lookIn(store: Readable, key: string): string | typeof UNREADABLE {
  for (let tries = 0; tries < 2; tries++)
    try {
      return store.getItem(key) ?? "";
    } catch {
      // Once more.
    }
  return UNREADABLE;
}
export function look(area: Area, key: string): string | typeof UNREADABLE {
  if (typeof window === "undefined") return "";
  return lookIn({ getItem: (key) => window[area]?.getItem(key) ?? null }, key);
}
/** False when it is not there afterwards. */
export const put = (area: Area, key: string, value: string) =>
  putIn({ setItem: (key, value) => window[area].setItem(key, value) }, key, value);
export function putIn(store: Pick<Storage, "setItem">, key: string, value: string): boolean {
  for (let tries = 0; tries < 2; tries++)
    try {
      store.setItem(key, value);
      return true;
    } catch {
      // Once more.
    }
  return false;
}

/**
 * The mark of this person's last chosen sign-out in this browser. It stays after the next sign-in. Every saved record
 * carries the mark of its own session, and the two are only compared for being the same: a clock that was set back
 * changes nothing.
 */
export const signOutKey = (id: string) => "tempo:flow:sign-out:" + id;
export const signOutNote = (id: string) => look("localStorage", signOutKey(id));
/** The place of a mark that could not be read while the words were written. */
export const IN_DOUBT = "?";

/**
 * May a record with this mark of its own be opened? Yes, no, or UNREADABLE. Without any mark in the browser nobody has
 * left, and the words stay.
 */
export function opens(id: string, own = ""): boolean | typeof UNREADABLE {
  const last = signOutNote(id);
  if (last === UNREADABLE) return UNREADABLE;
  return last === "" || own === IN_DOUBT || own === last;
}
