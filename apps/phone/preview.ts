// Local Expo export only. The browser cannot set a Cookie header. Adapt its
// in-memory SDK session for the existing localhost routes, without a cookie jar.
import { resolve } from "node:path";

export async function preview(request: Request, bundle: string, web: string) {
  const { pathname } = new URL(request.url);
  const refuse = () => Response.json({ error: "session" }, { status: 403 });
  if (pathname.startsWith("/api/")) {
    if (!/^http:\/\/localhost:\d+$/.test(web) || request.method !== "POST" ||
      !["/api/flow/capture", "/api/flow/coach", "/api/flow/reach", "/api/chat"].includes(pathname) ||
      request.headers.get("x-tempo-session") !== "1" ||
      request.headers.get("sec-fetch-site") === "cross-site") return refuse();
    const auth = request.headers.get("authorization");
    if (!auth?.startsWith("Bearer ")) return refuse();
    const upstream = await fetch(web + pathname, {
      method: "POST", redirect: "error", signal: request.signal, body: await request.text(),
      headers: { "content-type": "application/json", "x-tempo-session": "1",
        cookie: "insforge_access_token=" + encodeURIComponent(auth.slice(7)) },
    });
    return new Response(upstream.body, {status:upstream.status,
      headers:{"content-type":"application/json","cache-control":"no-store"}});
  }
  const path = resolve(bundle, "." + (pathname === "/" ? "/index.html" : pathname));
  if (request.method !== "GET" || !path.startsWith(resolve(bundle) + "/")) return refuse();
  const file = Bun.file(path);
  return await file.exists() ? new Response(file) : new Response(null, {status:404});
}

if (import.meta.main) {
  const bundle = process.env.PHONE_EXPORT;
  const web = process.env.EXPO_PUBLIC_TEMPO_URL;
  if (!bundle || !web) throw Error("Set PHONE_EXPORT and EXPO_PUBLIC_TEMPO_URL.");
  Bun.serve({ hostname: "127.0.0.1", port: 8081, fetch: req => preview(req, bundle, web) });
}
