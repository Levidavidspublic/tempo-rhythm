import { spawn } from "bun";
import { describe, expect, mock, spyOn, test } from "bun:test";
import { admitPreapproved, approveBetaTester } from "./beta-admission";

const user = { id: "subject", email: " Tester@Example.COM ", emailVerified: true };
const gate = { user_id: "subject", approval_status: "pending", is_active: null, deleted_at: null };
const env = {
  NEXT_PUBLIC_INSFORGE_URL: "https://insforge.example.com",
  INSFORGE_API_KEY: crypto.randomUUID(),
  BETA_ALLOWLIST_EMAILS: "other@example.com,  TESTER@example.com , ",
};

function transport(status = 204) {
  return Object.assign(
    mock(async (..._args: Parameters<typeof fetch>) => new Response(null, { status })),
    { preconnect: fetch.preconnect }
  );
}

describe("invite-beta admission after email verification", () => {
  test("only approves the verified pending owner and guards against concurrent revocation", async () => {
    const upstream = transport();
    const start = Date.now();
    await approveBetaTester({ user, gate }, env, upstream);
    expect(upstream).toHaveBeenCalledTimes(1);
    const [input, init] = upstream.mock.calls[0];
    const url = new URL(String(input));
    expect(url.origin).toBe(env.NEXT_PUBLIC_INSFORGE_URL);
    expect(url.pathname).toEndWith("/account_gate");
    expect(url.searchParams.get("user_id")).toBe("eq.subject");
    expect(url.searchParams.get("approval_status")).toBe("eq.pending");
    expect(url.searchParams.get("deleted_at")).toBe("is.null");
    expect(url.searchParams.get("or")).toBe("(is_active.is.true,is_active.is.null)");
    expect(init?.method).toBe("PATCH");
    expect(init?.redirect).toBe("error");
    expect(
      new Headers(init?.headers).get("authorization") === `Bearer ${env.INSFORGE_API_KEY}`
    ).toBe(true);
    const patch = JSON.parse(String(init?.body));
    expect(patch).toEqual({
      approval_status: "approved",
      approval_updated_by: "beta-allowlist",
      approval_updated_at: expect.any(Number),
    });
    expect(patch.approval_updated_at).toBeGreaterThanOrEqual(start);
    expect(patch.approval_updated_at).toBeLessThanOrEqual(Date.now());
    expect(JSON.stringify(upstream.mock.calls)).not.toContain("@");
  });

  test("does not write on another signup, a missing or disabled gate, revocation or repeat sign-in", async () => {
    const upstream = transport();
    for (const identity of [
      null,
      { user, gate: null },
      { user: { ...user, email: "not-listed@example.com" }, gate },
      { user: { ...user, emailVerified: false }, gate },
      ...[
        { approval_status: "approved" },
        { approval_status: "revoked" },
        { approval_status: null },
        { user_id: "someone-else" },
        { is_active: false },
        { deleted_at: 1 },
      ].map((change) => ({ user, gate: { ...gate, ...change } })),
    ]) {
      await approveBetaTester(identity, env, upstream);
    }
    for (const change of [
      { INSFORGE_API_KEY: " " },
      { BETA_ALLOWLIST_EMAILS: "" },
      { NEXT_PUBLIC_INSFORGE_URL: "http://insforge.example.com" },
    ]) {
      await approveBetaTester({ user, gate }, { ...env, ...change }, upstream);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  test("an upstream failure cannot confer access or disclose diagnostics", async () => {
    const upstream = transport(500);
    expect(await approveBetaTester({ user, gate }, env, upstream)).toBeUndefined();
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});

// Keep the SDK transport and Next cookie mock out of other auth suites.
test("only a successful beta OTP can change the newly verified owner's pending gate", async () => {
  if (process.env.TEMPO_BETA_OTP_FIXTURE !== "1") {
    const child = spawn([process.execPath, "test", import.meta.path], {
      env: {
        ...env,
        TEMPO_BETA_OTP_FIXTURE: "1",
        TEMPO_SURFACE: "invite-beta",
        NEXT_PUBLIC_DATA_BACKEND: "insforge",
        NEXT_PUBLIC_INSFORGE_ANON_KEY: crypto.randomUUID(),
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const output = await new Response(child.stderr).text();
    if (await child.exited) throw new Error(output);
    expect(output).toContain("0 fail");
    return;
  }

  process.env.INSFORGE_API_KEY = env.INSFORGE_API_KEY;
  const { NextRequest } = await import("next/server");
  const session = new NextRequest("https://tempoflow.dev/today");
  mock.module("next/headers", () => ({
    cookies: async () => session.cookies,
    headers: async () => session.headers,
  }));
  const { verifyInsforgeOtp } = await import("../../app/sign-in/insforge-actions");
  const { betaProxy } = await import("../../proxy");
  let status = "pending";
  let admin = false;
  let writes = 0;
  let broken = true;
  const { keyed } = await import("../access/db");
  let verified = { ...user };
  const token = crypto.randomUUID();
  const upstream = mock(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (path === "/api/auth/sessions") {
      return Response.json({
        user: verified,
        accessToken: token,
        refreshToken: crypto.randomUUID(),
      });
    }
    const authorization = new Headers(init?.headers).get("authorization");
    if (init?.method === "PATCH" && path.endsWith("/account_gate")) {
      if (authorization !== `Bearer ${env.INSFORGE_API_KEY}`)
        return new Response(null, { status: 403 });
      writes++;
      status = JSON.parse(String(init.body)).approval_status;
      return new Response(null, { status: 204 });
    }
    // The server counts the try before it checks a code. Without that answer no code is checked.
    if (path.endsWith("/rpc/flow_access") && authorization === `Bearer ${env.INSFORGE_API_KEY}`)
      return Response.json({ ok: true, admin });
    if (path.endsWith("/rpc/coach_receipt")) throw Error(user.email);
    if (path.endsWith("/rpc/age_statement") && authorization === `Bearer ${env.INSFORGE_API_KEY}`) {
      const { op, a } = JSON.parse(String(init?.body));
      expect([op, a.id]).toEqual(["arrive", verified.id]);
      // The kept yes is found by the proven address, never by the one that was typed.
      expect(a.key).toBe(keyed("age-signup", verified.email.trim().toLowerCase()));
      if (broken) return Response.json({}, { status: 500 });
      return Response.json({ settled: a.stated === true });
    }
    if (authorization !== `Bearer ${token}`) return new Response(null, { status: 401 });
    if (path === "/api/auth/sessions/current") return Response.json({ user: verified });
    if (path.endsWith("/account_gate")) return Response.json({ ...gate, approval_status: status });
    throw new Error("Unexpected non-InsForge request");
  });
  globalThis.fetch = Object.assign(upstream, { preconnect: fetch.preconnect });
  expect(await verifyInsforgeOtp(user.email, "wrong")).toEqual({ status: "invalid-code" });
  expect(upstream).not.toHaveBeenCalled();
  verified = { ...user, email: "someone@example.com" };
  expect(await verifyInsforgeOtp(user.email, "123456")).toEqual({ status: "verified" });
  expect(writes).toBe(0);
  expect((await betaProxy(session)).status).toBe(307);
  verified = user;
  // A new account without the statement waits, also when its email is on the list. A text is no yes.
  broken = false;
  for (const stated of [undefined, false, "true"]) {
    expect(await verifyInsforgeOtp(user.email, "123456", stated)).toEqual({ status: "verified" });
    expect([status, writes]).toEqual(["pending", 0]);
  }
  // When the database cannot keep the yes, the account waits.
  broken = true;
  const quiet = spyOn(console, "warn").mockImplementation(() => {});
  expect(await verifyInsforgeOtp(user.email, "123456", true)).toEqual({ status: "verified" });
  quiet.mockRestore();
  expect([status, writes]).toEqual(["pending", 0]);
  broken = false;
  expect(await verifyInsforgeOtp(user.email, "123456", true)).toEqual({ status: "verified" });
  expect(status).toBe("approved");
  expect((await betaProxy(session)).headers.get("x-middleware-next")).toBe("1");
  await verifyInsforgeOtp(user.email, "123456");
  for (admin of [false, true]) {
    for (const [path, method] of [["/coach-status", "GET"], ["/api/coach-status", "GET"], ["/api/coach-status", "POST"]]) {
      const req = new NextRequest(new URL(path, session.url), { method, headers: session.headers });
      const result = await betaProxy(req);
      expect(result.status).toBe(admin ? 200 : 404);
      if (admin) expect(result.headers.get("x-middleware-next")).toBe("1");
    }
  }
  admin = true;
  const log = spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect(await verifyInsforgeOtp(user.email, "123456")).toEqual({ status: "verified", receiptMissing: true });
    expect(log.mock.calls).toEqual([["coach_receipt email failed"]]);
  } finally {
    log.mockRestore();
  }
  expect(writes).toBe(1);
});

test("failed admission warns without including account details", async () => {
  const warning = spyOn(console, "warn").mockImplementation(() => {});
  try {
    await admitPreapproved({ user, gate }, async () => { throw Error(user.email); });
    expect(warning.mock.calls).toEqual([["Pre-approval check failed"]]);
  } finally {
    warning.mockRestore();
  }
});
