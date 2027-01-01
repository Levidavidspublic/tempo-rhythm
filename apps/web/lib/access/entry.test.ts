import { expect, test } from "bun:test";
import { NextRequest, NextResponse } from "next/server";
import { betaProxy } from "../../proxy";
import { owner, connect } from "../server/ops/connect";
import { GONE_HEADER } from "./client";
import { allowed, limits } from "./attempts";
import { startSession } from "./renew";
import { handoff } from "./handoff";
import { AGENT_COOKIE, readBetaIdentity } from "./session";

const origin = "https://local.example.invalid";
const user = { id: "local", email: "local@example.invalid", emailVerified: true };
const gate = { user_id: user.id, approval_status: "approved", is_active: true, deleted_at: null };
const headers = { "content-type": "application/json", "x-tempo-session": "1", origin };
const request = () => new NextRequest(origin + "/api/connect/agents", { method: "POST", headers });

test("connector checks the current approval", async () => {
  for (const identity of [null, { user, gate: { ...gate, approval_status: "revoked" } }]) {
    const response = await connect(request(), "agents", undefined, (r) =>
      owner(r, false, async () => identity)
    );
    expect(response.status).toBe(403);
  }
});

test("pair, address and hourly email counters have independent limits", async () => {
  for (const kind of ["code", "check", "password"] as const) {
    const counters = new Map<string, number>();
    const count = (address: string, email = user.email) =>
      allowed(
        kind,
        email,
        address,
        async (_, { a }) => {
          const { keys } = a as { keys: { key: string; limit: number; windowMs?: number }[] };
          expect(keys[0]).toMatchObject({ limit: 60, windowMs: 3600000 });
          expect(keys[1].limit).toBe(limits[kind].address);
          expect(keys[2].limit).toBe({ code: 6, check: 12, password: 10 }[kind]);
          return {
            ok: keys
              .map(({ key, limit }) => {
                const n = (counters.get(key) ?? 0) + 1;
                counters.set(key, n);
                return n <= limit;
              })
              .every(Boolean),
          };
        },
        (purpose, value) => purpose + value
      );
    for (let i = 0; i < limits[kind].email; i++) expect(await count("one")).toBe(true);
    expect(await count("one", " LOCAL@example.invalid ")).toBe(false);
    expect(await count("two")).toBe(true);
    counters.clear();
    for (let i = 0; i < 60; i++) expect(await count(String(i))).toBe(true);
    expect(await count("another")).toBe(false);
  }
});

