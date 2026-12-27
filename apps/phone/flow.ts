import { createFlow, fail, type Session, type FailureCode, type Send } from "../../packages/core";

// createFlow maps thrown transport errors to unavailable. Return guard failures
// as normal error responses so the session can distinguish reauthentication.
const refuse = (error: FailureCode) => ({ ok: false, json: async () => ({ error }) });

export function phoneFlow(current: () => Session, authorization: () => string | undefined,
  native: boolean, web: string, renew?: () => Promise<boolean>) {
  return createFlow(async (path, init) => {
    const original = current();
    const owner = original.status === "approved" ? original.account.user.id : undefined;
    async function send(retry: boolean): ReturnType<Send> {
      const session = current();
      if (session.status !== "approved" || !session.account.profile?.onboardedAt)
        return refuse("approval");
      if (owner !== session.account.user.id) return refuse("session");
      const bearer = authorization();
      if (!bearer?.startsWith("Bearer ")) return refuse("session");
      const headers = new Headers(init.headers);
      if (native) headers.set("Cookie", "insforge_access_token=" + encodeURIComponent(bearer.slice(7)));
      else headers.set("Authorization", bearer);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45000);
      try {
        const response = await fetch((native ? web : "") + path, {
          ...init, headers, signal: controller.signal, credentials: "omit", redirect: "error",
        });
        const body = await response.json().catch(() => null);
        if (current() !== session || bearer !== authorization()) return fail("session");
        // Only a refusal at the authentication gate is safe to replay. Never
        // replay a timeout, lost response, business error or ambiguous write.
        if (response.status === 401 || (response.status === 403 && (!body?.error || body.error === "session"))) {
          if (retry && renew && await renew()) return send(false);
          return refuse(current().status === "restricted" ? "approval" : "session");
        }
        return { ok: response.ok, json: async () => body };
      } finally { clearTimeout(timer); }
    }
    return send(true);
  }, Intl.DateTimeFormat().resolvedOptions().timeZone);
}
