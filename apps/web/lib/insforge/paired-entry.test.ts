import { describe, expect, test } from "bun:test";
import { getAccessTokenCookieName } from "@insforge/sdk/ssr";
import { NextRequest } from "next/server";
import { CALENDAR_E2E_BYPASS_OPTION, hasAuthenticatedEntrySession } from "../rootEntry";
import { decidePairedEntry, hasPairedEntryIdentity, PAIRING_RECOVERY_QUERY } from "./paired-entry";
import { readInsforgeEntryIdentity } from "./server-session";

const convex = {
  _id: "legacy-subject",
  email: " tester@example.test ",
  emailVerified: true,
};
const user = { id: "insforge-subject", email: "Tester@example.test", emailVerified: true };
const gate = {
  user_id: user.id,
  email: "tester@example.test",
  legacy_convex_id: convex._id,
  approval_status: "approved",
  is_active: true,
  deleted_at: null,
};

describe("paired app entry", () => {
  test("accepts two verified sessions with an active, approved mapping and canonical email", async () => {
    expect(
      await hasPairedEntryIdentity(
        async () => convex,
        async () => ({ user, gate })
      )
    ).toBe(true);
  });

  test("keeps the existing Convex auth verification as a separate prerequisite", async () => {
    let readPair = false;
    const result = await hasAuthenticatedEntrySession(
      async () => false,
      async () => {
        readPair = true;
        return true;
      }
    );
    expect(result).toBe(false);
    expect(readPair).toBe(false);
  });

  test.each([
    ["unverified email", { emailVerified: false }],
    ["different email", { email: "other@example.test" }],
    ["invalid email", { email: "tester" }],
    ["different account", { _id: "other-convex-subject" }],
    ["inactive account", { isActive: false }],
    ["revoked approval", { approvalStatus: "revoked" }],
    ["deleted account", { deletedAt: 1 }],
  ])("rejects Convex %s", async (_name, change) => {
    expect(
      await hasPairedEntryIdentity(
        async () => ({ ...convex, ...change }),
        async () => ({
          user,
          gate,
        })
      )
    ).toBe(false);
  });

  test.each([
    ["unverified email", { emailVerified: false }],
    ["different email", { email: "other@example.test" }],
    ["different user", { id: "other-insforge-subject" }],
  ])("rejects InsForge %s", async (_name, change) => {
    expect(
      await hasPairedEntryIdentity(
        async () => convex,
        async () => ({
          user: { ...user, ...change },
          gate,
        })
      )
    ).toBe(false);
  });

  test.each([
    ["revoked approval", { approval_status: "revoked" }],
    ["pending approval", { approval_status: "pending" }],
    ["missing legacy link", { legacy_convex_id: null }],
    ["changed canonical email", { email: "other@example.test" }],
    ["inactive account", { is_active: false }],
    ["deleted account", { deleted_at: 1 }],
    ["incomplete gate response", { deleted_at: undefined }],
  ])("rejects the account gate with %s", async (_name, change) => {
    expect(
      await hasPairedEntryIdentity(
        async () => convex,
        async () => ({
          user,
          gate: { ...gate, ...change },
        })
      )
    ).toBe(false);
  });

  test("rejects missing identities and failed verification", async () => {
    expect(
      await hasPairedEntryIdentity(
        async () => convex,
        async () => null
      )
    ).toBe(false);
    expect(
      await hasPairedEntryIdentity(
        async () => null,
        async () => ({ user, gate })
      )
    ).toBe(false);
    const unavailable = async () => {
      throw new Error("Unavailable");
    };
    expect(await hasPairedEntryIdentity(unavailable, async () => ({ user, gate }))).toBe(false);
    expect(await hasPairedEntryIdentity(async () => convex, unavailable)).toBe(false);
  });

  test("denies protected entry while leaving public sign-in and the Convex callback reachable", async () => {
    const isAuthenticated = await hasPairedEntryIdentity(
      async () => convex,
      async () => null
    );
    const options = { isAuthenticated, [CALENDAR_E2E_BYPASS_OPTION]: false };

    const protectedPage = { ...options, pathname: "/today", search: "", isPublicRoute: false };
    expect(decidePairedEntry(protectedPage, false)).toEqual({
      redirect: "/sign-in?next=%2Ftoday",
      denied: false,
    });
    const denied = decidePairedEntry({ ...protectedPage, search: "?view=week" }, true);
    expect(denied.denied).toBe(true);
    const recovery = new URL(denied.redirect ?? "/", "https://tempo.example.test");
    expect(recovery.origin).toBe("https://tempo.example.test");
    expect(recovery.pathname).toBe("/sign-in");
    expect(recovery.searchParams.get("next")).toBe("/today?view=week");
    expect(recovery.searchParams.get(PAIRING_RECOVERY_QUERY)).toBe("1");
    for (const [pathname, search] of [
      ["/sign-in", "?next=%2Ftoday"],
      ["/sign-in/verify", "?next=%2Ftoday"],
      ["/", "?code=sample"],
    ]) {
      expect(
        decidePairedEntry({ ...options, pathname, search, isPublicRoute: true }, true)
      ).toEqual({ redirect: null, denied: false });
    }
  });

  test("uses the same access cookie for provider verification and a scoped gate lookup", async () => {
    const request = new NextRequest("https://tempo.example.test/today");
    request.cookies.set(getAccessTokenCookieName(), "test-session");
    const provider = { url: "https://insforge.example.test", anonKey: "synthetic-fixture" };
    const requests: URL[] = [];
    const fetchUpstream = Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const url = new URL(String(input));
        requests.push(url);
        expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-session");
        expect(init?.cache).toBe("no-store");
        expect(init?.redirect).toBe("error");
        return url.pathname === "/api/auth/sessions/current"
          ? Response.json({ user })
          : Response.json(gate);
      },
      { preconnect: fetch.preconnect }
    );

    expect(
      await hasPairedEntryIdentity(
        async () => convex,
        () => readInsforgeEntryIdentity(request, provider, fetchUpstream)
      )
    ).toBe(true);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.pathname).toEndWith("/account_gate");
    expect(requests[1]?.searchParams.get("user_id")).toBe(`eq.${user.id}`);
  });
});
