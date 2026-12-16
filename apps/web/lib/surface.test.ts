import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ComingSoon } from "../components/coming-soon/ComingSoon";
import {
  appProxyApplies,
  decideComingSoon,
  decideLaunchRequest,
  getSurface,
  isComingSoonRoute,
} from "./surface";

describe("launch-only public boundary", () => {
  test("launch is explicit and an ordinary preview is still the app", () => {
    expect(getSurface({ TEMPO_SURFACE: "launch-only" })).toBe("launch-only");
    for (const VERCEL_ENV of ["preview", "production"]) {
      expect(getSurface({ TEMPO_SURFACE: "launch-only", VERCEL_ENV })).toBe("launch-only");
    }
    expect(getSurface({ VERCEL_ENV: "preview" })).toBe("app");
  });

  test("launch renders the full waitlist page and disables all beta sign-ins even with a trial URL", () => {
    const previous = process.env.TEMPO_SURFACE;
    try {
      process.env.TEMPO_SURFACE = "launch-only";
      const html = renderToStaticMarkup(createElement(ComingSoon, { trialHref: "/checkout" }));
      expect(html.match(/<(?:section|header|footer)\b/g)).toHaveLength(10);
      expect(html).toContain('href="#demo"');
      expect(html).toContain('class="tf-kp"');
      expect(html).toContain("Red badges. Lost streaks. “Overdue.”");
      expect(html).toContain("Meet your metronome");
      expect(html.match(/role="tab"/g)).toHaveLength(3);
      expect(html).toContain("No red “overdue”.");
      expect(html).toContain("Why not just use ChatGPT, Notion or Todoist?");
      expect(html).toContain("Your brain deserves better than another to-do list.");
      expect(html.match(/Join the waitlist/g)).toHaveLength(2);
      expect(html.match(/<button [^>]* disabled=""[^>]*>Beta tester\? Sign in/g)).toHaveLength(3);
      expect(html).not.toMatch(/href="[^"]*(?:sign-in|sign-up|checkout)|\$1 trial/);
    } finally {
      if (previous === undefined) delete process.env.TEMPO_SURFACE;
      else process.env.TEMPO_SURFACE = previous;
    }
  });

  test("allows only hero reads, required static reads, health reads, and waitlist writes", () => {
    for (const method of ["GET", "HEAD"]) {
      expect(decideLaunchRequest("/", method, false)).toEqual({
        action: "rewrite",
        to: "/coming-soon",
      });
      for (const path of [
        "/api/health",
        "/favicon.ico",
        "/_next/static/chunks/main-123.js",
        "/_next/static/chunks/0~runtime-123.js",
        "/_next/static/chunks/hero.css",
        "/_next/static/media/font.woff2",
      ]) {
        expect(decideLaunchRequest(path, method, false)).toEqual({ action: "next" });
      }
    }
    expect(decideLaunchRequest("/api/waitlist", "POST", false)).toEqual({ action: "next" });
  });

  test("rejects alternate methods, server actions and direct requests to other surfaces", () => {
    for (const [path, method] of [
      ["/", "POST"],
      ["/api/health", "POST"],
      ["/api/waitlist", "GET"],
      ["/api/waitlist", "OPTIONS"],
      ["/api/waitlist/", "POST"],
      ["/api/waitlist/admin", "POST"],
      ["/api/whop/webhook", "POST"],
      ["/api/auth", "GET"],
      ["/api/insforge/session", "POST"],
      ["/coming-soon", "GET"],
      ["/sign-in", "GET"],
      ["/sign-in/verify", "GET"],
      ["/sign-up", "GET"],
      ["/api/auth/insforge/refresh", "POST"],
      ["/api/mcp", "POST"],
      ["/tasks", "GET"],
      ["/dashboard", "GET"],
      ["/billing", "GET"],
      ["/checkout", "POST"],
      ["/api/whop/webhook", "GET"],
      ["/_next/data/build/index.json", "GET"],
      ["/app", "GET"],
      ["/today", "HEAD"],
      ["/pricing", "GET"],
      ["/premium", "GET"],
      ["/checkout", "GET"],
      ["/_next/data/build/today.json", "GET"],
      ["/_next/image", "GET"],
      ["/_next/static/chunks/app.js.map", "GET"],
      ["/_next/static/chunks/app.js/extra", "GET"],
      ["/_next/static/chunks/./main.js", "GET"],
      ["/notes/example.css", "GET"],
      ["/_next/static/%2e%2e/private.js", "GET"],
      ["/_next/static/../private.js", "GET"],
    ] as const) {
      expect(decideLaunchRequest(path, method, false)).toEqual({ action: "not-found" });
    }
  });

  test("rejects Next data requests marked by a header even after path normalization", () => {
    expect(decideLaunchRequest("/", "GET", false, true)).toEqual({ action: "not-found" });
    expect(decideLaunchRequest("/api/health", "HEAD", false, true)).toEqual({
      action: "not-found",
    });
    expect(decideLaunchRequest("/api/waitlist", "POST", false, true)).toEqual({
      action: "not-found",
    });
  });

  test("rejects action headers even on allowed paths, and every unlisted method", () => {
    for (const path of [
      "/",
      "/api/health",
      "/favicon.ico",
      "/_next/static/chunks/0~main.js",
      "/api/waitlist",
    ]) {
      for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
        expect(decideLaunchRequest(path, method, true)).toEqual({ action: "not-found" });
        const allowed =
          path === "/api/waitlist" ? method === "POST" : method === "GET" || method === "HEAD";
        if (!allowed) {
          expect(decideLaunchRequest(path, method, false)).toEqual({ action: "not-found" });
        }
      }
    }
  });
});

