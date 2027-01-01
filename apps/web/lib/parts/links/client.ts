import { callFlow } from "../../insforge/flow/operations";
import type { FlowArea } from "../../insforge/flow/contract";
import { reason } from "../../insforge/flow/contract";
import type { Kind, Match, Name, Place } from "./text";

const ask = <T>(op: string, input: Record<string, unknown> = {}) => callFlow<T>("links" as FlowArea, op, input);

/** The names of the person who is signed in now. Another person starts with none. */
type Book = { uid: string; names: readonly Name[]; at: number };
const none: readonly Name[] = [];
let book: Book = { uid: "", names: none, at: 0 };
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
const tell = () => { for (const one of listeners) one(); };

export function watch(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const namesOf = (uid: string) => (book.uid === uid ? book.names : none);

/** A pick that could not be saved waits in this tab. The words stand in the text either way. */
type Pick = { kind: Kind; id: string; name: string };
const key = (uid: string) => "tempo:links:" + uid;
function waiting(uid: string): Pick[] {
  try {
    const list: unknown = JSON.parse(sessionStorage.getItem(key(uid)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function wait(uid: string, list: Pick[]) {
  try {
    if (list.length) sessionStorage.setItem(key(uid), JSON.stringify(list.slice(-50)));
    else sessionStorage.removeItem(key(uid));
  } catch { /* The link is lost, the words are not. */ }
}

export async function load(uid: string, fresh = false) {
  if (book.uid !== uid) book = { uid, names: none, at: 0 };
  else if (!fresh && Date.now() - book.at < 30_000) return;
  if (loading && !fresh) return loading;
  const mine = book;
  mine.at = Date.now();
  const work = (async () => {
    for (const one of waiting(uid)) await save(uid, one);
    const { names } = await ask<{ names: Name[] }>("names");
    if (book !== mine || !Array.isArray(names)) return;
    const left = waiting(uid).filter((one) => !names.some(({ name }) => name === one.name));
    mine.names = [...names, ...left];
    tell();
  })().catch(() => { mine.at = 0; });
  loading = work.finally(() => { if (loading === work) loading = undefined; });
  return loading;
}

async function save(uid: string, one: Pick) {
  try {
    await ask("pick", one);
  } catch (error) {
    // Only a lost connection is tried again. A refused name stays plain words.
    if (reason(error) === "unavailable") return;
  }
  wait(uid, waiting(uid).filter((other) => other.name !== one.name));
}

export async function pick(uid: string, { kind, id, name }: Match) {
  const one = { kind, id, name };
  wait(uid, [...waiting(uid).filter((other) => other.name !== name), one]);
  if (book.uid === uid && !book.names.some((other) => other.name === name)) {
    book.names = [...book.names, one];
    tell();
  }
  await save(uid, one);
  await load(uid, true);
}

export const find = async (query: string) => {
  const { matches } = await ask<{ matches: Match[] }>("find", { query });
  return Array.isArray(matches) ? matches.slice(0, 6) : [];
};
export const mentions = async (kind: Kind, id: string) => {
  const { places } = await ask<{ places: Place[] }>("mentions", { kind, id });
  return Array.isArray(places) ? places : [];
};
