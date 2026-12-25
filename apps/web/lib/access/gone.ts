// The browser's side of deleting an account: asking, telling the other tabs, and leaving nothing behind here.
import { LANG_STORAGE_KEY } from "../i18n";
import { fail } from "../insforge/flow/contract";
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

/** An address that answers without a session, because the session goes with the account. */
async function look(ticket: string): Promise<Gone> {
  const response = await fetch("/api/connect/tokens", {
    method: "POST",
    headers: { "x-tempo-session": "1", [GONE_HEADER]: ticket },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const data = response?.ok ? await response.json().catch(() => null) : null;
  return data?.state === "deleted" ? "deleted" : "unsure";
}

/**
 * Deletes the account of whoever is signed in here. The function it gives can be called again after `here` or `unsure`:
 * an account that is already gone ends as `deleted`. When it throws, nothing was asked for yet.
 */
export function ownAccount() {
  let ticket = "";
  return async (): Promise<Gone> => {
    if (ticket && (await look(ticket)) === "deleted") return "deleted";
    if (!ticket) {
      const out = await callAccess<{ ticket?: string }>("delete_ask", {}, patient);
      ticket = out.ticket || fail("unavailable");
    }
    const answer = await callAccess<{ state: Gone }>("delete_me", {}, patient).then(
      ({ state }) => state,
      () => null
    );
    return answer === "deleted" || answer === "here" ? answer : look(ticket);
  };
}

/** For an admin, whose session stays. A lost reply is `unsure`, and the same question again finds out. */
export const someoneElse = (id: string) => async (): Promise<Gone> =>
  callAccess<{ state: Gone }>("delete_person", { id }, patient).then(
    ({ state }) => (state === "deleted" || state === "here" ? state : "unsure"),
    (error) => {
      if (error?.code === "unavailable") return "unsure";
      throw error;
    }
  );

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