describe("surface", () => {
  test("live is coming-soon unless told otherwise (deny by default)", () => {
    expect(getSurface({ VERCEL_ENV: "production" })).toBe("coming-soon");
    expect(getSurface({ VERCEL_ENV: "production", TEMPO_SURFACE: "" })).toBe("coming-soon");
    expect(getSurface({ VERCEL_ENV: "production", TEMPO_SURFACE: "typo" })).toBe("coming-soon");
    expect(getSurface({ VERCEL_ENV: "production", TEMPO_SURFACE: "app" })).toBe("app");
  });

  test("preview and local are the app unless told otherwise", () => {
    expect(getSurface({ VERCEL_ENV: "preview" })).toBe("app");
    expect(getSurface({})).toBe("app");
    expect(getSurface({ VERCEL_ENV: "preview", TEMPO_SURFACE: "coming-soon" })).toBe("coming-soon");
  });
});

describe("coming-soon surface routing", () => {
  test("/ shows the coming-soon page and /coming-soon goes back to /", () => {
    expect(decideComingSoon("/")).toEqual({ action: "rewrite", to: "/coming-soon" });
    expect(decideComingSoon("/coming-soon")).toEqual({ action: "redirect", to: "/" });
  });

  test("only the waitlist API, the payment webhook and the release health check pass", () => {
    expect(decideComingSoon("/api/waitlist")).toEqual({ action: "next" });
    expect(decideComingSoon("/api/whop/webhook")).toEqual({ action: "next" });
    expect(decideComingSoon("/api/health")).toEqual({ action: "next" });
  });

  test("every app, sign-in and other API path is not found", () => {
    for (const path of [
      "/sign-in",
      "/sign-up",
      "/today",
      "/tasks",
      "/admin/approvals",
      "/settings/profile",
      "/checkout",
      "/about",
      "/privacy",
      "/api/health/",
      "/api/health/deep",
      "/api/mcp",
      "/api/waitlist/",
      "/api/waitlist/export",
      "/api/whop",
      "/coming-soon/x",
      "/robots.txt",
    ]) {
      expect(decideComingSoon(path)).toEqual({ action: "not-found" });
    }
  });

  test("a path that only looks like a file is not found either", () => {
    for (const path of [
      "/p/example.css",
      "/notes/a.js",
      "/goals/x.png",
      "/today.html",
      "/factory-proof.html",
      "/next.svg",
      "/coming-soon.css",
      "/api/waitlist.js",
    ]) {
      expect(decideComingSoon(path)).toEqual({ action: "not-found" });
    }
  });

  test("the page's own icon passes", () => {
    expect(decideComingSoon("/favicon.ico")).toEqual({ action: "next" });
  });
});

