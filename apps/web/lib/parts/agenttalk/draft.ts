const prefix = "tempo:agenttalk:";

export function draftKey(owner: string, place: string) {
  return prefix + owner + ":" + place;
}

export function readDraft(owner: string, place: string, store: Pick<Storage, "getItem"> = localStorage) {
  try {
    return store.getItem(draftKey(owner, place)) ?? "";
  } catch {
    return "";
  }
}

export function writeDraft(
  owner: string,
  place: string,
  words: string,
  store: Pick<Storage, "setItem" | "removeItem"> = localStorage,
) {
  try {
    if (words) store.setItem(draftKey(owner, place), words);
    else store.removeItem(draftKey(owner, place));
  } catch {
    /* Private mode can refuse storage. The field still holds the words. */
  }
}
