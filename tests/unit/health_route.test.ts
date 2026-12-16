import { afterEach, describe, expect, test } from "bun:test";
import { dynamic, GET } from "../../apps/web/app/api/health/route";
import { buildRevision } from "../../apps/web/next.config";

const ENV_KEY = "VERCEL_GIT_COMMIT_SHA";
const original = process.env[ENV_KEY];
const originalPin = process.env.TEMPO_BUILD_REVISION;
const SURFACE_KEYS = ["TEMPO_SURFACE", "BETA_ALLOWLIST_EMAILS", "NEXT_PUBLIC_DATA_BACKEND"];
const originalSurfaceEnv = SURFACE_KEYS.map((key) => [key, process.env[key]] as const);

const local = () => new Request("http://localhost/api/health", { headers: { host: "localhost" } });

afterEach(() => {
  for (const [key, value] of originalSurfaceEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  if (originalPin === undefined) delete process.env.TEMPO_BUILD_REVISION;
  else process.env.TEMPO_BUILD_REVISION = originalPin;
  if (original === undefined) {
    delete process.env[ENV_KEY];
  } else {
    process.env[ENV_KEY] = original;
  }
});

describe("GET /api/health", () => {
  test("serves the build pin without shared caching or runtime provider substitution", async () => {
    const pin = "1".repeat(40);
    process.env.TEMPO_BUILD_REVISION = buildRevision(pin);
    process.env[ENV_KEY] = "2".repeat(40);
    const response = GET(local());
    expect(dynamic).toBe("force-dynamic");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await response.json()).revision).toBe(pin);
  });
  test("returns 200 with the proof shape and a local commit when unset", async () => {
    delete process.env[ENV_KEY];
    const res = GET(local());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.service).toBe("tempo-web");
    expect(body.proof).toBe("P-CLAUDE");
    expect(body.commit).toMatch(/^([0-9a-f]{7}|local)$/);
    expect(body.commit).toBe("local");
  });

  test("truncates VERCEL_GIT_COMMIT_SHA to 7 characters", async () => {
    process.env[ENV_KEY] = "abcdef1234567";
    const res = GET(local());
    const body = await res.json();
    expect(body.commit).toBe("abcdef1");
  });

  test("reports the surface the proxy serves, so the preview smoke test can pick its contract", async () => {
    process.env.TEMPO_SURFACE = "launch-only";
    expect((await GET(local()).json()).surface).toBe("launch-only");
    process.env.TEMPO_SURFACE = "app";
    expect((await GET(local()).json()).surface).toBe("app");
  });

  test("with a request, reports the surface the proxy actually routes by", async () => {
    const health = (host = "localhost") =>
      GET(new Request(`https://${host}/api/health`, { headers: { host } }));
    process.env.TEMPO_SURFACE = "invite-beta";
    process.env.BETA_ALLOWLIST_EMAILS = "tester@example.com";
    // invite-beta without the InsForge sign-in build: the proxy serves launch-only, so must health.
    delete process.env.NEXT_PUBLIC_DATA_BACKEND;
    expect((await health().json()).surface).toBe("launch-only");
    process.env.NEXT_PUBLIC_DATA_BACKEND = "convex";
    expect((await health().json()).surface).toBe("launch-only");
    process.env.NEXT_PUBLIC_DATA_BACKEND = "insforge";
    expect((await health().json()).surface).toBe("invite-beta");
    // A production host with no surface set falls back to launch-only, as the proxy does.
    delete process.env.TEMPO_SURFACE;
    expect((await health("tempoflow.dev").json()).surface).toBe("launch-only");
  });
});
