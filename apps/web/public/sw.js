// Shows that the coach left a message (apps/web/lib/reach). It caches nothing.
// The server includes a task preview only for the subscription that opted in.
const LINE = "Tempo has a message for you";
const SIGN_OUT = "/api/auth/insforge/sign-out";
// As long as the app itself keeps a tab copy (TASK_DRAFT_TTL_MS in lib/task-draft-session.ts).
const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let id, taskPreview;
  try {
    ({ id, taskPreview } = event.data.json());
  } catch {
    // A browser asks for a visible message every time, so an unreadable one still shows something.
  }
  event.waitUntil(
    Promise.all([
      // The same message replaces itself.
      self.registration.showNotification("Tempo", { body: typeof taskPreview === "string" ? taskPreview : LINE, tag: typeof id === "string" ? id : undefined }),
      // An open Tempo shows it at once.
      self.clients
        .matchAll({ type: "window" })
        .then((pages) => pages.map((page) => page.postMessage({ type: "tempo-reach" }))),
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/notifications"));
});

/** Turns this browser off, here first, then on the server while the session still counts. */
async function release() {
  const push = await self.registration.pushManager.getSubscription();
  if (!push) return;
  const details = push.toJSON();
  await push.unsubscribe();
  await fetch("/api/flow/reach", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ ...details, op: "unsubscribe" }),
  });
}

// Signing out turns the browser's messages off first. It never stops the sign-out, and holds it 3 seconds at most.
// API traffic otherwise stays with the app.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode === "navigate" && request.method === "GET" && new URL(request.url).origin === self.location.origin) {
    event.respondWith(fetch(request).catch(offlineReader));
    return;
  }
  if (request.method !== "POST" || new URL(request.url).pathname !== SIGN_OUT) return;
  const late = new Promise((done) => setTimeout(done, 3000));
  event.respondWith(Promise.race([release().catch(() => {}), late]).then(() => fetch(request)));
});

