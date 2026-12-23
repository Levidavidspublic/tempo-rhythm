// Shows the coach's browser messages (apps/web/lib/reach). It caches nothing and touches no other request.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // A browser asks for a visible message every time, so an unreadable one still shows something.
  }
  const { id, kind, body, url } = message;
  event.waitUntil(
    Promise.all([
      self.registration.showNotification("Tempo", {
        body: body || "The coach left you a message.",
        // The same message replaces itself.
        tag: id,
        data: { id, kind, url },
        actions: [
          { action: "snooze", title: kind === "start" ? "In 10 minutes" : "In an hour" },
          { action: "skip", title: "Skip this one" },
        ],
      }),
      // An open Tempo shows it at once.
      self.clients
        .matchAll({ type: "window" })
        .then((pages) => pages.map((page) => page.postMessage({ type: "tempo-reach" }))),
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { id, kind, url } = event.notification.data ?? {};
  const action = event.action || "open";
  const answer = id
    ? fetch("/api/flow/reach", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify({ op: "answer", id, action, minutes: kind === "start" ? 10 : 60 }),
      }).then(
        (response) => response.ok,
        () => false
      )
    : Promise.resolve(false);
  // Only a page of this site. A lost answer (signed out, offline) opens the messages, to try again there.
  const page = typeof url === "string" && /^\/[a-z]/.test(url) ? url : "/notifications";
  event.waitUntil(
    action === "open"
      ? Promise.all([answer, self.clients.openWindow(page)])
      : answer.then((ok) => (ok ? undefined : self.clients.openWindow("/notifications")))
  );
});
