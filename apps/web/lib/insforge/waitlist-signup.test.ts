import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { missingWaitlistEnv, saveWaitlistSignup } from "./waitlist-signup";

const migration = new URL(
  "../../../../insforge/migrations/20261210214000_tempo-waitlist-signups.sql",
  import.meta.url
);
const tableGrant = new URL(
  "../../../../insforge/migrations/20261211100000_tempo-waitlist-anon-insert.sql",
  import.meta.url
);

describe("waitlist signup save", () => {
  test("names only the missing public settings", () => {
    expect(missingWaitlistEnv({})).toEqual([
      "NEXT_PUBLIC_INSFORGE_URL",
      "NEXT_PUBLIC_INSFORGE_ANON_KEY",
    ]);
    expect(missingWaitlistEnv({ url: "https://example.insforge.app", anonKey: "fixture" })).toEqual(
      []
    );
  });

  test("posts a pending row and treats a duplicate as saved", async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetchImpl = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("[]", { status: calls.length === 1 ? 201 : 409 });
    };
    const env = { url: "https://example.insforge.app/", anonKey: "fixture-anon" };

    expect(await saveWaitlistSignup("ada@example.com", env, fetchImpl)).toEqual({
      result: "saved",
    });
    expect(await saveWaitlistSignup("ada@example.com", env, fetchImpl)).toEqual({
      result: "saved",
    });

    expect(calls[0]?.url).toBe(
      "https://example.insforge.app/api/database/records/waitlist_signups"
    );
    expect(calls[0]?.init?.method).toBe("POST");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer fixture-anon");
    expect(headers.get("x-api-key")).toBe("fixture-anon");
    expect(headers.get("prefer")).toBe("return=minimal");
    expect(calls[0]?.init?.body).toBe(
      JSON.stringify([{ email: "ada@example.com", source: "coming-soon", approved: false }])
    );
  });

  test("keeps the upstream status and drops the response body", async () => {
    const fetchImpl = async () => new Response('{"message":"secret-body"}', { status: 403 });
    expect(
      await saveWaitlistSignup(
        "ada@example.com",
        { url: "https://example.insforge.app", anonKey: "fixture" },
        fetchImpl
      )
    ).toEqual({ result: "unavailable", upstream: 403 });
  });

  test("refuses a non-https origin and a missing setting", async () => {
    const fetchImpl = async (_url: string, _init: RequestInit) => {
      throw new Error("should not send");
    };
    expect(
      await saveWaitlistSignup(
        "ada@example.com",
        { url: "http://example.insforge.app", anonKey: "fixture" },
        fetchImpl
      )
    ).toEqual({ result: "unavailable" });
    expect(
      await saveWaitlistSignup(
        "ada@example.com",
        { url: "https://example.insforge.app" },
        fetchImpl
      )
    ).toEqual({ result: "not_configured" });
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
});
