import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "bun:test";
import { testLock, TEST_HOST } from "./test-site";
import { cappedFetch } from "./test-budget";
import { makeInsforgeOtpActions } from "./insforge/otp";
import { betaAccess } from "./insforge/beta-admission";
import { betaProxy } from "../proxy";
import { NextRequest } from "next/server";
import { POST as coach } from "../app/api/beta/coach/route";
import { getAccessTokenCookieName } from "@insforge/sdk/ssr";
const project = "tempo-flow";
const baseUrl = "https://x6g5k3tt.eu-central.insforge.app";
const model = "mistral-medium-3-5-26-04";
const credential = randomUUID();
const endpoint = "https://api.mistral.ai/v1/chat/completions";
const anonKey = randomUUID();
const admin = randomUUID();
const revision = "a".repeat(40);
const email = "tester+one@example.com";
const origin = "https://" + TEST_HOST;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const build = { project, baseUrl, backend: "insforge", anonKey, revision };
const ai = {
  TEST_AI_ENABLED: "true",
  TEST_AI_MAX_MICRO_USD: "10000",
  TEMPO_AI_MODEL: model,
  MISTRAL_API_KEY: credential,
};
const settings = {
  ...ai,
  NEXT_PUBLIC_TEST_SITE: project,
  TEST_SITE_REVISION: revision,
  TEST_SITE_OPEN_REVISION: revision,
  NEXT_PUBLIC_DATA_BACKEND: "insforge",
  NEXT_PUBLIC_INSFORGE_URL: baseUrl,
  NEXT_PUBLIC_INSFORGE_ANON_KEY: anonKey,
  INSFORGE_API_KEY: admin,
  TEST_SITE_ADMIN_SHA256: sha(admin),
  TEST_SITE_ANON_SHA256: sha(anonKey),
  BETA_ALLOWLIST_EMAILS: email,
  TEMPO_SURFACE: "invite-beta",
  TEMPO_PRODUCTION_HOSTS: TEST_HOST,
  TEMPO_BUILD_REVISION: revision,
};
async function scoped(run: () => Promise<void>) {
  const before = Object.keys(settings).map((k) => [k, process.env[k]] as const);
  const original = globalThis.fetch;
  try {
    Object.assign(process.env, settings);
    await run();
  } finally {
    globalThis.fetch = original;
    for (const [k, v] of before) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

function installTransport(
  marker: string,
  other?: (path: string, body: Record<string, unknown>) => Response
) {
  const calls: string[] = [];
  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(String(input));
      const path = url.pathname;
      calls.push(path);
      assert.equal(init?.redirect, "error");
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (path.endsWith("/preview_binding_probe")) {
        assert.equal(url.origin, baseUrl);
        return Response.json(sha([marker, body.p_role, body.p_nonce].join("|")));
      }
      if (path.endsWith("/preview_budget_available")) return Response.json(2500000);
      if (other) return other(path, body);
      throw Error("unexpected call");
    },
    { preconnect: fetch.preconnect }
  );
  return calls;
}

test("missing policy, stale SHA, foreign alias and wrong build, credentials or runtime stop before I/O", async () => {
  await scoped(async () => {
    const calls = installTransport(project);
    const req = new Request(origin + "/sign-in", { headers: { host: TEST_HOST } });
    for (const change of [
      { TEST_SITE_OPEN_REVISION: "" },
      { TEST_SITE_REVISION: "b".repeat(40) },
      { NEXT_PUBLIC_INSFORGE_URL: "https://other.invalid" },
      { NEXT_PUBLIC_DATA_BACKEND: "legacy" },
      { INSFORGE_API_KEY: randomUUID() },
      { BETA_ALLOWLIST_EMAILS: "" },
      { TEST_SITE_ADMIN_SHA256: "" },
    ]) {
      assert.equal((await testLock(req, { ...settings, ...change }, build))?.status, 503);
    }
    assert.equal(
      (await testLock(req, settings, { ...build, baseUrl: "https://other.invalid" }))?.status,
      503
    );
    assert.equal(
      (await testLock(new Request(origin, { headers: { host: "alias.invalid" } }), settings, build))
        ?.status,
      503
    );
    assert.equal(calls.length, 0);
  });
});

test("the public nonce proof cannot open a closed site or survive a database switch", async () => {
  await scoped(async () => {
    const nonce = randomUUID();
    const req = new Request(origin + "/api/health?previewProof=" + nonce, {
      headers: { host: TEST_HOST },
    });
    const signIn = new Request(origin + "/sign-in", { headers: { host: TEST_HOST } });
    const closed = { ...settings, TEST_SITE_OPEN_REVISION: "" };
    const calls = installTransport(project);
    const res = await testLock(req, closed, build);
    assert.ok(res);
    assert.equal(res.status, 200);
    assert.equal(res?.headers.get("cache-control"), "no-store");
    const proof = (await res.json()).previewProof;
    for (const role of ["client", "auth", "data", "admin"]) {
      assert.equal(proof[role + "Probe"], sha([project, role, nonce].join("|")));
      assert.equal(proof[role + "OriginSha256"], sha(baseUrl));
    }
    assert.equal(calls.length, 5);
    assert.equal((await testLock(signIn, closed, build))?.status, 503);
    assert.equal(await testLock(signIn, settings, build), null);
    installTransport("other");
    assert.equal((await testLock(signIn, settings, build))?.status, 503);
  });
});

