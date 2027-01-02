import { describe, expect, mock, test } from "bun:test";
import { type NextFetchEvent, NextRequest } from "next/server";
import { GET as checkout } from "../../app/checkout/route";
import { inBeta } from "../beta-setting.fixture";
import { BETA_SITE_GET_PATHS, BETA_SWITCHED_PATHS } from "../rootEntry";
import proxy, { betaProxy } from "../../proxy";

const user = { id: "tester", email: "tester@example.com", emailVerified: true };
const gate = { user_id: user.id, approval_status: "approved", is_active: true, deleted_at: null };
const origin = "https://tempoflow.dev";

function request(path: string, method = "GET", headers?: Record<string, string>) {
  return new NextRequest(origin + path, { method, headers });
}

describe("invite-beta proxy", () => {
  test("only public reads, sign-in actions and waitlist POST pass without approval", async () => {
    const read = mock(async () => null);
    for (const path of [
      "/",
      "/terms",
      "/privacy",
      "/sign-in",
      "/sign-in/verify",
      "/api/health",
      "/favicon.ico",
      "/_next/static/chunks/0~app.js",
      "/_next/static/chunks/app/(tempo)/layout-abc.js",
      "/_next/static/chunks/app/%28tempo%29/today/page-abc.js",
      "/_next/static/media/hero.webp",
      "/_next/static/css/app.css",
      "/_next/static/media/font.woff2",
      "/api/waitlist",
    ]) {
      for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
        const response = await betaProxy(request(path, method), read);
        const allowed =
          path === "/api/waitlist" ? method === "POST" : ["GET", "HEAD"].includes(method);
        if (allowed && path === "/") {
          expect(response.headers.get("x-middleware-rewrite")).toBe(`${origin}/coming-soon`);
        } else if (allowed) {
          expect(response.headers.get("x-middleware-next")).toBe("1");
        } else {
          expect(response.ok).toBe(false);
        }
        const action = await betaProxy(request(path, method, { "next-action": "otp" }), read);
        expect(action.ok).toBe(method === "POST" && ["/sign-in", "/sign-in/verify"].includes(path));
        const data = await betaProxy(request(path, method, { "x-nextjs-data": "1" }), read);
        expect(data.ok).toBe(false);
      }
    }
  });

  test("signed-out app requests redirect, private APIs and writes return 403", () => inBeta("none", async () => {
    // A configured beta hands /api/mcp to its own handler, which checks the personal key.
    const read = async () => null;
    for (const path of ["/today", "/tasks?view=week", "/notes/file.css", "/admin/approvals"]) {
      const response = await betaProxy(request(path), read);
      expect(response.status).toBe(307);
      const redirect = new URL(response.headers.get("location")!);
      expect(redirect.pathname).toBe("/sign-in");
      expect(redirect.searchParams.get("next")).toBe(path);
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
    for (const path of [
      "/api/private",
      "/api/mcp",
      "/api/auth/insforge/refresh",
      "/trpc/x",
      "/today",
    ]) {
      expect((await betaProxy(request(path, "POST"), read)).status).toBe(403);
    }
  }));

  test("the files for speaking open for an approved person only, by exact name, and only with the part on", async () => {
    const before = process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION;
    const files = ["worker.js", "microphone.js", "tinyasr.wasm", "tinyasr-relaxed.wasm", "en.pack", "he.pack", "voice.pack"];
    const status = async (path: string, approval_status: string | null, method = "GET") => (await betaProxy(request(path, method),
      async () => (approval_status ? { user, gate: { ...gate, approval_status } } : null))).status;
    try {
      for (const value of [undefined, "0", "true", " 1"]) {
        if (value === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION;
        else process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION = value;
        for (const file of files) expect(await status("/ear/" + file, "approved"), file).toBe(404);
      }
      process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION = "1";
      for (const file of files) {
        expect(await status("/ear/" + file, "approved"), file).toBe(200);
        expect(await status("/ear/" + file, "approved", "POST"), file).toBe(404);
        expect(await status("/ear/" + file, "pending"), file).toBe(307);
        expect(await status("/ear/" + file, null), file).toBe(307);
      }
      for (const path of ["/ear", "/ear/", "/ear/LICENSE.txt", "/ear/fr.pack", "/ear/worker.js/x", "/ear/../worker.js", "/worker.js"])
        expect(await status(path, "approved"), path).toBe(404);
    } finally {
      if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION;
      else process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION = before;
    }
  });

  test("a verified, approved owner needs no legacy identity or allowlist match", async () => {
    for (const is_active of [true, null]) {
      const read = async () => ({ user, gate: { ...gate, is_active } });
      expect((await betaProxy(request("/today"), read)).headers.get("x-middleware-next")).toBe("1");
      const refresh = await betaProxy(request("/api/auth/insforge/refresh", "POST"), read);
      expect(refresh.headers.get("x-middleware-next")).toBe("1");
      expect((await betaProxy(request("/api/mcp"), read)).ok).toBe(false);
    }
  });

  test("pending, revoked, incomplete and mismatched identities never reach app data", async () => {
    for (const identity of [
      { user, gate: null },
      { user: { ...user, emailVerified: false }, gate },
      { user: { ...user, email: "" }, gate },
      ...[
        { approval_status: "pending" },
        { approval_status: "revoked" },
        { user_id: "another" },
        { is_active: false },
        { is_active: undefined },
        { deleted_at: 1 },
        { deleted_at: undefined },
      ].map((change) => ({ user, gate: { ...gate, ...change } })),
    ]) {
      const read = async () => identity;
      expect((await betaProxy(request("/today"), read)).status).toBe(307);
      expect((await betaProxy(request("/api/private"), read)).status).toBe(403);
    }
  });

  test("sign-in gets only the server's decision, including after a denied visit", async () => {
    for (const approval_status of ["pending", "revoked", "approved"]) {
      const response = await betaProxy(
        request("/sign-in", "GET", { "x-tempo-beta-access": "approved" }),
        async () => ({ user, gate: { ...gate, approval_status } })
      );
      expect(response.headers.get("x-middleware-request-x-tempo-beta-access")).toBe(
        approval_status
      );
      expect(JSON.stringify([...response.headers])).not.toContain(user.email);
    }
  });

  test("payment and framework escape paths are closed before reading any session", async () => {
    const signedIn = mock(async () => ({ user, gate }));
    const visitor = mock(async () => null);
    for (const read of [visitor, signedIn]) {
      for (const path of [
        "/checkout",
        "/checkout/",
        "/api/checkout",
        "/api/checkout/start",
        "/api/checkout-session",
        "/success",
        "/billing",
        "/billing/trial-end",
        "/pricing",
        "/premium",
        "/upgrade",
        "/settings/billing",
        "/_next/image",
        "/_next/data/build/today.json",
        "/_next/static/app.js.map",
      ]) {
        for (const method of ["GET", "HEAD", "POST"]) {
          const openPricing = path === "/pricing" && (method === "GET" || method === "HEAD");
          if (openPricing) {
            expect((await betaProxy(request(path, method), read)).headers.get("x-middleware-next")).toBe("1");
          } else {
            expect((await betaProxy(request(path, method), read)).status).toBe(404);
          }
        }
      }
      expect(read).not.toHaveBeenCalled();
    }
  });

  test("the real proxy and checkout handler fail closed on a production host", async () => {
    const settings = ["TEMPO_SURFACE", "BETA_ALLOWLIST_EMAILS", "NEXT_PUBLIC_DATA_BACKEND", "TEMPO_BETA_OPEN_PAGES"];
    const original = settings.map((key) => [key, process.env[key]] as const);
    const event = {} as NextFetchEvent;
    try {
      process.env.TEMPO_BETA_OPEN_PAGES = "1";
      delete process.env.TEMPO_SURFACE;
      expect((await proxy(request("/sign-in"), event)).status).toBe(404);
      expect((await checkout(request("/checkout"))).status).toBe(404);
      process.env.TEMPO_SURFACE = "invite-beta";
      process.env.BETA_ALLOWLIST_EMAILS = "tester@example.com";
      process.env.NEXT_PUBLIC_DATA_BACKEND = "convex";
      expect((await proxy(request("/sign-in"), event)).status).toBe(404);
      process.env.NEXT_PUBLIC_DATA_BACKEND = "insforge";
      // The live start page answers "/", and the live visitor pages also answer HEAD.
      const alsoHead = new Set<string>(["/", "/about", "/about/amit", "/contact"]);
      for (const path of BETA_SITE_GET_PATHS) {
        for (const method of alsoHead.has(path) ? ["GET", "HEAD"] : ["GET"]) {
          const response = await proxy(request(path, method), event);
          expect(response.status).toBe(200);
          expect(response.headers.get("x-middleware-next")).toBe(path === "/" ? null : "1");
          expect(response.headers.get("x-middleware-rewrite")).toBe(path === "/" ? `${origin}/coming-soon` : null);
        }
        const shut = ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", ...(alsoHead.has(path) ? [] : ["HEAD"])];
        for (const method of shut) {
          expect((await proxy(request(path, method), event)).ok).toBe(false);
        }
        for (const header of ["next-action", "x-nextjs-data"]) {
          expect((await proxy(request(path, "GET", { [header]: "1" }), event)).status).toBe(404);
        }
        expect((await proxy(request(path + "/private"), event)).ok).toBe(false);
      }
      expect((await proxy(request("/sign-in"), event)).status).toBe(200);
      expect((await proxy(request("/today"), event)).status).toBe(307);
      expect((await checkout(request("/checkout"))).status).toBe(404);
      process.env.BETA_ALLOWLIST_EMAILS = ", ,";
      expect((await proxy(request("/sign-in"), event)).status).toBe(404);
    } finally {
      for (const [key, value] of original) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  test("without the exact setting the beta opens no address that is closed on the live site", async () => {
    const names = ["TEMPO_SURFACE", "BETA_ALLOWLIST_EMAILS", "NEXT_PUBLIC_DATA_BACKEND", "TEMPO_BETA_OPEN_PAGES"];
    const original = names.map((key) => [key, process.env[key]] as const);
    const event = {} as NextFetchEvent;
    try {
      process.env.TEMPO_SURFACE = "invite-beta";
      process.env.BETA_ALLOWLIST_EMAILS = "tester@example.com";
      process.env.NEXT_PUBLIC_DATA_BACKEND = "insforge";
      expect([...BETA_SWITCHED_PATHS].sort()).toEqual(
        ["/changelog", "/coming-soon", "/download", "/features", "/helpers", "/sitemap.xml"]
      );
      for (const value of [undefined, "", "0", "true", "yes", " 1", "1 ", "01"]) {
        if (value === undefined) delete process.env.TEMPO_BETA_OPEN_PAGES;
        else process.env.TEMPO_BETA_OPEN_PAGES = value;
        for (const path of [...BETA_SWITCHED_PATHS, "/sign-up"]) {
          for (const method of ["GET", "HEAD"]) {
            const response = await proxy(request(path, method), event);
            expect(response.status, `${method} ${path}`).toBe(307);
            expect(response.headers.get("location")).toBe(`${origin}/sign-in?next=${encodeURIComponent(path)}`);
          }
          expect((await proxy(request(path, "POST"), event)).status, path).toBe(403);
          expect((await proxy(request(path, "POST", { "next-action": "x" }), event)).status, path).toBe(404);
        }
        // The app and link previews need these. Sign-in and its actions stay.
        for (const path of ["/robots.txt", "/sw.js", "/share-picture.png", "/tempo-share.png", "/tempo-today.webp", "/tempo-tasks.webp", "/sign-in", "/about", "/about/amit", "/contact", "/pricing"])
          expect((await proxy(request(path), event)).status, path).toBe(200);
        expect((await proxy(request("/"), event)).headers.get("x-middleware-rewrite")).toBe(`${origin}/coming-soon`);
        expect((await proxy(request("/sign-in", "POST", { "next-action": "x" }), event)).status).toBe(200);
      }
      process.env.TEMPO_BETA_OPEN_PAGES = "1";
      expect((await proxy(request("/sign-up"), event)).headers.get("x-middleware-next")).toBe("1");
      expect((await proxy(request("/sign-up", "POST", { "next-action": "x" }), event)).status).toBe(200);
    } finally {
      for (const [key, value] of original) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  test("a person who waits or is approved finds sign-up closed as well, and other surfaces keep it", async () => {
    const names = ["TEMPO_SURFACE", "TEMPO_BETA_OPEN_PAGES"];
    const original = names.map((key) => [key, process.env[key]] as const);
    try {
      delete process.env.TEMPO_BETA_OPEN_PAGES;
      process.env.TEMPO_SURFACE = "invite-beta";
      const waiting = { user, gate: { ...gate, approval_status: "pending" } };
      expect((await betaProxy(request("/sign-up"), async () => waiting)).headers.get("location")).toContain("/sign-in");
      expect((await betaProxy(request("/sign-up"), async () => ({ user, gate }))).status).toBe(404);
      process.env.TEMPO_SURFACE = "self-host";
      expect((await betaProxy(request("/sign-up"), async () => null)).headers.get("x-middleware-next")).toBe("1");
    } finally {
      for (const [key, value] of original) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
