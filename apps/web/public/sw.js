// Shows that the coach left a message (apps/web/lib/reach). It caches nothing.
// Browsers are shared, so it never shows the message itself: the words load in Tempo, for whoever is signed in there.
const LINE = "Tempo has a message for you";
const SIGN_OUT = "/api/auth/insforge/sign-out";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let id;
  try {
    ({ id } = event.data.json());
  } catch {
    // A browser asks for a visible message every time, so an unreadable one still shows something.
  }
  event.waitUntil(
    Promise.all([
      // The same message replaces itself. Whatever else came with it is not shown.
      self.registration.showNotification("Tempo", { body: LINE, tag: typeof id === "string" ? id : undefined }),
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
// Every other request is left alone.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "POST" || new URL(request.url).pathname !== SIGN_OUT) return;
  const late = new Promise((done) => setTimeout(done, 3000));
  event.respondWith(Promise.race([release().catch(() => {}), late]).then(() => fetch(request)));
});
