import { createHash, randomUUID } from "node:crypto";
import { createAdminClient, createClient } from "@insforge/sdk";
import { createServerClient } from "@insforge/sdk/ssr";

export const TEST_HOST = "preview.tempoflow.dev";
const PIN = "https://x6g5k3tt.eu-central.insforge.app";
const PROJECT = "tempo-flow";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const noncePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type Env = Record<string, string | undefined>;

// Direct accesses are Next build constants. Keep dynamic runtime reads separate.
export function manifest() {
  return {
    project: process.env.NEXT_PUBLIC_TEST_SITE,
    revision: process.env.TEMPO_BUILD_REVISION,
    backend: process.env.NEXT_PUBLIC_DATA_BACKEND,
    baseUrl: process.env.NEXT_PUBLIC_INSFORGE_URL,
    anonKey: process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY,
  };
}

export function testSite(headers: Headers) {
  return !!(
    process.env.NEXT_PUBLIC_TEST_SITE ||
    process.env.TEST_SITE_REVISION ||
    ["host", "x-forwarded-host"].some((name) =>
      headers
        .get(name)
        ?.toLowerCase()
        .split(",")
        .some((part) => part.trim().split(":")[0].replace(/\.$/, "") === TEST_HOST)
    )
  );
}

export const noRedirect = Object.assign(
  (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
    fetch(input, { ...init, redirect: "error", cache: "no-store" }),
  { preconnect: fetch.preconnect }
);

export function binding(env: Env = process.env, build = manifest()) {
  const { revision, baseUrl, anonKey, backend } = build;
  const apiKey = env.INSFORGE_API_KEY;
  if (
    build.project !== PROJECT ||
    env.NEXT_PUBLIC_TEST_SITE !== PROJECT ||
    !revision ||
    !/^[0-9a-f]{40}$/.test(revision) ||
    env.TEST_SITE_REVISION !== revision ||
    backend !== "insforge" ||
    env.NEXT_PUBLIC_DATA_BACKEND !== backend ||
    baseUrl !== PIN ||
    env.NEXT_PUBLIC_INSFORGE_URL !== PIN ||
    env.NEXT_PUBLIC_CONVEX_URL ||
    env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    !env.TEMPO_PRODUCTION_HOSTS?.split(",")
      .map((s) => s.trim())
      .includes(TEST_HOST) ||
    env.TEMPO_SURFACE !== "invite-beta" ||
    env.TEMPO_E2E_AUTH_BYPASS ||
    env.NEXT_PUBLIC_TEMPO_E2E_AUTH_BYPASS ||
    env.TEMPO_CHECKOUT_ENABLED === "true" ||
    env.VERCEL_GIT_COMMIT_SHA ||
    !anonKey ||
    anonKey.trim() !== anonKey ||
    env.NEXT_PUBLIC_INSFORGE_ANON_KEY !== anonKey ||
    !apiKey ||
    apiKey.trim() !== apiKey ||
    apiKey === anonKey ||
    sha(anonKey) !== env.TEST_SITE_ANON_SHA256 ||
    sha(apiKey) !== env.TEST_SITE_ADMIN_SHA256 ||
    !/^[^\s,@]+@[^\s,@]+\.[^\s,@]+$/.test(env.BETA_ALLOWLIST_EMAILS?.trim() ?? "")
  )
    throw new Error("Missing test binding");
  const options = { retryCount: 0, timeout: 4500, fetch: noRedirect };
  const runtime = { ...options, baseUrl: env.NEXT_PUBLIC_INSFORGE_URL, anonKey };
  const adminUrl = runtime.baseUrl;
  return {
    revision,
    backend,
    roles: {
      client: { baseUrl, sdk: createServerClient({ ...options, baseUrl, anonKey }) },
      auth: { baseUrl: runtime.baseUrl, sdk: createServerClient(runtime) },
      data: { baseUrl: runtime.baseUrl, sdk: createClient({ ...runtime, isServerMode: true }) },
      admin: {
        baseUrl: adminUrl,
        sdk: createAdminClient({ ...options, baseUrl: adminUrl, apiKey }),
      },
    },
  };
}

let windowEnd = 0;
let probes = 0;
export const unavailable = () =>
  new Response(null, { status: 503, headers: { "cache-control": "no-store" } });

// Never persist a green result. Check all connections again before every admitted request.
export async function testLock(request: Request, env: Env = process.env, build = manifest()) {
  const url = new URL(request.url);
  const challenge = url.pathname === "/api/health" && url.searchParams.has("previewProof");
  const h = request.headers;
  if (
    h.get("host") !== TEST_HOST ||
    (h.has("x-forwarded-host") && h.get("x-forwarded-host") !== TEST_HOST) ||
    (h.has("x-forwarded-proto") && h.get("x-forwarded-proto") !== "https") ||
    (request.method !== "GET" &&
      request.method !== "HEAD" &&
      h.get("origin") !== "https://" + TEST_HOST)
  )
    return unavailable();
  try {
    const { roles, revision, backend } = binding(env, build);
    if (!challenge && env.TEST_SITE_OPEN_REVISION !== revision) return unavailable();
    const nonce = challenge ? url.searchParams.get("previewProof") : randomUUID();
    if (!nonce || !noncePattern.test(nonce)) return unavailable();
    if (challenge) {
      if (request.method !== "GET" || url.searchParams.size !== 1) return unavailable();
      if (Date.now() >= windowEnd) {
        windowEnd = Date.now() + 60000;
        probes = 0;
      }
      if (++probes > 12) return unavailable();
    }
    const proof: Record<string, string | boolean> = {
      host: TEST_HOST,
      revision,
      backend,
      inviteOnly: true,
      legacyBlocked: true,
    };
    await Promise.all(
      Object.entries(roles).map(async ([role, { baseUrl, sdk }]) => {
        const { data, error } = await sdk.database.rpc("preview_binding_probe", {
          p_role: role,
          p_nonce: nonce,
        });
        if (error || data !== sha([PROJECT, role, nonce].join("|")))
          throw new Error("Wrong project");
        proof[role + "Probe"] = data;
        proof[role + "OriginSha256"] = sha(baseUrl);
      })
    );
    const ledger = await roles.admin.sdk.database.rpc("preview_budget_available", {});
    if (
      ledger.error ||
      !Number.isSafeInteger(ledger.data) ||
      ledger.data < 0 ||
      ledger.data > 2500000
    )
      return unavailable();
    if (!challenge) return null;
    return Response.json(
      {
        ok: true,
        service: "tempo-web",
        revision,
        surface: "invite-beta",
        previewProof: proof,
      },
      { headers: { "cache-control": "no-store" } }
    );
  } catch {
    return unavailable();
  }
}