test("two workers race for the final cent, timeout and retry never release the hold", async () => {
  let remaining = 10000;
  let sent = 0;
  let attempted = 0;
  const ids = new Set<string>();
  const hold = async (h: { p_operation: string; p_maximum: number }) => {
    attempted++;
    await Promise.resolve();
    if (ids.has(h.p_operation) || remaining < h.p_maximum) return false;
    ids.add(h.p_operation);
    remaining -= h.p_maximum;
    return true;
  };
  const send = async (_url: string, init: RequestInit) => {
    sent++;
    assert.equal(JSON.parse(String(init.body)).max_tokens, 512);
    throw Error("timeout");
  };
  const run = (env: Record<string, string | undefined> = ai, chosen = model) =>
    cappedFetch(
      endpoint,
      {
        method: "POST",
        headers: { authorization: "Bearer " + credential },
        body: JSON.stringify({ model: chosen, messages: [{ role: "user", content: "hello" }] }),
      },
      hold,
      send,
      env
    );
  await assert.rejects(run({ ...ai, TEST_AI_ENABLED: undefined }));
  await assert.rejects(run({ ...ai, TEST_AI_MAX_MICRO_USD: undefined }));
  await assert.rejects(run(ai, "other"));
  assert.equal(attempted, 0);
  await Promise.allSettled([run(), run()]);
  assert.equal(attempted, 2);
  assert.equal(remaining, 0);
  await assert.rejects(run());
  assert.equal(sent, 1);
});

test("outsider cannot send, resend, verify or reuse an approved cookie on any protected beta route", async () => {
  await scoped(async () => {
    let calls = 0;
    const actions = makeInsforgeOtpActions(
      { backend: "insforge", url: baseUrl, anonKey },
      async () => {
        calls++;
        throw Error("unexpected auth");
      }
    );
    const outsider = "tester@example.com";
    await actions.requestCode(outsider);
    await actions.requestCode(outsider);
    await actions.verifyCode(outsider, "123456");
    assert.equal(calls, 0);
    const user = { id: "tester", email, emailVerified: true };
    const gate = {
      role: "user",
      email,
      user_id: user.id,
      approval_status: "approved",
      is_active: true,
      deleted_at: null,
    };
    const read = async () => ({ user, gate });
    assert.equal(betaAccess(await read()), "approved");
    for (const change of [
      { role: "admin" },
      { is_active: false },
      { deleted_at: 1 },
      { approval_status: "revoked" },
    ])
      assert.notEqual(betaAccess({ user, gate: { ...gate, ...change } }), "approved");
    assert.notEqual(betaAccess({ user, gate: null }), "approved");
    process.env.BETA_ALLOWLIST_EMAILS = outsider;
    for (const path of [
      "/today",
      "/api/auth/insforge/refresh",
      "/api/beta/coach",
      "/api/beta/data",
    ]) {
      const req = new NextRequest(origin + path, {
        method: path === "/today" ? "GET" : "POST",
        headers: { host: TEST_HOST },
      });
      assert.equal((await betaProxy(req, read)).headers.has("x-middleware-next"), false);
    }
    const request = new NextRequest(origin + "/api/beta/coach", {
      method: "POST",
      headers: {
        host: TEST_HOST,
        origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({ message: "hello" }),
    });
    request.cookies.set(getAccessTokenCookieName(), randomUUID());
    installTransport(project, (path) => {
      if (path.endsWith("/sessions/current")) return Response.json({ user });
      if (path.endsWith("/account_gate")) return Response.json(gate);
      calls++;
      throw Error("unexpected call");
    });
    assert.equal((await coach(request)).status, 403);
    assert.equal(calls, 0);

    process.env.BETA_ALLOWLIST_EMAILS = email;
    let sent = 0;
    installTransport(project, (path) => {
      if (path.endsWith("/sessions/current")) return Response.json({ user });
      if (path.endsWith("/account_gate")) return Response.json(gate);
      if (path.endsWith("/preview_reserve")) return Response.json(++calls === 1);
      if (path !== "/v1/chat/completions") throw Error("unexpected call");
      sent++;
      return Response.json({ choices: [{ message: { content: "reply" } }] });
    });
    const post = () => {
      const req = new NextRequest(request.url, {
        method: "POST",
        headers: request.headers,
        body: JSON.stringify({ message: "hello" }),
      });
      req.cookies.set(getAccessTokenCookieName(), randomUUID());
      return coach(req);
    };
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 503);
    assert.equal(sent, 1);
  });
});