// No cached documents or account responses. Only a failed same-origin
// navigation gets this static reader. It can read the current tab's draft.
function offlineReader() {
  return new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Tempo</title>
<style>
  :root { color-scheme:light dark; font: 1.1rem/1.6 system-ui }
  main { max-width: 38rem; margin: 8vh auto; padding: 1rem }
  textarea { width:100%; min-height:40vh; box-sizing:border-box; font:inherit; padding:.75rem }
  button { font:inherit; padding:.5rem 1rem; margin-block:1rem }
</style>
<main>
<h1>You’re offline</h1>
<p id="status">Reconnect to open Tempo. Drafts saved on this device will still be here.</p>
<section hidden>
<label for="draft">Your draft</label>
<textarea id="draft" dir="auto" readonly></textarea>
<button id="copy">Copy draft</button>
<output></output>
</section>
<button id="retry">Try again</button>
</main>
<script>
document.getElementById("retry").onclick = () => location.reload();
const section = document.querySelector("section");
const draft = document.getElementById("draft");
const statusLine = document.getElementById("status");
function hide() {
  section.hidden = true;
  draft.value = "";
  statusLine.textContent = "Reconnect to open Tempo.";
}
// A value, empty, or null when the browser does not let us read. Null is never taken for empty.
function look(area, key) {
  for (let tries = 0; tries < 2; tries++) try { return window[area].getItem(key) ?? ""; } catch { /* Once more. */ }
  return null;
}
const TAB = "tempo:flow:tab:v1";
const SIGN_OUT = "tempo:flow:sign-out:";
const departures = new Map();
let pendingSession, before, removing, again, channel, away = false;
// A suspended page can miss the storage event. If the owner is unreadable,
// remember only sign-out marks, as signOutNotes does in the app.
function marks() {
  try {
    const notes = new Map();
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(SIGN_OUT)) notes.set(key, look("localStorage", key));
    }
    return notes;
  } catch { return null; }
}
// A storage event can arrive before even the owner of the tab copy can be read.
function departed(key, mark) {
  departures.set(key, mark);
  read();
}
function read() {
  clearTimeout(again);
  hide();
  if (away) return;
  const later = () => { again = setTimeout(read, 1000); };
  const raw = look("sessionStorage", TAB);
  if (raw === null) {
    before ??= marks();
    return later();
  }
  if (pendingSession?.raw !== raw) pendingSession = undefined;
  if (!raw) {
    before = undefined;
    removing = undefined;
    departures.clear();
    return;
  }
  try {
    const tab = JSON.parse(raw);
    const key = SIGN_OUT + tab.owner;
    const note = look("localStorage", key);
    if (tab.session === "?" && before && before.get(key) !== null) {
      pendingSession ??= { raw, note: before.get(key) ?? "" };
    }
    before = undefined;
    const left = departures.get(key);
    departures.clear();
    // Compare before trying to write. A full store can still allow removal.
    const session = pendingSession?.note ?? tab.session;
    // A cached page can return to a replacement from a newer sign-in.
    const retryRemoval = removing?.key === key && removing.session === tab.session && removing.savedAt === tab.savedAt;
    removing = undefined;
    if (retryRemoval || (left && left !== session) || (note && session !== "?" && note !== session)) {
      pendingSession = undefined;
      try { sessionStorage.removeItem(TAB); } catch {
        removing = { key, session: tab.session, savedAt: tab.savedAt };
        later();
      }
      return;
    }
    if (note === null) return later();
    if (tab.session === "?") {
      // Keep the first readable mark for this exact copy across failed writes.
      pendingSession ??= { raw, note };
      tab.session = pendingSession.note;
      try { sessionStorage.setItem(TAB, JSON.stringify(tab)); } catch { return later(); }
      pendingSession = undefined;
    }
    const open = look("sessionStorage", "tempo:open-draft");
    if (open === null) return later();
    const pointer = JSON.parse(open || "null");
    // Too old, or a time that cannot be right: not shown, and kept for the app to decide.
    const age = Date.now() - tab.savedAt;
    if (!Number.isSafeInteger(tab.savedAt) || age < 0 || age >= ${DRAFT_TTL_MS}) return;
    if (pointer?.path !== location.pathname || pointer.owner !== tab.owner) return;
    const page = new Map(JSON.parse(tab.data).pages).get(pointer.scope);
    if (!page) return;
    draft.value = [page.title, page.body, pointer.scope.startsWith("form:") ? "" : page.inline].filter(Boolean).join("\\n\\n");
    statusLine.textContent = "Your words are safe on this device. You can read and copy them here.";
    section.hidden = false;
    again = setTimeout(read, tab.savedAt + ${DRAFT_TTL_MS} - Date.now());
  } catch { /* No readable tab copy. Never search another account's drafts. */ }
}
addEventListener("storage", event => {
  if (event.key?.startsWith(SIGN_OUT) && event.newValue !== null) departed(event.key, event.newValue);
  else if (!event.key) hide();
});
// The signing-out tab also sends the mark when local storage is full.
function listen() {
  if (channel) return;
  try {
    channel = new window.BroadcastChannel("tempo:flow:sign-out");
    channel.onmessage = ({ data }) => {
      if (data?.id && data.mark) departed(SIGN_OUT + data.id, data.mark);
    };
  } catch { /* Storage events still work without BroadcastChannel. */ }
}
addEventListener("pagehide", () => {
  away = true;
  channel?.close();
  channel = undefined;
  clearTimeout(again);
  hide();
});
addEventListener("pageshow", () => { away = false; listen(); read(); });
addEventListener("focus", read);
listen();
read();
document.getElementById("copy").onclick = async () => {
  read();
  if (section.hidden) return;
  const output = document.querySelector("output");
  try {
    await navigator.clipboard.writeText(draft.value);
    output.textContent = "Copied";
  } catch {
    draft.focus();
    draft.select();
    output.textContent = "Text selected. Use Copy on your device.";
  }
};
</script></html>`, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  } });
}
