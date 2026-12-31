import { type Book, denied, mergeBooks, outdated, type Snapshot } from "./queue";
import { leftSince, signOutNotes } from "../../self/discard";

const encode = new TextEncoder();
const active = "tempo:offline:active";
/** The sign-out note this person was let in under. The note itself stays after the next sign-in. */
const under = "tempo:offline:under";
const slot = (owner: string) => "tempo:offline:v1:" + owner;
export const full = "Storage is full. Keep this page open and make space before saving again.";
export const unavailable =
  "This window cannot save here. Try a regular window outside private browsing.";
export const wrong = "That phrase did not open your saved words. Try again.";
export function message(e: unknown) {
  if (e instanceof DOMException && e.name === "QuotaExceededError") return full;
  if (e instanceof Error && [denied, outdated, wrong].includes(e.message)) return e.message;
  return unavailable;
}
/** `notes` were read before the server was asked: a sign-out since then still counts. */
export function remember(owner: string, notes: ReturnType<typeof signOutNotes>) {
  localStorage.setItem(under, notes?.get(owner) ?? "");
  localStorage.setItem(active, owner);
}
export function current() {
  const owner = localStorage.getItem(active);
  if (!owner || leftSince(owner, localStorage.getItem(under) ?? "")) throw Error(denied);
  return owner;
}
export function exists(owner: string) {
  return localStorage.getItem(slot(owner)) !== null;
}

type Envelope = { v: number; salt: number[]; iv: number[]; data: string };
export async function unlock(owner: string, phrase: string, snapshot?: Snapshot) {
  const name = slot(owner);
  let raw = localStorage.getItem(name);
  if (!raw && !snapshot) throw Error(denied);
  const old: Envelope | null = raw ? JSON.parse(raw) : null;
  if (old && old.v !== 1) throw Error(outdated);
  const salt = old ? new Uint8Array(old.salt) : crypto.getRandomValues(new Uint8Array(16));
  const base = await crypto.subtle.importKey("raw", encode.encode(phrase), "PBKDF2", false, [
    "deriveKey",
  ]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
  const params = { name: "AES-GCM", additionalData: encode.encode(name) };
  async function decrypt(envelope: Envelope): Promise<Book> {
    if (envelope.v !== 1) throw Error(outdated);
    const bytes = Uint8Array.from(atob(envelope.data), (c) => c.charCodeAt(0));
    const data = await crypto.subtle
      .decrypt({ ...params, iv: new Uint8Array(envelope.iv) }, key, bytes)
      .catch(() => {
        throw Error(wrong);
      });
    return JSON.parse(new TextDecoder().decode(data));
  }
  let book: Book;
  if (old) {
    book = await decrypt(old);
  } else {
    if (!snapshot) throw Error(denied);
    book = { ...snapshot, queue: [], drafts: {} };
  }
  if (book.owner !== owner || current() !== owner) throw Error(denied);
  async function encrypt(next: Book) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = new Uint8Array(
      await crypto.subtle.encrypt({ ...params, iv }, key, encode.encode(JSON.stringify(next)))
    );
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return JSON.stringify({ v: 1, salt: [...salt], iv: [...iv], data: btoa(binary) });
  }
  let disk = book;
  async function save(next: Book, previous = disk) {
    return navigator.locks.request(name, async () => {
      if (current() !== owner || next.owner !== owner) throw Error(denied);
      const stored = localStorage.getItem(name);
      if (!stored && raw) throw Error(denied);
      const latest = stored && stored !== raw ? await decrypt(JSON.parse(stored)) : disk;
      const merged = latest === previous ? next : mergeBooks(previous, next, latest);
      const value = await encrypt(merged);
      if (current() !== owner || localStorage.getItem(name) !== stored) throw Error(denied);
      localStorage.setItem(name, value);
      raw = value;
      disk = merged;
      return merged;
    });
  }
  if (!old) await save(book);
  return { book, save };
}
export type Vault = Awaited<ReturnType<typeof unlock>>;
