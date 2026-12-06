import { describe, expect, mock, spyOn, test } from "bun:test";
import { getAccessTokenCookieName, getRefreshTokenCookieName } from "@insforge/sdk/ssr";
import { NextRequest } from "next/server";
import { POST } from "../../app/api/auth/insforge/refresh/route";
import { parseDataBackend } from "../backend-flag";
import {
  CALENDAR_E2E_BYPASS_OPTION,
  decideEntryRedirect,
  hasAuthenticatedEntrySession,
  isInsforgeRefreshRequest,
  PUBLIC_ROUTE_PATTERNS,
} from "../rootEntry";
import { SESSION_REQUEST_HEADER } from "./client";
import { hasVerifiedInsforgeSession } from "./server-session";

const origin = "https://tempo.example.test";
const provider = { url: "https://insforge.example.test", anonKey: "non-secret-fixture" };
const refreshPath = "/api/auth/insforge/refresh";
const accessCookie = "synthetic-session";

function request(withAccessCookie = false) {
  const req = new NextRequest(`${origin}/today`);
  if (withAccessCookie) req.cookies.set(getAccessTokenCookieName(), accessCookie);
  return req;
}

function upstream(respond: () => Response) {
  const fetcher = mock<(...args: Parameters<typeof fetch>) => Promise<Response>>(async () =>
    respond()
  );
  return Object.assign(fetcher, { preconnect: fetch.preconnect });
}