const day = 86400000;
type Visit = (
  path: string,
  method?: string,
  extra?: Record<string, string>
) => Promise<NextResponse>;
async function afterAccessExpires(
  check: (browser: {
    visit: Visit;
    jar: NextResponse["cookies"];
    advance: (ms: number) => void;
    rotations: () => number;
    setStatus: (status: number) => void;
    setAccount: (state: Record<string, unknown> | null) => void;
  }) => Promise<void>
) {
  const names = [
    "TEMPO_SURFACE",
    "NEXT_PUBLIC_DATA_BACKEND",
    "BETA_ALLOWLIST_EMAILS",
    "NEXT_PUBLIC_INSFORGE_URL",
    "NEXT_PUBLIC_INSFORGE_ANON_KEY",
    "INSFORGE_API_KEY",
  ];
  const prior = names.map((name) => [name, process.env[name]] as const);
  const realFetch = globalThis.fetch;
  const realNow = Date.now;

  let now = realNow();
  let refreshed = 0;
  let status = 200;
  let account: Record<string, unknown> | null = gate;
  try {
    process.env.TEMPO_SURFACE = "invite-beta";
    process.env.NEXT_PUBLIC_DATA_BACKEND = "insforge";
    process.env.BETA_ALLOWLIST_EMAILS = user.email;
    process.env.NEXT_PUBLIC_INSFORGE_URL = origin;
    process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY = crypto.randomUUID();
    process.env.INSFORGE_API_KEY = crypto.randomUUID();
    Date.now = () => now;
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
        if (path === "/api/auth/sessions/current" && status !== 200)
          return Response.json({ statusCode: status }, { status });
        if (path === "/api/auth/sessions/current")
          return account ? Response.json({ user }) : Response.json({}, { status: 401 });
        if (path.endsWith("/account_gate")) return Response.json(account);
        // Empty handoff on read. Failed persistence exercises the in-process retry.
        if (path.endsWith("/session_retry") && JSON.parse(String(init?.body)).u === null)
          return Response.json({});
        if (path !== "/api/auth/refresh") return new Response(null, { status: 404 });
        refreshed++;
        return Response.json({
          user,
          accessToken: crypto.randomUUID(),
          refreshToken: crypto.randomUUID(),
        });
      },
      { preconnect: realFetch.preconnect }
    );
    const jar = new NextResponse().cookies;
    jar.set("insforge_refresh_token", crypto.randomUUID());
    startSession(jar);
    const visit = (path: string, method = "GET", extra = {}) => {
      const r = new NextRequest(origin + path, {
        method,
        headers: { ...(method === "POST" ? headers : {}), ...extra },
      });
      for (const c of jar.getAll()) r.cookies.set(c.name, c.value);
      return betaProxy(r);
    };
    now += 16 * 60000;
    await check({
      visit,
      jar,
      advance: (ms) => {
        now += ms;
      },
      rotations: () => refreshed,
      setStatus: (next) => {
        status = next;
      },
      setAccount: (state) => {
        account = state;
      },
    });
  } finally {
    Date.now = realNow;
    globalThis.fetch = realFetch;
    for (const [name, value] of prior) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

test("return, save, sleep and retry share a rolling 30-day deadline", () =>
  afterAccessExpires(async ({ visit, jar, advance, rotations, setAccount }) => {
    const save = () => visit("/api/flow/access", "POST");
    expect((await visit("/api/flow/access", "POST", { "x-tempo-session": "0" })).status).toBe(403);
    expect(
      (await visit("/api/flow/access", "POST", { "sec-fetch-site": "cross-site" })).status
    ).toBe(403);
    expect(rotations()).toBe(0);
    const tabs = await Promise.all([visit("/today"), save()]);
    expect(tabs[0].headers.get("x-middleware-next")).toBe("1");
    expect(tabs[1].headers.has("x-middleware-rewrite")).toBe(true);
    const retry = await visit("/api/auth/insforge/refresh", "POST");
    expect(retry.headers.get("x-middleware-next")).toBe("1");
    expect(retry.cookies.get("insforge_refresh_token")?.httpOnly).toBe(true);
    expect(retry.cookies.get("insforge_access_token")?.secure).toBe(true);
    expect(retry.headers.has("x-middleware-request-cookie")).toBe(true);
    expect(retry.headers.has("x-middleware-request-x-tempo-session")).toBe(true);
    expect(rotations()).toBe(1);
    for (const c of retry.cookies.getAll()) jar.set(c);
    expect((await visit("/api/flow/today", "POST")).headers.get("x-middleware-next")).toBe("1");
    jar.delete("insforge_access_token");
    advance(6 * day);
    for (const state of [
      null,
      { ...gate, approval_status: "revoked" },
      { ...gate, deleted_at: Date.now() },
    ]) {
      setAccount(state);
      const response = await visit("/today");
      expect(response.headers.has("x-middleware-next")).toBe(false);
      expect(response.cookies.getAll().length).toBe(0);
    }
    setAccount(gate);
    const resume = await visit("/today");
    expect(resume.headers.get("x-middleware-next")).toBe("1");
    expect(rotations()).toBe(2);
    for (const c of resume.cookies.getAll()) jar.set(c);
    advance(25 * day);
    const active = await visit("/today");
    expect(active.headers.get("x-middleware-next")).toBe("1");
    for (const c of active.cookies.getAll()) jar.set(c);
    advance(30 * day);
    expect((await visit("/today")).status).toBe(307);
    expect((await save()).status).toBe(403);
    expect(rotations()).toBe(2);
  }));

const navigation = {
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "sec-fetch-site": "cross-site",
};

test("an open tab can still use integrations and return from a provider", () =>
  afterAccessExpires(async ({ visit, rotations }) => {
    const path = "/api/connect/tokens";
    const gone = await visit(path, "POST", { [GONE_HEADER]: "1" });
    expect(gone.headers.get("x-middleware-next")).toBe("1");
    expect(gone.cookies.getAll().length).toBe(0);
    const invalid: Record<string, string>[] = [
      { "x-tempo-session": "0" },
      { "sec-fetch-site": "cross-site" },
    ];
    for (const extra of invalid) {
      const denied = await visit(path, "POST", extra);
      expect(denied.cookies.getAll().length).toBe(0);
    }
    expect(rotations()).toBe(0);
    for (const action of ["tokens", "executor", "memory", "skills", "agents", "callback"]) {
      const endpoint = "/api/connect/" + action;
      const response =
        action === "callback"
          ? await visit(endpoint, "GET", navigation)
          : await visit(endpoint, "POST");
      expect(response.headers.get("x-middleware-next")).toBe("1");
      const cookie = response.headers.get("x-middleware-request-cookie");
      expect(Boolean(cookie)).toBe(true);
      const forwarded = new NextRequest(origin + endpoint, {
        method: action === "callback" ? "GET" : "POST",
        headers: { ...headers, cookie: cookie ?? "" },
        body: action === "callback" ? undefined : JSON.stringify({ op: "list" }),
      });
      expect(await owner(forwarded)).toBe(user.id);
      if (action === "tokens") {
        expect((await connect(forwarded, action, async () => ({}))).status).toBe(200);
      }
    }
    expect(rotations()).toBe(1);
  }));

test.each(["same-site", "cross-site"])("a %s link opens Today after sleep", (site) =>
  afterAccessExpires(async ({ visit, rotations }) => {
    const link = { ...navigation, "sec-fetch-site": site };
    expect((await visit("/today", "GET", { ...link, "sec-fetch-dest": "iframe" })).status).toBe(
      307
    );
    expect((await visit("/today", "GET", { ...link, "sec-fetch-mode": "cors" })).status).toBe(307);
    expect((await visit("/today", "HEAD", link)).status).toBe(307);
    expect(rotations()).toBe(0);
    const open = await visit("/today", "GET", link);
    expect(open.headers.get("x-middleware-next")).toBe("1");
    expect(open.cookies.has("insforge_access_token")).toBe(true);
  }));

test("a missing page keeps the renewed session for the next visit", () =>
  afterAccessExpires(async ({ visit, jar, advance, rotations }) => {
    const missing = await visit("/missing");
    expect(missing.status).toBe(404);
    expect(missing.cookies.has("insforge_access_token")).toBe(true);
    expect(missing.cookies.has("insforge_refresh_token")).toBe(true);
    for (const c of missing.cookies.getAll()) jar.set(c);
    advance(31000);
    expect((await visit("/today")).headers.get("x-middleware-next")).toBe("1");
    expect(rotations()).toBe(1);
  }));

test("an outage denies access without rotating, while revocation ends the session", () =>
  afterAccessExpires(async ({ visit, jar, rotations, setAccount, setStatus }) => {
    const probe = () => visit("/api/auth/insforge/refresh", "POST");
    jar.set("insforge_access_token", crypto.randomUUID());
    for (const status of [500, 502, 503]) {
      setStatus(status);
      const response = await probe();
      expect(response.status).toBe(403);
      expect(response.headers.has("x-tempo-session-ended")).toBe(false);
      expect(rotations()).toBe(0);
    }
    setStatus(200);
    setAccount({ ...gate, approval_status: "revoked" });
    const denied = await probe();
    expect(denied.status).toBe(403);
    expect(denied.headers.get("x-tempo-session-ended")).toBe("1");
    expect(denied.cookies.getAll()).toHaveLength(0);
  }));

test("a waiting account in this browser ends the session of the person before", () =>
  afterAccessExpires(async ({ visit, jar, setAccount, rotations }) => {
    setAccount({ ...gate, approval_status: "pending" });
    // Also when this very request renews the waiting account's own cookies.
    const renewed = await visit("/api/auth/insforge/refresh", "POST");
    expect(rotations()).toBe(1);
    expect(renewed.cookies.has("insforge_refresh_token")).toBe(true);
    for (const c of renewed.cookies.getAll()) jar.set(c);
    const next = await visit("/api/auth/insforge/refresh", "POST");
    expect(rotations()).toBe(1);
    for (const reply of [renewed, next]) {
      expect(reply.status).toBe(403);
      expect(reply.headers.get("x-tempo-session-ended")).toBe("1");
    }
    expect((await visit("/today")).headers.has("x-tempo-session-ended")).toBe(false);
  }));

test("a replacement process can deliver a lost rotation only for the original session", () =>
  afterAccessExpires(async () => {
    const rows = new Map<string, string>();
    const db = async (_name: string, a: Record<string, unknown>) => {
      if (typeof a.v === "string") rows.set(String(a.k), a.v);
      return { sealed: rows.get(String(a.k)) };
    };
    const previous = crypto.randomUUID();
    const reply = { accessToken: crypto.randomUUID(), refreshToken: crypto.randomUUID() };
    await handoff(previous, db).save(user.id, reply);
    const stored = JSON.stringify([...rows]);
    for (const value of [previous, reply.accessToken, reply.refreshToken])
      expect(stored.includes(value)).toBe(false);
    const restarted = handoff(previous, db);
    expect(await restarted.read()).toEqual(reply);
    expect(await handoff(crypto.randomUUID(), db).read()).toBeNull();
  }));

test("an owner-closed visit and an unavailable visit check both deny access, but only one ends it", async () => {
  for (const closed of [false, true]) {
    const req = new NextRequest(origin + "/api/auth/insforge/refresh", { method: "POST", headers });
    req.cookies.set("insforge_access_token", crypto.randomUUID());
    req.cookies.set(AGENT_COOKIE, crypto.randomUUID());
    const response = await betaProxy(req, (r) => readBetaIdentity(r,
      async () => ({ user, gate: { ...gate, legacy_convex_id: "agent:reader" } }),
      async () => {
        if (!closed) throw new Error("Offline");
        return { ok: false };
      }
    ));
    expect(response.status).toBe(403);
    expect(response.headers.has("x-tempo-session-ended")).toBe(closed);
  }
});

for (const path of ["/today", "/coach"]) {
  test(`a cold visit retries at the same address during a service outage on ${path}`, () =>
    afterAccessExpires(async ({ visit, jar, setStatus }) => {
      jar.set("insforge_access_token", crypto.randomUUID());
      setStatus(503);
      const cold = await visit(path, "GET", navigation);
      expect(cold.status).toBe(503);
      expect(cold.headers.get("refresh")).toBe("5");
      expect(cold.headers.get("cache-control")).toContain("no-store");
      expect(cold.cookies.getAll()).toHaveLength(0);
      expect(cold.headers.has("location")).toBe(false);
      expect(await cold.text()).toContain("Connecting again...");
      setStatus(200);
      expect((await visit(path, "GET", navigation)).status).toBe(200);
    }));
}

test("a verified response delivered after rotation cannot restore either old cookie", () =>
  afterAccessExpires(async ({ visit, jar, rotations }) => {
    jar.set("insforge_access_token", crypto.randomUUID());
    const late = await visit("/today");
    expect(late.status).toBe(200);
    jar.delete("insforge_access_token");
    const rotate = () => visit("/api/auth/insforge/refresh", "POST");
    for (const c of (await rotate()).cookies.getAll()) jar.set(c);
    const fresh = jar.get("insforge_refresh_token")?.value;
    for (const c of late.cookies.getAll()) jar.set(c);
    expect(jar.get("insforge_refresh_token")?.value).toBe(fresh);
    expect(late.cookies.getAll()).toHaveLength(0);
    jar.delete("insforge_access_token");
    expect((await rotate()).status).toBe(200);
    expect(rotations()).toBe(2);
  }));

for (const lookup of [404, 503, 200]) {
  test(`only a completed handoff lookup allows refresh after refusal (RPC ${lookup})`, () =>
    afterAccessExpires(async ({ visit, jar }) => {
      jar.set("insforge_access_token", crypto.randomUUID());
      let attempts = 0;
      globalThis.fetch = Object.assign(async (input: Parameters<typeof fetch>[0]) => {
        const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
        if (path.endsWith("session_retry")) return Response.json({}, { status: lookup });
        if (path.endsWith("refresh")) attempts++;
        return Response.json(path.endsWith("refresh") ? { message: "signed out" } : {}, { status: 401 });
      }, { preconnect: fetch.preconnect });
      const reply = await visit("/api/auth/insforge/refresh", "POST");
      expect(reply.status).toBe(403);
      expect(reply.cookies.getAll()).toHaveLength(0);
      expect(attempts).toBe(lookup === 200 ? 1 : 0);
      expect(reply.headers.get("x-tempo-session-ended")).toBe(lookup === 200 ? "1" : null);
      if (lookup !== 200) {
        const page = await visit("/today", "GET", navigation);
        expect(page.status).toBe(503);
        expect(page.headers.get("retry-after")).toBe("5");
        expect(attempts).toBe(0);
      }
    }));
}

for (const page of [false, true]) {
  test(`a rotated session survives an identity outage on ${page ? "navigation" : "refresh"}`, () =>
    afterAccessExpires(async ({ visit, jar, advance, rotations, setStatus }) => {
      const probe = () => visit("/api/auth/insforge/refresh", "POST");
      setStatus(503);
      const response = await (page ? visit("/today", "GET", navigation) : probe());
      expect(response.status).toBe(page ? 503 : 403);
      expect(response.headers.has("x-tempo-session-ended")).toBe(false);
      expect(response.cookies.has("insforge_refresh_token")).toBe(true);
      expect(response.cookies.get("insforge_refresh_token")?.value).not.toBe(jar.get("insforge_refresh_token")?.value);
      for (const c of response.cookies.getAll()) jar.set(c);
      advance(31000);
      setStatus(200);
      expect((await probe()).status).toBe(200);
      expect(rotations()).toBe(1);
    }));
}
