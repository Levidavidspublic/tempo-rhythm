// The browser's side of deleting an account: asking, telling the other tabs, and leaving nothing behind here.
import { LANG_STORAGE_KEY } from "../i18n";
import { type FailureCode, fail, reason } from "../insforge/flow/contract";
import { currentPush } from "../reach/browser";
import { TEXT_SIZE_STORAGE_KEY } from "../settings/textSize";
import { DYSLEXIA_STORAGE_KEY, THEME_STORAGE_KEY } from "../theme-script";
import { callAccess, GONE_HEADER, type Gone } from "./client";

/** The server looks for some seconds itself. After this the reply is lost. */
const patient = Object.assign(
  (url: Parameters<typeof fetch>[0], init?: RequestInit) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(60_000) }),
  { preconnect: () => {} }
) as typeof fetch;

type Look = "deleted" | "here" | "busy" | "expired" | "lost";
/** It works without a session, because the session goes with the account. This one address of the connector takes it. */
async function look(ticket: string): Promise<Look> {
  const response = await fetch("/api/connect/tokens", {
    method: "POST",
    headers: { "x-tempo-session": "1", [GONE_HEADER]: ticket },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (response?.status === 403) return "expired";
  const data = response?.ok ? await response.json().catch(() => null) : null;
  return (["deleted", "here", "busy"] as const).find((state) => state === data?.state) ?? "lost";
}

/** Words that come back as the same few letters. A note in the browser needs to tell people apart, not to name them. */
function mark(words: string) {
  let hash = 0x811c9dc5;
  for (const letter of words) hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193) >>> 0;
  return hash.toString(36);
}

type Note = { ticket: string; at: number };
/** For a browser that keeps nothing. */
const memory = new Map<string, Note>();
const notes = {
  read(key: string): Note | null {
    try {
      const { ticket, at } = JSON.parse(sessionStorage.getItem(key) ?? "null") ?? {};
      if (typeof ticket === "string" && Number.isSafeInteger(at)) return { ticket, at };
    } catch {
      // Then what this page remembers has to do.
    }
    return memory.get(key) ?? null;
  },
  write(key: string, note: Note) {
    memory.set(key, note);
    try {
      sessionStorage.setItem(key, JSON.stringify(note));
    } catch {
      // As above.
    }
  },
  drop(key: string) {
    memory.delete(key);
    try {
      sessionStorage.removeItem(key);
    } catch {
      // As above.
    }
  },
};

/** The server stops waiting for InsForge after some seconds. After this long nothing is on its way any more. */
export const QUIET_MS = 60_000;
/** Our own server said no before it asked InsForge for anything. */
const REFUSED: ReadonlySet<FailureCode> = new Set(["forbidden", "conflict", "validation", "approval", "session", "missing"]);

/**
 * One deletion, from the first request until somebody knows how it ended. The note of it stays in this tab, so a screen
 * that is drawn anew goes on with it. While it is open, calling again only looks, and no refusal can close it.
 * When it throws, nothing was sent, or our server refused the first request: then nothing was deleted.
 */
function deletion(name: string, ask: () => Promise<{ ticket?: string }>, send: () => Promise<{ state: Gone }>) {
  const key = `tempo:deleting:${mark(name)}`;
  async function find({ ticket, at }: Note): Promise<Gone> {
    const seen = await look(ticket);
    const quiet = seen === "here" && Date.now() - at > QUIET_MS;
    if (seen !== "deleted" && seen !== "expired" && !quiet) return "unsure";
    notes.drop(key);
    return seen;
  }
  const run = async (): Promise<Gone> => {
    const open = notes.read(key);
    if (open) return find(open);
    const { ticket } = await ask();
    if (!ticket) return fail("unavailable");
    const note = { ticket, at: Date.now() };
    notes.write(key, note);
    try {
      if ((await send()).state === "deleted") {
        notes.drop(key);
        return "deleted";
      }
    } catch (error) {
      if (REFUSED.has(reason(error))) {
        notes.drop(key);
        throw error;
      }
    }
    return find(note);
  };
  return Object.assign(run, { open: () => notes.read(key) !== null });
}
export type Deletion = ReturnType<typeof deletion>;

/** The account of whoever is signed in here. The id only tells this browser's notes apart: the server reads the session. */
export const ownAccount = (uid: string) =>
  deletion(
    `own ${uid}`,
    () => callAccess("delete_ask", {}, patient),
    () => callAccess("delete_me", {}, patient)
  );

/** For an admin. */
export const someoneElse = (id: string) =>
  deletion(
    `other ${id}`,
    () => callAccess("delete_ask_person", { id }, patient),
    () => callAccess("delete_person", { id }, patient)
  );

const tabKey = (uid: string) => `tempo:own-ticket:${mark(uid)}`;
/** Half of what the server gives it. */
const RENEW_MS = 12 * 3_600_000;

/** While this tab is signed in it gets a ticket, so that it can still ask about its account when the session is over. */
export async function keepTicket(uid: string) {
  const note = notes.read(tabKey(uid));
  if (note && Date.now() - note.at < RENEW_MS) return;
  const { ticket } = await callAccess<{ ticket?: string }>("gone_ticket").catch(() => ({ ticket: undefined }));
  if (ticket) notes.write(tabKey(uid), { ticket, at: Date.now() });
}

/** Did this tab's session end because the account is gone? Any doubt is a no: then the drafts stay for the next sign-in. */
export async function isGone(uid: string) {
  const note = notes.read(tabKey(uid));
  return !!note && (await look(note.ticket)) === "deleted";
}

const NEWS = "tempo:account-gone";

/** Tells this tab and every other open one. */
export function announceGone(id: string) {
  window.dispatchEvent(new CustomEvent(NEWS, { detail: id }));
  try {
    const channel = new BroadcastChannel(NEWS);
    channel.postMessage(id);
    channel.close();
  } catch {
    // The other tabs find out at their next request.
  }
}

export function watchGone(tell: (id: string) => void) {
  const here = (event: Event) => tell(String((event as CustomEvent).detail));
  window.addEventListener(NEWS, here);
  let channel: BroadcastChannel | undefined;
  try {
    channel = new BroadcastChannel(NEWS);
    channel.onmessage = (event) => tell(String(event.data));
  } catch {
    // As above.
  }
  return () => {
    window.removeEventListener(NEWS, here);
    channel?.close();
  };
}

/** How this device looks, in words that say nothing about a person. */
const LOOKS: ReadonlySet<string> = new Set([
  THEME_STORAGE_KEY,
  DYSLEXIA_STORAGE_KEY,
  TEXT_SIZE_STORAGE_KEY,
  LANG_STORAGE_KEY,
]);

/** Everything the app kept in this tab and this browser goes, whatever it is called. New keys are covered too. */
export function forgetPerson(stores: () => Pick<Storage, "length" | "key" | "removeItem">[] = browserStores) {
  for (const store of stores())
    try {
      const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
      for (const key of keys) if (key !== null && !LOOKS.has(key)) store.removeItem(key);
    } catch {
      // Storage that is switched off keeps nothing.
    }
}
function browserStores() {
  return (["sessionStorage", "localStorage"] as const).flatMap((name) => {
    try {
      return [window[name]];
    } catch {
      return [];
    }
  });
}

/** This browser gets no more messages, and the ones it still shows go. */
export async function stopMessages() {
  try {
    await (await currentPush())?.unsubscribe();
    const worker = await navigator.serviceWorker?.getRegistration("/");
    for (const note of (await worker?.getNotifications()) ?? []) note.close();
  } catch {
    // The server has no address of this browser any more, so nothing is sent.
  }
}