describe("server-verified InsForge session", () => {
  test("denies a missing access cookie without an upstream call, even with a refresh cookie", async () => {
    const req = request();
    req.cookies.set(getRefreshTokenCookieName(), "synthetic-refresh-session");
    const fetcher = upstream(() => Response.json({}));
    expect(await hasVerifiedInsforgeSession(req, provider, fetcher)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  test("denies incomplete or insecure configuration without an upstream call", async () => {
    const fetcher = upstream(() => Response.json({}));
    for (const env of [
      {},
      { url: provider.url },
      { anonKey: provider.anonKey },
      { ...provider, url: "http://insforge.example.test" },
    ]) {
      expect(await hasVerifiedInsforgeSession(request(true), env, fetcher)).toBe(false);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  test("accepts only a request whose access cookie the SDK verifies upstream", async () => {
    const fetcher = upstream(() => Response.json({ user: { id: "fixture-user" } }));
    expect(await hasVerifiedInsforgeSession(request(true), provider, fetcher)).toBe(true);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toBe(`${provider.url}/api/auth/sessions/current`);
    expect(new Headers(init?.headers).get("Authorization") === `Bearer ${accessCookie}`).toBe(true);
    expect(init?.redirect).toBe("error");
    expect(init?.cache).toBe("no-store");

    expect(await hasVerifiedInsforgeSession(request(), provider, fetcher)).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test.each(["INVALID_TOKEN", "TOKEN_EXPIRED"])("denies provider rejection %s", async (error) => {
    const fetcher = upstream(() => Response.json({ error }, { status: 401 }));
    expect(await hasVerifiedInsforgeSession(request(true), provider, fetcher)).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test("denies lookup errors and responses without a verified user ID", async () => {
    const req = request(true);
    const failedFetch = upstream(() => {
      throw new Error("Upstream unavailable");
    });
    const missingUser = upstream(() => Response.json({ user: { id: " " } }));
    expect(await hasVerifiedInsforgeSession(req, provider, failedFetch)).toBe(false);
    expect(await hasVerifiedInsforgeSession(req, provider, missingUser)).toBe(false);
  });

  test("denies a lookup when the response body stalls after headers arrive", async () => {
    const timer = new AbortController();
    const deadline = spyOn(AbortSignal, "timeout").mockReturnValueOnce(timer.signal);
    const reading = Promise.withResolvers<void>();
    const fetchUpstream = Object.assign(
      async (...[, init]: Parameters<typeof fetch>) => {
        const signal = init?.signal;
        const body = new ReadableStream<Uint8Array>(
          {
            start(controller) {
              signal?.addEventListener("abort", () => controller.error(signal.reason), {
                once: true,
              });
            },
            pull() {
              reading.resolve();
            },
          },
          { highWaterMark: 0 }
        );
        return new Response(body, { headers: { "content-type": "application/json" } });
      },
      { preconnect: fetch.preconnect }
    );

    try {
      const lookup = hasVerifiedInsforgeSession(request(true), provider, fetchUpstream);
      await reading.promise;
      expect(deadline).toHaveBeenCalledWith(8_000);
      timer.abort(new DOMException("Provider body stalled", "TimeoutError"));
      expect(await lookup).toBe(false);
    } finally {
      deadline.mockRestore();
    }
  });
});

describe("app entry auth policy", () => {
  for (const backend of ["convex", "firebase", "insforge"] as const) {
    for (const convex of [false, true]) {
      for (const insforge of [false, true]) {
        test(`${backend} entry with Convex=${convex} and InsForge=${insforge}`, async () => {
          const checked: string[] = [];
          const verified = await hasAuthenticatedEntrySession(
            backend,
            async () => {
              checked.push("convex");
              return convex;
            },
            async () => {
              checked.push("insforge");
              return insforge;
            }
          );
          expect(verified).toBe(backend === "insforge" ? insforge : convex);
          expect(checked).toEqual([backend === "insforge" ? "insforge" : "convex"]);
        });
      }
    }
    test(`${backend} denies a failed provider without falling back`, async () => {
      const fail = async () => {
        throw new Error("Auth unavailable");
      };
      const authenticated = async () => true;
      expect(
        await hasAuthenticatedEntrySession(
          backend,
          backend === "insforge" ? authenticated : fail,
          backend === "insforge" ? fail : authenticated
        )
      ).toBe(false);
    });
  }

  test("hands the exact refresh POST to the route without widening the public patterns", () => {
    expect(isInsforgeRefreshRequest(refreshPath, "POST", "insforge")).toBe(true);
    expect((PUBLIC_ROUTE_PATTERNS as readonly string[]).includes(refreshPath)).toBe(false);
  });

  test("the refresh handler returns 401 without an InsForge session", async () => {
    const env = [
      ["NEXT_PUBLIC_DATA_BACKEND", "insforge"],
      ["NEXT_PUBLIC_INSFORGE_URL", provider.url],
      ["NEXT_PUBLIC_INSFORGE_ANON_KEY", provider.anonKey],
    ] as const;
    const previous = env.map(([key, value]) => {
      const prior = process.env[key];
      process.env[key] = value;
      return [key, prior] as const;
    });
    try {
      const req = new NextRequest(`${origin}${refreshPath}`, {
        method: "POST",
        headers: { [SESSION_REQUEST_HEADER]: "1" },
      });
      expect(isInsforgeRefreshRequest(req.nextUrl.pathname, req.method, "insforge")).toBe(true);
      const response = await POST(req);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ user: null });
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  test.each([
    ["convex", refreshPath, "POST", undefined],
    ["firebase", refreshPath, "POST", "firebase"],
    ["insforge", refreshPath, "GET", "insforge"],
    ["insforge", refreshPath, "OPTIONS", "insforge"],
    ["insforge", `${refreshPath}/`, "POST", "insforge"],
    ["insforge", `${refreshPath}/other`, "POST", "insforge"],
    ["insforge", "/api/auth/insforge/other", "POST", "insforge"],
    ["insforge", "/api/private", "POST", "insforge"],
    ["insforge", "/today", "GET", "insforge"],
  ] as const)("%s redirects anonymous %s (%s)", (backend, pathname, method, env) => {
    const selectedBackend = parseDataBackend(env);
    expect(selectedBackend).toBe(backend);
    expect(isInsforgeRefreshRequest(pathname, method, selectedBackend)).toBe(false);
    const target = new URL(
      decideEntryRedirect({
        pathname,
        search: "",
        isAuthenticated: false,
        isPublicRoute: (PUBLIC_ROUTE_PATTERNS as readonly string[]).includes(pathname),
        [CALENDAR_E2E_BYPASS_OPTION]: false,
      }) ?? "",
      origin
    );
    expect(target.pathname).toBe("/sign-in");
    expect(target.searchParams.get("next")).toBe(pathname);
  });
});
