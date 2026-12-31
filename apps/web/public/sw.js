// Shows that the coach left a message (apps/web/lib/reach). It caches nothing.
// The server includes a task preview only for the subscription that opted in.
const LINE = "Tempo has a message for you";
const SIGN_OUT = "/api/auth/insforge/sign-out";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const TASK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

self.addEventListener("push", (event) => {
  let id, taskPreview, taskId, waited;
  try {
    ({ id, taskPreview, taskId, waited } = event.data.json());
  } catch {
    // A browser asks for a visible message every time, so an unreadable one still shows something.
  }
  const many = typeof waited === "number" && waited > 1;
  const options = {
    body: many ? waited + " reminders waited" : typeof taskPreview === "string" ? taskPreview : LINE,
    tag: typeof id === "string" ? id : undefined,
  };
  // The notice carries only the task id. Words stay off the lock screen unless this browser asked.
  if (typeof taskId === "string" && TASK.test(taskId)) options.data = { id: taskId };
  else if (many) options.data = { list: true };
  event.waitUntil(
    Promise.all([
      // The same message replaces itself.
      self.registration.showNotification("Tempo", options),
      // An open Tempo shows it at once.
      self.clients
        .matchAll({ type: "window" })
        .then((pages) => pages.map((page) => page.postMessage({ type: "tempo-reach" }))),
    ])
  );
});

async function openReminder(data) {
  if (data?.list) return self.clients.openWindow("/tasks");
  if (typeof data?.id === "string" && TASK.test(data.id)) {
    let open = "/reminder-wait";
    try {
      const reply = await fetch("/api/flow/reach", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify({ op: "here", taskId: data.id }),
        // A slow network must not leave the tap without an answer.
        signal: AbortSignal.timeout(3000),
      });
      if (reply.ok) {
        const answer = await reply.json();
        if (answer && answer.here === true) open = "/tasks#task-" + data.id;
        else if (answer && answer.here === false) open = "/reminder-gone";
      }
    } catch {
      open = "/reminder-wait";
    }
    return self.clients.openWindow(open);
  }
  return self.clients.openWindow("/notifications");
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openReminder(event.notification.data));
});

function calmPage(gone) {
  const title = gone ? "This reminder is no longer here" : "This reminder can't be opened right now";
  const line = gone ? "You can open Tempo whenever you want." : "You can try again in a little while.";
  return new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tempo</title>
<style>
  :root { color-scheme:light dark; font: 1.1rem/1.6 system-ui }
  main { max-width: 38rem; margin: 8vh auto; padding: 1rem }
</style>
<main>
<h1>${title}</h1>
<p>${line}</p>
</main></html>`, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  } });
}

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
    if (new URL(request.url).pathname === "/reminder-gone") {
      event.respondWith(calmPage(true));
      return;
    }
    if (new URL(request.url).pathname === "/reminder-wait") {
      event.respondWith(calmPage(false));
      return;
    }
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
try {
  const raw = sessionStorage.getItem("tempo:flow:tab:v1");
  const tab = JSON.parse(raw);
  const pointer = JSON.parse(sessionStorage.getItem("tempo:open-draft"));
  const signOut = "tempo:flow:sign-out:" + tab.owner;
  // The note stays after the next sign-in. A draft from before it is over, one that carries it is not.
  const left = () => {
    const note = localStorage.getItem(signOut);
    if (!note || tab.session === "?" || note === tab.session) return false;
    if (sessionStorage.getItem("tempo:flow:tab:v1") === raw) sessionStorage.removeItem("tempo:flow:tab:v1");
    hide();
    return true;
  };
  addEventListener("storage", event => { if (event.key === signOut) left(); else if (!event.key) hide(); });
  addEventListener("pageshow", left);
  if (!left() && pointer?.path === location.pathname && pointer.owner === tab.owner) {
    const page = new Map(JSON.parse(tab.data).pages).get(pointer.scope);
    // Only the signed-in workspace can check whether a saved page moved to Private.
    if (page && pointer.scope.startsWith("form:")) {
      draft.value = [page.title, page.body, pointer.scope.startsWith("form:") ? "" : page.inline].filter(Boolean).join("\\n\\n");
      statusLine.textContent = "Your words are safe on this device. You can read and copy them here.";
      section.hidden = false;
    }
  }
} catch { /* No readable tab copy. Never search another account's drafts. */ }
document.getElementById("copy").onclick = async () => {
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
