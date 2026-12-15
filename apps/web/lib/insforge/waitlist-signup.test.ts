import { describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { missingWaitlistEnv, saveWaitlistSignup } from "./waitlist-signup";

const migration = new URL(
  "../../../../insforge/migrations/20261210214000_tempo-waitlist-signups.sql",
  import.meta.url
);
const tableGrant = new URL(
  "../../../../insforge/migrations/20261211100000_tempo-waitlist-anon-insert.sql",
  import.meta.url
);
const revoke = new URL(
  "../../../../insforge/migrations/20261215100000_tempo-waitlist-revoke-anon-insert.sql",
  import.meta.url
);

const env = { url: "https://example.insforge.app/" };
const address = "ada@example.com";
const receipt = (admission: string) => Response.json({ rowCount: 1, rows: [{ admission }] });

function mockServer(reply = () => receipt("accepted")) {
  const key = randomUUID();
  const store = new NextResponse().cookies;
  const requests: {
    url: string;
    method?: string;
    authenticated: boolean;
    protectedRequest: boolean;
    query: string;
    params: string[];
  }[] = [];
  const server = {
    readKey: () => key,
    cookies: async () => store,
    fetch: async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      // Keep the bearer out of the captured requests and failure diagnostics.
      const { query, params } = JSON.parse(String(init.body));
      requests.push({
        url,
        method: init.method,
        authenticated:
          headers.get("authorization") === `Bearer ${key}` && !headers.has("x-api-key"),
        protectedRequest:
          headers.get("content-type") === "application/json" &&
          init.redirect === "error" &&
          init.cache === "no-store" &&
          init.signal instanceof AbortSignal &&
          !`${url}${init.body}`.includes(key),
        query,
        params,
      });
      return reply();
    },
  };
  return { server, store, requests };
}

