// The browser's side of deleting an account: asking, telling the other tabs, and leaving nothing behind here.
import { LANG_STORAGE_KEY } from "../i18n";
import { fail, reason, validId } from "../insforge/flow/contract";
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

/** For the request that deletes: a no counts only with the status of a no. Whatever a gateway puts in its place is unclear. */
const strict = Object.assign(
  async (...sent: Parameters<typeof fetch>) => {
    const answer = await patient(...sent);
    return answer.ok || answer.status === 409 ? answer : new Response(null, { status: 503 });
  },
  { preconnect: () => {} }
) as typeof fetch;

/** What this tab remembers. For a browser that keeps nothing, this page does. */
const memory = new Map<string, string>();
const notes = {
  read(key: string): string | null {
    try {
      const kept = sessionStorage.getItem(key);
      if (kept !== null) return kept;
    } catch {
      // As above.
    }
    return memory.get(key) ?? null;
  },
  write(key: string, value: string) {
    memory.set(key, value);
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // As above.
    }
  },
  drop(...keys: string[]) {
    for (const key of keys) {
      memory.delete(key);
      try {
        sessionStorage.removeItem(key);
      } catch {
        // As above.
      }
    }
  },
};

/** It works without a session, because the session goes with the account. This one address of the connector takes it. */
async function look(ticket: string): Promise<Gone> {
  const response = await fetch("/api/connect/tokens", {
    method: "POST",
    headers: { "x-tempo-session": "1", [GONE_HEADER]: ticket },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (response?.status === 403) return "expired";
  const data = response?.ok ? await response.json().catch(() => null) : null;
  return data?.state === "deleted" || data?.state === "here" ? data.state : "unsure";
}

/**
 * Deleting one account. One bit decides what can be said: did a request to delete it leave this tab? It is written before
 * the request goes, stays through a new drawing and a reload, and only a look that finds the account gone takes it away.
 * It throws only while the bit is not set: then nothing was deleted. After that, whatever comes back, a look decides.
 */
function deletion(
  id: string,
  ask: () => Promise<{ ticket?: string }>,
  send: (ticket: string) => Promise<{ state: Gone }>
) {
  const sent = `tempo:deleting:${id}`;
  const pass = `tempo:gone-ticket:${id}`;
  const open = () => notes.read(sent) !== null;
  const canLook = () => notes.read(pass) !== null;
  async function find(): Promise<Gone> {
    const ticket = notes.read(pass);
    const state = ticket ? await look(ticket) : "expired";
    if (state === "deleted") notes.drop(sent, pass, ...(ownTicket().id === id ? [OWN] : []));
    if (state === "expired") notes.drop(pass);
    return state;
  }
  /** Asks for it, also when it was asked for before: twice does no harm. */
  async function again(): Promise<Gone> {
    let ticket: string;
    try {
      ticket = (await ask()).ticket || fail("unavailable");
      notes.write(pass, ticket);
    } catch (error) {
      if (reason(error) === "stale") return "switched";
      if (open()) return find();
      throw error;
    }
    notes.write(sent, "1");
    const state = await send(ticket).then(
      (answer) => answer.state,
      (error) => (reason(error) === "stale" ? "switched" : null)
    );
    if (state === "switched") return state;
    if (state !== "deleted") return find();
    notes.drop(sent, pass, ...(ownTicket().id === id ? [OWN] : []));
    return state;
  }
  return Object.assign(() => (open() ? find() : again()), { again, open, canLook });
}
export type Deletion = ReturnType<typeof deletion>;

/** The account this screen shows. The server gives a ticket only while that is who is signed in, and deletes only with it. */
export const ownAccount = (uid: string) =>
  deletion(
    uid,
    async () => {
      const out = await callAccess<{ ticket?: string }>("delete_ask", { id: uid }, patient);
      // It also does for the look on the sign-in page, when the tab has no other one.
      if (out.ticket && ownTicket().id !== uid) notes.write(OWN, JSON.stringify({ id: uid, ticket: out.ticket, at: Date.now() }));
      return out;
    },
    (ticket) => callAccess("delete_me", { ticket }, strict)
  );

/** For an admin. */
export const someoneElse = (id: string) =>
  deletion(
    id,
    () => callAccess("delete_ask_person", { id }, patient),
    (ticket) => callAccess("delete_person", { id, ticket }, strict)
  );

/** The ticket of whoever is signed in in this tab. There is only one, so nobody is taken for the person before. */
const OWN = "tempo:own-ticket";
/** Half of what the server gives it. */
const RENEW_MS = 12 * 3_600_000;
function ownTicket(): { id?: string; ticket?: string; at?: number } {
  try {
    return JSON.parse(notes.read(OWN) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/** While this tab is signed in it gets a ticket, so that it can still ask about its account when the session is over. */
export async function keepTicket(id: string) {
  const kept = ownTicket();
  if (kept.id === id && Date.now() - (kept.at ?? 0) < RENEW_MS) return;
  const { ticket } = await callAccess<{ ticket?: string }>("gone_ticket").catch(() => ({ ticket: undefined }));
  if (ticket) notes.write(OWN, JSON.stringify({ id, ticket, at: Date.now() }));
}

/** Did this tab's session end because the account is gone? Any doubt is a no: then the drafts stay for the next sign-in. */
export async function isGone(id = ownTicket().id) {
  const kept = ownTicket();
  return !!kept.ticket && kept.id === id && (await look(kept.ticket)) === "deleted";
}

/** For a tab that lands on the sign-in page: the person's words go when the account is gone, and stay when it is not. */
export async function clearIfGone(stores?: Parameters<typeof forgetPerson>[1]) {
  const { id } = ownTicket();
  if (!id || !(await isGone(id))) return;
  notes.drop(OWN);
  forgetPerson(id, stores);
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

/** What Auth.tsx leaves for a sleeping tab when somebody signs out: an id and a time, no words. */
const SIGNED_OUT = "tempo:flow:sign-out:";

/** Keys that go on with the id of the person whose words or answers they keep, and then end or have a colon. */
const PERSONAL = [
  "tempo:page:", // pages, daily and weekly notes
  "tempo:planner:", // edits of tasks, steps and goals
  "tempo:removed-event:",
  "tempo:coach:live:", // names of chats
  "tempo:welcome:1:",
  "tempo:age-answer:",
  "tempo:manual:",
  "tempo-calendar-view:",
  "tempo-calendar-sent:",
  "tempo.tracking.logs:v1:",
];
/** Records of this tab with the person's id inside. In the last three the mark of the session follows it. */
const OWNED: Record<string, (raw: string) => unknown> = {
  "tempo:flow:tab:v1": (raw) => JSON.parse(raw)?.owner,
  "tempo:open-draft": (raw) => JSON.parse(raw)?.owner,
  "tempo:tasks:draft": (raw) => before(JSON.parse(raw)?.of),
  "tempo:brain-dump:session": (raw) => before(JSON.parse(raw)?.of),
  "tempo:tab-person": before,
};
function before(who: unknown) {
  return typeof who === "string" ? who.split(" ")[0] : undefined;
}

/** Only a whole id of another person is a yes. Whatever cannot be read or is not known is a no. */
function belongsToOther(id: string, key: string, read: () => string | null) {
  const start = PERSONAL.find((prefix) => key.startsWith(prefix));
  let owner: unknown;
  if (start) owner = key.slice(start.length).split(":")[0];
  else if (Object.hasOwn(OWNED, key))
    try {
      owner = OWNED[key](read() ?? "null");
    } catch {
      // Nobody can open it either.
    }
  return typeof owner === "string" && validId(owner) && owner !== id;
}

/**
 * Everything the app kept in this tab and this browser goes, whatever it is called. New keys are covered too.
 * Only what clearly belongs to somebody else stays, and the sign-out notes of other people: their own tabs still have
 * to read them.
 */
export function forgetPerson(
  id: string,
  stores: () => Pick<Storage, "length" | "key" | "getItem" | "removeItem">[] = browserStores
) {
  try {
    if (id) indexedDB.deleteDatabase("tempo:lecture:" + id);
  } catch {
    // IndexedDB may be unavailable. Still clear the other browser stores.
  }
  const stays = (key: string) => LOOKS.has(key) || (key.startsWith(SIGNED_OUT) && key !== SIGNED_OUT + id);
  for (const store of stores())
    try {
      const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
      for (const key of keys) {
        if (key === null || stays(key) || belongsToOther(id, key, () => store.getItem(key))) continue;
        try {
          store.removeItem(key);
        } catch {
          // This one will not go. The others still do.
        }
      }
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
