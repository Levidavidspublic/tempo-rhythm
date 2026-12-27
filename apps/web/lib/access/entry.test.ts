import { expect, test } from "bun:test";
import { NextRequest, NextResponse } from "next/server";
import { betaProxy } from "../../proxy";
import { owner, connect } from "../server/ops/connect";
import { allowed, limits } from "./attempts";
import { startSession } from "./renew";

const origin = "https://local.example.invalid";
const user = { id: "local", email: "local@example.invalid", emailVerified: true };
const gate = { user_id: user.id, approval_status: "approved", is_active: true, deleted_at: null };
const headers = { "content-type": "application/json", "x-tempo-session": "1", origin };
const request = () => new NextRequest(origin + "/api/connect/agents", { method: "POST", headers });

test("connector checks the current approval", async () => {
  for (const identity of [null, { user, gate: { ...gate, approval_status: "revoked" } }]) {
    const response = await connect(request(), "agents", undefined, (r) =>
      owner(r, async () => identity)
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

test("return, save, sleep and retry share a fixed week", async () => {
  const names = ["NEXT_PUBLIC_INSFORGE_URL", "NEXT_PUBLIC_INSFORGE_ANON_KEY", "INSFORGE_API_KEY"];
  const prior = names.map((name) => [name, process.env[name]] as const);
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  const day = 86400000;
  let now = realNow();
  let refreshed = 0;
  let account: Record<string, unknown> | null = gate;
  try {
    process.env.NEXT_PUBLIC_INSFORGE_URL = origin;
    process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY = crypto.randomUUID();
    process.env.INSFORGE_API_KEY = crypto.randomUUID();
    Date.now = () => now;
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0]) => {
        const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
        if (path === "/api/auth/sessions/current")
          return account ? Response.json({ user }) : Response.json({}, { status: 401 });
        if (path.endsWith("/account_gate")) return Response.json(account);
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
      const r = new NextRequest(origin + path, { method, headers: { ...headers, ...extra } });
      for (const c of jar.getAll()) r.cookies.set(c.name, c.value);
      return betaProxy(r);
    };
    now += 16 * 60000;
    const save = () => visit("/api/flow/access", "POST");
    expect((await visit("/api/flow/access", "POST", { "x-tempo-session": "0" })).status).toBe(403);
    expect(
      (await visit("/api/flow/access", "POST", { "sec-fetch-site": "cross-site" })).status
    ).toBe(403);
    expect(refreshed).toBe(0);
    const tabs = await Promise.all([visit("/today"), save()]);
    expect(tabs[0].headers.get("x-middleware-next")).toBe("1");
    expect(tabs[1].headers.has("x-middleware-rewrite")).toBe(true);
    const retry = await visit("/api/auth/insforge/refresh", "POST");
    expect(retry.headers.get("x-middleware-next")).toBe("1");
    expect(retry.cookies.get("insforge_refresh_token")?.httpOnly).toBe(true);
    expect(retry.cookies.get("insforge_access_token")?.secure).toBe(true);
    expect(retry.headers.has("x-middleware-request-cookie")).toBe(true);
    expect(retry.headers.has("x-middleware-request-x-tempo-session")).toBe(true);
    expect(refreshed).toBe(1);
    for (const c of retry.cookies.getAll()) jar.set(c);
    expect((await visit("/api/flow/today", "POST")).headers.get("x-middleware-next")).toBe("1");
    jar.delete("insforge_access_token");
    now += 6 * day;
    for (const state of [
      null,
      { ...gate, approval_status: "revoked" },
      { ...gate, deleted_at: now },
    ]) {
      account = state;
      const response = await visit("/today");
      expect(response.headers.has("x-middleware-next")).toBe(false);
      expect(response.cookies.getAll().length).toBe(0);
    }
    account = gate;
    const resume = await visit("/today");
    expect(resume.headers.get("x-middleware-next")).toBe("1");
    expect(refreshed).toBe(2);
    for (const c of resume.cookies.getAll()) jar.set(c);
    now += 2 * day;
    expect((await visit("/today")).status).toBe(307);
    expect((await save()).status).toBe(403);
    expect(refreshed).toBe(2);
  } finally {
    Date.now = realNow;
    globalThis.fetch = realFetch;
    for (const [name, value] of prior) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