describe("coming-soon route check (root layout on the coming-soon surface)", () => {
  test("the coming-soon route renders, inside a route group or not", () => {
    expect(isComingSoonRoute(["coming-soon"])).toBe(true);
    expect(isComingSoonRoute(["(public)", "coming-soon"])).toBe(true);
  });

  test("every other route renders nothing", () => {
    for (const segments of [
      [],
      ["(tempo)", "journal"],
      ["(bare)", "billing", "trial-end"],
      ["sign-in"],
      ["coming-soon", "x"],
      ["x", "coming-soon"],
      ["(tempo)"],
      ["/_not-found"],
    ]) {
      expect(isComingSoonRoute(segments)).toBe(false);
    }
  });
});

describe("app surface proxy paths (unchanged from the previous matcher)", () => {
  test("handles pages and every API path", () => {
    for (const path of [
      "/",
      "/today",
      "/sign-in",
      "/notes/abc",
      "/api/health",
      "/api/mcp",
      "/api/x.css",
      "/trpc/x",
      "/data.json",
    ]) {
      expect(appProxyApplies(path)).toBe(true);
    }
  });

  test("still skips file-like paths", () => {
    for (const path of [
      "/next.svg",
      "/favicon.ico",
      "/notes/x.css",
      "/a/b.png",
      "/file.woff2",
      "/x.html",
      "/app.js",
    ]) {
      expect(appProxyApplies(path)).toBe(false);
    }
  });
});

describe("invite-beta surface", () => {
  test("production hosts default to launch-only on any platform and ignore case and ports", () => {
    for (const host of ["tempoflow.dev", "WWW.TEMPOFLOW.DEV:443", "beta.example.com."]) {
      for (const TEMPO_SURFACE of [undefined, "", "unknown"]) {
        expect(
          getSurface({ TEMPO_SURFACE, TEMPO_PRODUCTION_HOSTS: " , Beta.example.com " }, host)
        ).toBe("launch-only");
      }
      expect(getSurface({ TEMPO_SURFACE: "app" }, host)).toBe("app");
    }
    expect(getSurface({ VERCEL_ENV: "production" }, "tempoflow.dev")).toBe("launch-only");
    expect(getSurface({}, "tempoflow.dev.example.com")).toBe("app");
  });

  test("requires a usable server allowlist, including on preview", () => {
    for (const BETA_ALLOWLIST_EMAILS of [undefined, "", "  , , ", "invalid"]) {
      expect(getSurface({ TEMPO_SURFACE: "invite-beta", BETA_ALLOWLIST_EMAILS })).toBe(
        "launch-only"
      );
    }
    expect(
      getSurface(
        {
          TEMPO_SURFACE: " invite-beta ",
          BETA_ALLOWLIST_EMAILS: " , Tester@Example.com ",
        },
        "tempoflow.dev"
      )
    ).toBe("invite-beta");
  });

  test("all three beta links lead to email sign-in, never to a trial", () => {
    const keys = ["TEMPO_SURFACE", "BETA_ALLOWLIST_EMAILS", "NEXT_PUBLIC_DATA_BACKEND"];
    const original = keys.map((key) => [key, process.env[key]] as const);
    try {
      process.env.TEMPO_SURFACE = "invite-beta";
      process.env.BETA_ALLOWLIST_EMAILS = "tester@example.com";
      process.env.NEXT_PUBLIC_DATA_BACKEND = "insforge";
      const html = renderToStaticMarkup(createElement(ComingSoon, { trialHref: "/checkout" }));
      expect(html.match(/<a [^>]*href="\/sign-in"[^>]*>Beta tester\? Sign in<\/a>/g)).toHaveLength(
        3
      );
      expect(html).not.toMatch(/magic link|checkout|\$1 trial|tester@example.com/i);
    } finally {
      for (const [key, value] of original) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
