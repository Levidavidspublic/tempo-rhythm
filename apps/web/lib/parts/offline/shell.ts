// This worker controls only /offline. Requests containing data never enter Cache Storage.
// The route renders the same locked shell for every person. Only its POST reads the account.
export const worker = `
const name = 'tempo-offline-shell-v1';
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(caches.open(name).then(async cache => (await cache.match(request)) || fetch(request)));
  } else if (url.pathname === '/offline' && request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        // The proxy may redirect navigation while identity is unavailable.
        // The locked shell still checks admission by POST before opening.
        if (response.redirected || response.type === 'opaqueredirect' ||
            (!response.ok && ![401, 403, 404].includes(response.status))) {
          return (await caches.match('/offline', { cacheName:name })) || response;
        }
        if (response.status === 404) {
          await caches.delete(name);
          await self.registration.unregister();
        }
        return response;
      } catch {
        return (await caches.match('/offline', { cacheName:name })) || Response.error();
      }
    })());
  }
});
`;

export async function prepare() {
  await navigator.serviceWorker.register("/offline/worker", { scope: "/offline" });
  await navigator.serviceWorker.ready;
  const response = await fetch("/offline", { redirect: "error", cache: "no-store" });
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) throw Error();
  const doc = new DOMParser().parseFromString(await response.clone().text(), "text/html");
  if (!doc.querySelector("[data-offline-shell]")) throw Error();
  const urls = new Set(
    [
      ...performance.getEntriesByType("resource").map((entry) => entry.name),
      ...Array.from(
        doc.querySelectorAll("script[src], link[href]"),
        (el) => new URL(el.getAttribute("src") || el.getAttribute("href") || "", location.href).href
      ),
    ].filter((url) => url.startsWith(location.origin + "/_next/static/"))
  );
  const cache = await caches.open("tempo-offline-shell-v1");
  await cache.addAll([...urls].map((url) => new Request(url, { redirect: "error" })));
  await cache.put("/offline", response);
}

// The session SDK returns null for both outages and expired sessions. Give
// the offline proxy a per-request signal without changing what the SDK sees.
export function observeIdentity(upstream = fetch) {
  let unavailable = false;
  const observe = Object.assign(
    async (...args: Parameters<typeof fetch>) => {
      try {
        const response = await upstream(...args);
        unavailable = response.status === 429 || response.status >= 500;
        return response;
      } catch (error) {
        unavailable = true;
        throw error;
      }
    },
    { preconnect: upstream.preconnect }
  );
  return { observe, failed: () => unavailable };
}
