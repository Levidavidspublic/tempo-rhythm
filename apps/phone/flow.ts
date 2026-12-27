import { createFlow, fail, type Session } from "../../packages/core";

// The browser preview uses its local, same-origin adapter. Native sends the
// session cookie directly. Neither path uses a shared browser cookie jar.
export function phoneFlow(current: () => Session, authorization: () => string | undefined,
  native: boolean, web: string) {
  return createFlow(async (path, init) => {
    const session = current();
    if (session.status !== "approved" || !session.account.profile?.onboardedAt)
      return fail("approval");
    const bearer = authorization();
    if (!bearer?.startsWith("Bearer ")) return fail("session");
    const headers = new Headers(init.headers);
    if (native) headers.set("Cookie", "insforge_access_token=" + encodeURIComponent(bearer.slice(7)));
    else headers.set("Authorization", bearer);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch((native ? web : "") + path, {
        ...init, headers, signal: controller.signal, credentials: "omit", redirect: "error",
      });
      const body = await response.json();
      if (current() !== session || bearer !== authorization()) return fail("session");
      return { ok: response.ok, json: async () => body };
    } finally { clearTimeout(timer); }
  }, Intl.DateTimeFormat().resolvedOptions().timeZone);
}
