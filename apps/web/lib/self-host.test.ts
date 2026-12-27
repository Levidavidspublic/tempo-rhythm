import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { type NextFetchEvent, NextRequest } from "next/server";
import proxy from "../proxy";
import * as session from "./access/session";
import { SESSION_REQUEST_HEADER } from "./insforge/session-header";
import { getSurface, requestSurface } from "./surface";

const local = "tempo.localhost";
const env = {
  TEMPO_SURFACE: "self-host",
  NEXT_PUBLIC_DATA_BACKEND: "insforge",
  TEMPO_PRODUCTION_HOSTS: "one.test, Live.test.:443",
  BETA_ALLOWLIST_EMAILS: "",
};
const user = { id: "local", email: "reader@example.test", emailVerified: true };

function route(path: string, init?: { method?: string; headers?: Record<string, string> }, host = local) {
  return proxy(new NextRequest(`https://${host}${path}`, init), {} as NextFetchEvent);
}

describe.serial("self-host entry", () => {
  const previous = Object.keys(env).map((key) => [key, process.env[key]] as const);
  beforeEach(() => {
    Object.assign(process.env, env);
  });
  afterEach(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  test("only self-host selects InsForge without an allowlist, including in sign-in actions", () => {
    for (const BETA_ALLOWLIST_EMAILS of [undefined, "", "  "]) {
      const settings = { ...env, BETA_ALLOWLIST_EMAILS };
      expect(getSurface(settings)).toBe("invite-beta");
      expect(getSurface(settings, local)).toBe("invite-beta");
      expect(getSurface({ ...settings, TEMPO_SURFACE: "invite-beta" }, local)).toBe("launch-only");
    }
    expect(requestSurface(new Headers({ host: local }), local)).toBe("invite-beta");
  });

  test("a missing or different backend stays launch-only even with a list", () => {
    for (const NEXT_PUBLIC_DATA_BACKEND of [undefined, "", "convex", "firebase"]) {
      const settings = { ...env, NEXT_PUBLIC_DATA_BACKEND, BETA_ALLOWLIST_EMAILS: user.email };
      expect(getSurface(settings, local)).toBe("launch-only");
    }
  });

  for (const production of ["tempoflow.dev", "www.tempoflow.dev", "live.test"]) {
    test(`${production} stays launch-only in any host source`, async () => {
      for (const [host, forwarded, url] of [
        [production, local, local],
        [local, production, local],
        [local, local, production],
        [local, `${local}, ${production.toUpperCase()}.:443`, local],
      ]) {
        const headers = { host, "x-forwarded-host": forwarded };
        expect(requestSurface(new Headers(headers), url)).toBe("launch-only");
        expect((await route("/sign-in", { headers }, url)).status).toBe(404);
        expect((await route("/today", { headers }, url)).status).toBe(404);
        expect((await route("/api/connect/callback", { headers }, url)).status).toBe(404);
      }
    });
  }

  for (const state of ["pending", "revoked", "approved", "missing gate", "signed-out"]) {
    test(`Today and sign-in use the existing account gate for ${state}`, async () => {
      expect(getSurface()).toBe("invite-beta");
      const gate = { user_id: user.id, approval_status: state, is_active: true, deleted_at: null };
      const read = spyOn(session, "readBetaIdentity").mockResolvedValue(
        state === "signed-out" ? null : { user, gate: state === "missing gate" ? null : gate }
      );
      try {
        const today = await route("/today");
        if (state === "approved") {
          expect(today.headers.get("x-middleware-next")).toBe("1");
        } else {
          expect(today.status).toBe(307);
          expect(today.headers.get("location")).toBe(`https://${local}/sign-in?next=%2Ftoday`);
        }
        const signIn = await route("/sign-in");
        expect(signIn.headers.get("x-middleware-request-x-tempo-beta-access")).toBe(
          state === "missing gate" ? "unavailable" : state
        );
        const signOut = await route("/api/auth/insforge/sign-out", {
          method: "POST",
          headers: { [SESSION_REQUEST_HEADER]: "1" },
        });
        expect(signOut.headers.get("x-middleware-next")).toBe("1");
      } finally {
        read.mockRestore();
      }
    });
  }

  test("sign-in actions and connectors still reach their existing handlers", async () => {
    expect(getSurface()).toBe("invite-beta");
    for (const path of ["/sign-in", "/sign-in/verify"]) {
      const action = await route(path, { method: "POST", headers: { "next-action": "otp" } });
      expect(action.headers.get("x-middleware-next")).toBe("1");
    }
    expect((await route("/api/connect/callback")).headers.get("x-middleware-next")).toBe("1");
  });
});