describe("waitlist signup save", () => {
  test("names only missing settings and never falls back to anonymous access", async () => {
    const { server, requests } = mockServer();
    const missing = { ...server, readKey: () => undefined };
    const blank = { ...server, readKey: () => "  " };
    const legacy = { ...env, anonKey: randomUUID() };
    expect(missingWaitlistEnv({}, missing)).toEqual([
      "NEXT_PUBLIC_INSFORGE_URL",
      "INSFORGE_WAITLIST_ADMISSION_KEY",
    ]);
    expect(missingWaitlistEnv(legacy, missing)).toEqual(["INSFORGE_WAITLIST_ADMISSION_KEY"]);
    expect(missingWaitlistEnv(env, server)).toEqual([]);
    expect(await saveWaitlistSignup(address, env, blank)).toEqual({ result: "not_configured" });
    expect(await saveWaitlistSignup(address, legacy, missing)).toEqual({
      result: "not_configured",
    });
    expect(await saveWaitlistSignup(address, {}, server)).toEqual({ result: "not_configured" });
    expect(requests).toHaveLength(0);
  });

  test("binds normalized email and one verified browser UUID, including on a repeat", async () => {
    const { server, requests, store } = mockServer();
    const email = "o'hara@example.com";
    for (const input of [" O'Hara@Example.com ", email]) {
      expect(await saveWaitlistSignup(input, env, server)).toEqual({ result: "saved" });
    }
    expect(requests).toHaveLength(2);
    const id = requests[0].params[1];
    expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    const expected = {
      url: "https://example.insforge.app/api/database/advance/rawsql",
      method: "POST",
      authenticated: true,
      protectedRequest: true,
      query: "SELECT tempo_waitlist_private.admit($1::text, $2::uuid) AS admission",
      params: [email, id],
    };
    expect(requests).toEqual([expected, expected]);
    const cookie = store.get("tempo_waitlist_admission");
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.secure).toBe(process.env.NODE_ENV === "production");
    expect(cookie?.path).toBe("/api/waitlist");
    expect(cookie?.sameSite).toBe("strict");
    expect(cookie?.domain).toBeUndefined();
    expect(cookie?.value.includes(server.readKey())).toBe(false);
  });

  test("never uses forged, malformed or expired browser IDs", async () => {
    const { server, requests, store } = mockServer();
    const name = "tempo_waitlist_admission";
    await saveWaitlistSignup(address, env, server);
    const [id, expiry, signature] = store.get(name)!.value.split(".");
    const forged = randomUUID();
    for (const value of [forged, `${forged}.${expiry}.${signature}`, `${id}.${expiry}.bad`]) {
      store.set(name, value);
      expect(await saveWaitlistSignup(address, env, server)).toEqual({ result: "saved" });
      expect(requests.at(-1)?.params[1]).not.toBe(forged);
      expect(requests.at(-1)?.params[1]).not.toBe(id);
    }
    store.set(name, `${id}.${expiry}.${signature}`);
    const clock = spyOn(Date, "now").mockReturnValue(Number(expiry) * 1000);
    try {
      expect(await saveWaitlistSignup(address, env, server)).toEqual({ result: "saved" });
      expect(requests.at(-1)?.params[1]).not.toBe(id);
    } finally {
      clock.mockRestore();
    }
  });

  test("refuses an invalid email or unsafe destination before sending anything", async () => {
    const { server, requests, store } = mockServer();
    expect(await saveWaitlistSignup("invalid", env, server)).toEqual({ result: "invalid" });
    for (const url of [
      "invalid",
      "http://example.insforge.app",
      "https://example.insforge.app.other.invalid",
      "https://user@example.insforge.app",
      "https://example.insforge.app:8443",
      "https://example.insforge.app/path",
    ]) {
      expect(await saveWaitlistSignup(address, { url }, server)).toEqual({ result: "unavailable" });
    }
    expect(requests).toHaveLength(0);
    expect(store.getAll()).toHaveLength(0);
  });

  test("preserves routine denials and never treats an HTTP conflict as admission", async () => {
    for (const result of ["limited", "invalid"] as const) {
      const { server } = mockServer(() => receipt(result));
      expect(await saveWaitlistSignup(address, env, server)).toEqual({ result });
    }
    for (const status of [401, 403, 409, 429, 500]) {
      const { server } = mockServer(() => new Response(address, { status }));
      expect(await saveWaitlistSignup(address, env, server)).toEqual({
        result: "unavailable",
        upstream: status,
      });
    }
  });

  test("fails closed on malformed receipts and transport failures without retrying", async () => {
    const row = { admission: "accepted" };
    for (const reply of [
      () => new Response("invalid JSON"),
      () => Response.json({ rowCount: 0, rows: [row] }),
      () => Response.json({ rowCount: 1, rows: [] }),
      () => Response.json({ rowCount: 1, rows: [row, row] }),
      () => receipt("unknown"),
      () => {
        throw new Error(address);
      },
    ]) {
      const { server, requests } = mockServer(reply);
      expect(await saveWaitlistSignup(address, env, server)).toEqual({ result: "unavailable" });
      expect(requests).toHaveLength(1);
    }
  });
});

describe("waitlist signup migration", () => {
  test("lets anon insert a pending join and keeps approval off that role", async () => {
    const sql = await readFile(migration, "utf8");
    expect(sql).toContain("create table if not exists public.waitlist_signups");
    expect(sql).toContain(
      "grant insert (email, source, approved) on table public.waitlist_signups to anon"
    );
    expect(sql).toContain("for insert to anon");
    expect(sql).toContain("approved = false");
    expect(sql).not.toMatch(/for\s+(select|update|delete)\s+to\s+anon/i);
    expect(sql).not.toMatch(/^\s*(begin|commit|rollback)\s*;/im);
  });

  test("grants table insert to anon and does not grant a read", async () => {
    const sql = await readFile(tableGrant, "utf8");
    expect(sql).toContain("grant insert on table public.waitlist_signups to anon");
    expect(sql).not.toMatch(/grant\s+select\b/i);
    expect(sql).not.toMatch(/^\s*(begin|commit|rollback)\s*;/im);
  });

  test("removes the earlier column and table grants and the join policy without exposing RPC", async () => {
    const sql = await readFile(revoke, "utf8");
    expect(sql.replace(/\s+/g, " ")).toContain(
      "revoke insert (email, source, approved) on table public.waitlist_signups from public, anon, authenticated;"
    );
    expect(sql).toContain(
      "revoke insert on table public.waitlist_signups from public, anon, authenticated;"
    );
    expect(sql).toContain(
      "drop policy if exists waitlist_signups_join on public.waitlist_signups;"
    );
    expect(sql).not.toMatch(/^\s*(grant|create|alter)\b/im);
    expect(sql).not.toMatch(/^\s*(begin|commit|rollback)\s*;/im);
  });
});
