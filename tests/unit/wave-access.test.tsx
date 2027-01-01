import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Tests of the access area. The rules themselves run on a real Postgres: apps/web/lib/access/flow-access.sql.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement, type ReactNode } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { POST } from "../../apps/web/app/sign-in/access/route";
import { Access, AccessLink, AgentAlerts, AgentCard, dollars, PersonLine, VisitLine } from "../../apps/web/components/flow/Access";
import { betaRoute, betaScreens } from "../../apps/web/components/flow/routes";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { makeAgentUser, signInAgentAccount } from "../../apps/web/lib/access/agent";
import { allowed, limits, visitorAddress } from "../../apps/web/lib/access/attempts";
import { SERVER } from "../../apps/web/lib/access/db";
import { hashPassword, samePassword } from "../../apps/web/lib/access/password";
import { AGENT_COOKIE, deviceName, isAccessAdmin, readBetaIdentity, sessionHash, tellAdmins } from "../../apps/web/lib/access/session";
import { BudgetError, chatWithBudget, estimateUsd, type Ledger, rpcLedger } from "../../apps/web/lib/ai/budget";
import { accessReplies } from "../../apps/web/lib/ai/fakes/access";
import type { ChatInput } from "../../apps/web/lib/ai/provider";
import { admitPreapproved, type BetaIdentity } from "../../apps/web/lib/insforge/beta-admission";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { makeAccess } from "../../apps/web/lib/server/ops/flow/access";
import { ACCESS_ROUTE } from "../../apps/web/lib/surface";
import { betaProxy } from "../../apps/web/proxy";

const id = "10000000-0000-4000-8000-000000000001";
const email = "robot@example.invalid";
const origin = "https://beta.example.invalid";
const newPassword = () => randomBytes(18).toString("base64url");
const names = ["NEXT_PUBLIC_INSFORGE_URL", "NEXT_PUBLIC_INSFORGE_ANON_KEY", "INSFORGE_API_KEY"] as const;
const saved = names.map((name) => [name, process.env[name]] as const);
const realFetch = globalThis.fetch;
beforeAll(() => {
  process.env.NEXT_PUBLIC_INSFORGE_URL = "https://insforge.example.invalid";
  process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY = crypto.randomUUID();
  process.env.INSFORGE_API_KEY = crypto.randomUUID();
});
beforeEach(() => {
  globalThis.fetch = realFetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});
/** Answers the server's own calls to InsForge. Nothing leaves this process. */
function insforge(answer: (path: string, body: Input, init: RequestInit) => Response) {
  const seen: { path: string; body: Input }[] = [];
  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init: RequestInit = {}) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      const body = JSON.parse(String(init.body ?? "{}"));
      seen.push({ path, body });
      return answer(path, body, init);
    },
    { preconnect: realFetch.preconnect }
  ) as typeof fetch;
  return seen;
}
/** A database that answers by operation and remembers what it was asked. */
function database(answers: Record<string, Input>) {
  const calls: { name: string; u?: unknown; op: string; a: Input }[] = [];
  const db: Rpc = async (name, { u, op, a }) => {
    calls.push({ name, u, op: String(op), a: a as Input });
    return answers[String(op)] ?? {};
  };
  return { db, calls };
}
const identity = (approval_status: string, change: Input = {}): BetaIdentity => ({
  user: { id, email, emailVerified: true },
  gate: { user_id: id, approval_status, is_active: true, deleted_at: null, legacy_convex_id: null, ...change },
});
const agent = identity("approved", { legacy_convex_id: `agent:${id}` });
const request = (path: string, method = "GET", headers: Record<string, string> = {}, body?: string) =>
  new NextRequest(origin + path, { method, headers, body });

describe("the operations", () => {
  test("only named operations go on, with only their own fields, for the owner of the session", async () => {
    const { db, calls } = database({});
    const access = makeAccess(async () => id);
    await access({ u: "owner", op: "approve", input: { id, email: null, u: "other", hash: "x" }, db });
    await access({ u: "owner", op: "decline", input: { email: " Someone@Example.Invalid " }, db });
    await access({ u: "owner", op: "agent_switch", input: { id, on: false, isNew: true }, db });
    expect(calls).toEqual([
      { name: "flow_access", u: "owner", op: "approve", a: { id } },
      { name: "flow_access", u: "owner", op: "decline", a: { email: "someone@example.invalid" } },
      { name: "flow_access", u: "owner", op: "agent_switch", a: { id, on: false } },
    ]);
    for (const op of ["attempt", "admit", "agent_login", "agent_open", "agent_seen", "constructor", ""])
      await expect(access({ u: "owner", op, input: {}, db })).rejects.toMatchObject({ code: "validation" });
    for (const input of [{ id: "1" }, { email: "no" }, { email: 4 }])
      await expect(access({ u: "owner", op: "approve", input, db })).rejects.toMatchObject({ code: "validation" });
    expect(calls).toHaveLength(3);
    for (const key of Object.keys(accessReplies)) expect(key).toStartWith("tool:access-");
  });

  test("a password is hashed for an admin only, and never goes on or comes back", async () => {
    const password = newPassword();
    const makeUser = mock(async () => id);
    const access = makeAccess(makeUser);
    const tester = database({ me: { state: "in", admin: false } });
    await expect(
      access({ u: "tester", op: "agent_set_password", input: { email, password }, db: tester.db })
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(makeUser).not.toHaveBeenCalled();
    expect(tester.calls.map((call) => call.op)).toEqual(["me"]);

    const admin = database({ me: { admin: true }, agent_set_password: { id } });
    for (const input of [{ email }, { email, password: "short" }, { password }, { id, email, password }])
      await expect(access({ u: "admin", op: "agent_set_password", input, db: admin.db })).rejects.toMatchObject({
        code: "validation",
      });
    expect(makeUser).not.toHaveBeenCalled();
    admin.calls.length = 0;
    const made = await access({ u: "admin", op: "agent_set_password", input: { email, password, hash: "mine" }, db: admin.db });
    const changed = await access({ u: "admin", op: "agent_set_password", input: { id, password }, db: admin.db });
    const [, first, , second] = admin.calls;
    expect(first.a).toEqual({ id, isNew: true, hash: expect.stringMatching(/^scrypt\$/) });
    expect(second.a).toEqual({ id, hash: expect.stringMatching(/^scrypt\$/) });
    expect(first.a.hash).not.toBe(second.a.hash);
    expect(JSON.stringify([admin.calls, made, changed]).includes(password)).toBe(false);
  });

  test("a hash fits its own password only, and an unknown account is always false", async () => {
    const password = newPassword();
    const hash = await hashPassword(password);
    // The shape that SQL insists on.
    expect(hash).toMatch(/^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(await samePassword(password, hash)).toBe(true);
    expect(await samePassword(newPassword(), hash)).toBe(false);
    expect(await samePassword(password, null)).toBe(false);
    expect(await samePassword(password, "")).toBe(false);
  });
});

describe("tries", () => {
  test("are counted for the email and the address, and neither is written down", async () => {
    const { db, calls } = database({ attempt: { ok: true } });
    expect(await allowed("code", email, "192.0.2.1", db)).toBe(true);
    await allowed("code", email, "192.0.2.2", db);
    const [[mail, first], [again, second]] = calls.map(({ a }) => (a.keys as { key: string }[]).map((k) => k.key));
    expect(mail).toBe(again);
    expect(first).not.toBe(second);
    expect(calls[0]).toMatchObject({ u: SERVER, a: { bucket: "code", windowMs: limits.code.windowMs } });
    expect(JSON.stringify(calls)).not.toMatch(/robot|192\.0\.2/);
    expect(await allowed("code", email, "x", database({ attempt: { ok: false } }).db)).toBe(false);
    await expect(allowed("code", email, "x", database({}).db)).rejects.toThrow();
  });
  test("use the address our own front server added, not one the visitor wrote", () => {
    expect(visitorAddress(new Headers({ "x-forwarded-for": "1.1.1.1, 192.0.2.9" }))).toBe("192.0.2.9");
    expect(visitorAddress(new Headers({ "x-real-ip": "192.0.2.8" }))).toBe("192.0.2.8");
    expect(visitorAddress(new Headers())).toBe("unknown");
  });
});

describe("the door", () => {
  test("someone without an account gets the sign-up page, someone who waits gets the waiting screen", async () => {
    const at = async (who: BetaIdentity, method = "GET", headers = {}) =>
      betaProxy(request("/sign-up", method, headers), async () => who);
    expect((await at(null)).headers.get("x-middleware-next")).toBe("1");
    expect((await at(null)).headers.get("cache-control")).toContain("no-store");
    for (const status of ["pending", "revoked"])
      expect(new URL((await at(identity(status))).headers.get("location") ?? "").pathname).toBe("/sign-in");
    expect((await at(identity("approved"))).status).toBe(404);
    expect((await at(null, "POST")).status).toBe(404);
    expect((await at(null, "POST", { "next-action": "x" })).headers.get("x-middleware-next")).toBe("1");
    expect((await betaProxy(request("/sign-up/more"), async () => null)).status).toBe(307);
  });

  test("the access address opens for approved and waiting sessions, by POST only", async () => {
    const at = async (who: BetaIdentity, method = "POST") => betaProxy(request("/api/flow/access", method), async () => who);
    for (const status of ["approved", "pending"])
      expect(new URL((await at(identity(status))).headers.get("x-middleware-rewrite") ?? "").pathname).toBe(ACCESS_ROUTE);
    for (const who of [null, identity("revoked"), identity("approved", { is_active: false })])
      expect((await at(who)).status).toBe(403);
    expect((await at(identity("approved"), "GET")).status).toBe(404);
    // Next may send the rewritten request through the proxy again. The same people pass, and nobody else.
    const again = (who: BetaIdentity, method = "POST") => betaProxy(request(ACCESS_ROUTE, method), async () => who);
    for (const status of ["approved", "pending"])
      expect((await again(identity(status))).headers.get("x-middleware-next")).toBe("1");
    for (const who of [null, identity("revoked")]) expect((await again(who)).status).toBe(403);
    expect((await again(identity("approved"), "GET")).status).toBe(404);
  });

  test("the approvals screen is 404 unless the database says admin", async () => {
    expect(betaScreens.has("approvals")).toBe(false);
    expect(betaRoute("/admin/approvals")).not.toBeNull();
    for (const [answer, status] of [
      [Response.json({ state: "in", admin: true }), 200],
      [Response.json({ state: "in", admin: false }), 404],
      [Response.json({}, { status: 500 }), 404],
    ] as const) {
      const seen = insforge(() => answer);
      expect((await betaProxy(request("/admin/approvals"), async () => identity("approved"))).status).toBe(status);
      expect(seen[0].body).toMatchObject({ u: id, op: "me" });
    }
    const asked = database({ me: { admin: true } });
    expect(await isAccessAdmin(agent, asked.db)).toBe(false);
    expect(asked.calls).toEqual([]);
  });

  test("an agent account needs the session its password opened. Nobody else costs a question", async () => {
    const cookie = randomBytes(32).toString("base64url");
    const claims = { exp: 2000, jti: crypto.randomUUID() };
    const token = `e30.${Buffer.from(JSON.stringify({ sub: id, role: "authenticated", ...claims })).toString("base64url")}.signature`;
    const visit = { id, targets: [] };
    const tell = mock(async () => {});
    const read = (who: BetaIdentity, answers: Record<string, Input>, sent = true) => {
      const { db, calls } = database(answers);
      const asked = request("/today", "GET", {
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0 Safari/537.36",
        ...(sent && { cookie: `${AGENT_COOKIE}=${cookie}; insforge_access_token=${token}` }),
      });
      return readBetaIdentity(asked, async () => who, db, tell).then((out) => ({ out, calls }));
    };
    const person = identity("approved");
    expect(await read(person, {})).toEqual({ out: person, calls: [] });
    expect(await read(null, {})).toEqual({ out: null, calls: [] });
    expect(await read(agent, { agent_seen: { ok: true } }, false)).toEqual({ out: null, calls: [] });
    for (const answer of [{ ok: false }, {}]) expect((await read(agent, { agent_seen: answer })).out).toBeNull();
    const { out, calls } = await read(agent, { agent_seen: { ok: true } });
    expect(out).toBe(agent);
    expect(calls).toEqual([
      { name: "flow_access", u: SERVER, op: "agent_seen", a: { id, session: sessionHash(cookie), device: "Chrome on Linux", token: claims } },
    ]);
    // What makes this token itself, and never the token.
    expect(JSON.stringify(calls)).not.toContain(token);
    expect(tell).not.toHaveBeenCalled();
    await read(agent, { agent_seen: { ok: true, visit } });
    expect(tell).toHaveBeenCalledTimes(1);
    const broken = async () => Promise.reject(Error("down"));
    expect(await readBetaIdentity(request("/today", "GET", { cookie: `${AGENT_COOKIE}=x` }), async () => agent, broken)).toBeNull();
  });

  test("a person who waits hears that, and nothing else answers them", async () => {
    const seen = insforge((path) =>
      path === "/api/auth/sessions/current"
        ? Response.json({ user: { id, email, emailVerified: true } })
        : Response.json(identity("pending")?.gate)
    );
    const own = { "content-type": "application/json", "x-tempo-session": "1", cookie: "insforge_access_token=x" };
    const ask = async (body: string, headers: Record<string, string> = own) => {
      const response = await POST(request(ACCESS_ROUTE, "POST", headers, body));
      return [response.status, await response.json()];
    };
    expect(await ask('{"op":"me"}')).toEqual([200, { state: "waiting", admin: false }]);
    for (const body of ['{"op":"admin_list"}', '{"op":"proposals.list"}', '{"op":"proposals.accept"}', "[]", "no", ""])
      expect(await ask(body)).toEqual([403, { error: "approval" }]);
    expect((await ask('{"op":"me"}', { ...own, "x-tempo-session": "" }))[0]).toBe(403);
    expect((await ask('{"op":"me"}', { ...own, "sec-fetch-site": "cross-site" }))[0]).toBe(403);
    expect(seen.some(({ path }) => path.includes("/rpc/"))).toBe(false);
  });

  test("pre-approval is asked for a verified, waiting account only, and a failure leaves it waiting", async () => {
    const { db, calls } = database({});
    for (const status of ["approved", "revoked"]) await admitPreapproved(identity(status), db);
    await admitPreapproved(null, db);
    await admitPreapproved({ user: { id, email, emailVerified: false }, gate: identity("pending")?.gate ?? null }, db);
    expect(calls).toEqual([]);
    await admitPreapproved(identity("pending"), db);
    // The id only. SQL reads the verified email itself.
    expect(calls).toEqual([{ name: "flow_access", u: SERVER, op: "admit", a: { id } }]);
    expect(await admitPreapproved(identity("pending"), async () => Promise.reject(Error("down")))).toBeUndefined();
  });
});

// The actions need Next's own request, so they run in their own process with a stand-in for it.
test("a code is never checked, and none is sent, unless the try was counted", async () => {
  if (process.env.TEMPO_ACCESS_ACTIONS !== "1") {
    const child = Bun.spawn([process.execPath, "test", import.meta.path, "-t", "unless the try was counted"], {
      env: {
        PATH: process.env.PATH,
        TEMPO_ACCESS_ACTIONS: "1",
        TEMPO_SURFACE: "invite-beta",
        BETA_ALLOWLIST_EMAILS: "listed@example.invalid",
        NEXT_PUBLIC_DATA_BACKEND: "insforge",
        NEXT_PUBLIC_INSFORGE_URL: "https://insforge.example.invalid",
        NEXT_PUBLIC_INSFORGE_ANON_KEY: crypto.randomUUID(),
        INSFORGE_API_KEY: crypto.randomUUID(),
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const output = await new Response(child.stderr).text();
    if (await child.exited) throw new Error(output);
    expect(output).toContain("0 fail");
    return;
  }
  const store = new Map<string, string>();
  mock.module("next/headers", () => ({
    cookies: async () => ({
      get: (name: string) => (store.has(name) ? { name, value: store.get(name) } : undefined),
      set: (name: string, value: string) => void store.set(name, value),
    }),
    headers: async () => new Headers({ "x-forwarded-for": "192.0.2.1" }),
  }));
  const { requestInsforgeOtp, verifyInsforgeOtp } = await import("../../apps/web/app/sign-in/insforge-actions");
  const counts: [string, () => Response, string][] = [
    ["an error", () => Response.json({}, { status: 500 }), "unavailable"],
    ["no permission", () => Response.json({}, { status: 401 }), "unavailable"],
    ["an answer without a yes or a no", () => Response.json({}), "unavailable"],
    ["no answer", () => { throw Error("down"); }, "unavailable"],
    ["too many", () => Response.json({ ok: false }), "limited"],
  ];
  for (const [what, count, status] of counts) {
    const seen = insforge((path) => (path.includes("/rpc/") ? count() : Response.json({ user: { id, email, emailVerified: true }, accessToken: "x" })));
    expect(await verifyInsforgeOtp(email, "123456"), what).toEqual({ status } as never);
    expect(await requestInsforgeOtp(email), what).toEqual({ status } as never);
    expect(seen.filter(({ path }) => path.startsWith("/api/auth/")), what).toEqual([]);
  }
  expect(store.size).toBe(0);
  const seen = insforge((path) => Response.json(path.includes("/rpc/") ? { ok: true } : { user: { id, email, emailVerified: true }, accessToken: "x", refreshToken: "y" }));
  expect(await verifyInsforgeOtp(email, "123456")).toEqual({ status: "verified" });
  expect(seen[0].path).toContain("/rpc/");

  // An ordinary sign-out ends the agent's session in the database first, also when InsForge does not answer.
  const { signOutInsforge } = await import("../../apps/web/app/sign-in/insforge-actions");
  store.set(AGENT_COOKIE, "the-session");
  const left = insforge((path) => Response.json({ ok: true }, { status: path.includes("/rpc/") ? 200 : 503 }));
  await signOutInsforge();
  expect(left.map(({ path }) => path)).toEqual([expect.stringContaining("/rpc/flow_access"), "/api/auth/logout"]);
  expect(left[0].body).toEqual({ u: SERVER, op: "agent_leave", a: { session: sessionHash("the-session") } });
  expect([...store.values()].filter(Boolean)).toEqual([]);
  // When the database cannot do it, nobody is told that they are out. Everything stays, so they can try again.
  store.set(AGENT_COOKIE, "the-session").set("insforge_access_token", "x");
  insforge(() => Response.json({}, { status: 500 }));
  await expect(signOutInsforge()).rejects.toThrow();
  expect([store.get(AGENT_COOKIE), store.get("insforge_access_token")]).toEqual(["the-session", "x"]);
  // Everyone else signs out as before, without that question.
  store.delete(AGENT_COOKIE);
  const others = insforge(() => Response.json({}, { status: 500 }));
  await signOutInsforge();
  expect(others.some(({ path }) => path.includes("/rpc/"))).toBe(false);
});

describe("the agent account signs in", () => {
  async function attempt(change: {
    password?: unknown;
    answers?: Record<string, Input>;
    user?: string;
    email?: unknown;
  } = {}) {
    const password = newPassword();
    const visit = { id, targets: [] };
    const { db, calls } = database({
      attempt: { ok: true },
      agent_login: { id, hash: await hashPassword(password) },
      agent_open: { ok: true, visit },
      ...change.answers,
    });
    const set = mock((..._: unknown[]) => {});
    const sent: Input[] = [];
    const signOut = mock(async () => ({ error: null }));
    const create = (() => ({
      signInWithPassword: async (body: Input) => {
        sent.push(body);
        return { data: { user: { id: change.user ?? id } }, error: null };
      },
      signOut,
    })) as unknown as NonNullable<Parameters<typeof signInAgentAccount>[4]>;
    const tell = mock(async () => {});
    const out = await signInAgentAccount(
      change.email ?? " Robot@Example.Invalid ",
      "password" in change ? change.password : password,
      { address: "192.0.2.1", device: "Chrome on Linux", cookies: { get: () => undefined, set } as never },
      db,
      create,
      tell
    );
    return { out, calls, set, sent, signOut, tell, password };
  }

  test("with the right password: one session, one alert, and InsForge never sees the password", async () => {
    const { out, calls, set, sent, tell, password } = await attempt();
    expect(out).toEqual({ status: "signed-in" });
    expect(calls.map((call) => call.op)).toEqual(["attempt", "agent_login", "agent_open"]);
    const [[name, value, options]] = set.mock.calls as [string, string, object][];
    expect([name, options]).toEqual([AGENT_COOKIE, expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax" })]);
    expect(calls[2].a).toMatchObject({ id, session: sessionHash(value), device: "Chrome on Linux" });
    expect(tell).toHaveBeenCalledTimes(1);
    expect(sent[0].email).toBe(email);
    expect(JSON.stringify([calls, sent, set.mock.calls, out]).includes(password)).toBe(false);
  });

  test("a wrong password, a person's account and an unknown email get the same answer, and InsForge is not asked", async () => {
    for (const change of [
      { password: newPassword() },
      { answers: { agent_login: {} } },
      { password: "" },
      { password: "x".repeat(201) },
      { password: 7 },
      { email: "no" },
    ]) {
      const { out, sent, set, tell } = await attempt(change);
      expect(out).toEqual({ status: "invalid" });
      expect([sent.length, set.mock.calls.length, tell.mock.calls.length]).toEqual([0, 0, 0]);
    }
  });

  test("too many tries stop before the password is looked at", async () => {
    const { out, calls } = await attempt({ answers: { attempt: { ok: false } } });
    expect(out).toEqual({ status: "limited" });
    expect(calls.map((call) => call.op)).toEqual(["attempt"]);
    expect((await attempt({ answers: { attempt: {} } })).out).toEqual({ status: "unavailable" });
  });

  test("when Tempo does not open the session, InsForge's is closed again", async () => {
    for (const change of [{ answers: { agent_open: { ok: false } } }, { user: "someone-else" }]) {
      const { out, set, signOut } = await attempt(change);
      expect(out).toEqual({ status: "unavailable" });
      expect(signOut).toHaveBeenCalledTimes(1);
      expect(set).not.toHaveBeenCalled();
    }
  });

  test("a new account is made with the server's own secret, and a taken email is refused", async () => {
    const user = { id, email, emailVerified: true };
    const seen = insforge((path) => Response.json(path.endsWith("/sessions") ? { user, accessToken: "x" } : {}));
    expect(await makeAgentUser(email)).toBe(id);
    expect(seen.map(({ path }) => path)).toEqual(["/api/auth/users", "/api/auth/sessions", "/api/auth/logout"]);
    expect(seen[0].body).toMatchObject({ email, autoConfirm: true });
    expect(seen[1].body.password).toBe(seen[0].body.password);
    insforge((path) => Response.json({}, { status: path.endsWith("/users") ? 409 : 401 }));
    await expect(makeAgentUser(email)).rejects.toMatchObject({ code: "conflict" });
    insforge(() => Response.json({}, { status: 503 }));
    await expect(makeAgentUser(email)).rejects.toMatchObject({ code: "unavailable" });
    insforge((path) => Response.json(path.endsWith("/sessions") ? { user: { ...user, emailVerified: false } } : {}));
    await expect(makeAgentUser(email)).rejects.toMatchObject({ code: "unavailable" });
  });

  test("every admin browser is told once, and one that is gone is dropped", async () => {
    const target = (n: number) => ({ id: String(n), endpoint: `https://fcm.googleapis.com/${n}`, keys: { p256dh: "x", auth: "x" } });
    const push = mock(async (to: { id: string }) => (to.id === "2" ? ("gone" as const) : ("sent" as const)));
    const { db, calls } = database({});
    await tellAdmins({ id, targets: [target(1), target(2)] }, db, push);
    expect(push.mock.calls.map(([to, item]: unknown[]) => [(to as { id: string }).id, item])).toEqual([
      ["1", { id, kind: "job" }],
      ["2", { id, kind: "job" }],
    ]);
    expect(calls).toEqual([{ name: "flow_reach", u: SERVER, op: "gone", a: { ids: ["2"] } }]);
    expect(await tellAdmins({ id, targets: [target(1)] }, db, async () => Promise.reject(Error("x")))).toBeUndefined();
  });

  test("a device is a few words", () => {
    expect(deviceName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Chrome/140 Cursor/2.1 Safari/537")).toBe("Cursor on Mac");
    expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19 Safari/604")).toBe("Safari on iPhone");
    expect(deviceName("curl/8.5.0")).toBe("curl");
    expect(deviceName(null)).toBe("Unknown device");
    expect(deviceName("<script>")).toBe("Unknown program");
  });
});

describe("money is set aside before a call", () => {
  const model = "deepseek-ai/DeepSeek-V4.1-Flash-1214";
  const input: ChatInput = { userId: id, model, intensity: "fast", messages: [{ role: "user", content: "hi" }] };
  const live = (send: (url: string) => Promise<Response>, env: Record<string, string> = {}) => ({
    env: { DEEPINFRA_API_KEY: crypto.randomUUID(), ...env },
    fetch: send as never,
    sleep: async () => {},
  });
  const usage = (prompt_tokens: number, completion_tokens: number) => async () =>
    Response.json({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens, completion_tokens } });
  const answer = usage(500, 500);
  /** Holds both limits as SQL does: spent, set aside, and the real cost in its place. */
  function books({ site = 0, account = 0, limit = 5 } = {}) {
    const state = { site, account, holds: new Map<string, number>(), rows: [] as number[] };
    const held = () => [...state.holds.values()].reduce((a, b) => a + b, 0);
    const ledger: Ledger = {
      spentToday: async () => state.site,
      reserve: async (_who, usd, { cap }) => {
        // A little room for the way computers add.
        if (state.site + held() + usd > cap + 1e-9 || state.account + held() + usd > limit + 1e-9) return { ok: false, hold: null };
        const hold = crypto.randomUUID();
        state.holds.set(hold, usd);
        return { ok: true, hold };
      },
      release: async (hold) => void state.holds.delete(hold),
      record: async (row, extra) => {
        if (extra?.hold) state.holds.delete(extra.hold);
        state.site += row.costUsd;
        state.account += row.costUsd;
        state.rows.push(row.costUsd);
      },
    };
    return { state, ledger, held };
  }
  const refusedBy = (work: Promise<unknown>) => expect(work).rejects.toBeInstanceOf(BudgetError);

  test("as much as the call can cost: a token for each byte that is sent, and the whole answer", async () => {
    let sent = "";
    const long = { ...input, messages: [{ role: "user" as const, content: "猫x".repeat(1000) }] };
    const estimate = estimateUsd(long, model);
    const { ledger } = books();
    const deps = live(answer);
    await chatWithBudget(long, { ledger, deps: { ...deps, fetch: (async (_: string, init: RequestInit) => ((sent = String(init.body)), answer())) as never } });
    const bytes = Buffer.byteLength(sent);
    expect(bytes).toBeGreaterThan(4000);
    // The checked input and output rates per thousand, rounded up.
    expect(estimate).toBeGreaterThanOrEqual((bytes * 0.0002 + 1800 * 0.0006) / 1000);
    expect(estimate).toBeLessThan((bytes * 0.0002 + 1800 * 0.0006) / 1000 + 0.0002);
  });

  test("the day never ends above either limit, whatever the prompt turns out to cost", async () => {
    const long = { ...input, messages: [{ role: "user" as const, content: "x".repeat(16000) }] };
    const most = estimateUsd(long, model);
    // The provider counts a token for every byte, and uses all the room for its answer.
    const greedy = mock(usage(16100, 1800));
    for (const limited of ["site", "account"] as const) {
      for (const [spent, calls] of [[5 - most - 0.0001, 1], [5 - most, 1], [5 - most + 0.0001, 0], [4.996, 0], [4.9974, 0]] as const) {
        greedy.mockClear();
        const { ledger, state } = books({ [limited]: spent });
        const work = chatWithBudget(long, { ledger, deps: live(greedy) });
        if (calls) await work;
        else await refusedBy(work);
        expect(greedy, `${limited} ${spent}`).toHaveBeenCalledTimes(calls);
        expect(state[limited]).toBeLessThanOrEqual(5);
      }
      // Two at one moment, and room for one.
      greedy.mockClear();
      const { ledger, state, held } = books({ [limited]: 5 - most });
      const out = await Promise.allSettled([1, 2].map(() => chatWithBudget(long, { ledger, deps: live(greedy) })));
      expect(out.map((one) => one.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(out.find((one) => one.status === "rejected")).toMatchObject({ reason: expect.any(BudgetError) });
      expect(greedy).toHaveBeenCalledTimes(1);
      expect(state[limited]).toBeLessThanOrEqual(5);
      expect(held()).toBe(0);
    }
  });

  test("the real cost is charged and the rest is free again. Without a count, all of it is charged", async () => {
    const one = books();
    await chatWithBudget(input, { ledger: one.ledger, deps: live(answer) });
    expect([one.state.rows, one.held()]).toEqual([[0.0004], 0]);
    const none = books();
    await chatWithBudget(input, {
      ledger: none.ledger,
      deps: live(async () => Response.json({ choices: [{ message: { content: "ok" } }] })),
    });
    expect(none.state.rows).toEqual([estimateUsd(input, model)]);
  });

  test("every time it is sent counts. What the provider refused is free, what it may have answered is not", async () => {
    const most = estimateUsd(input, model);
    const outcome = async (replies: (() => Promise<Response>)[], env = {}, start = {}) => {
      const { ledger, held, state } = books(start);
      const send = mock(async () => (replies.shift() ?? answer)());
      const result = await chatWithBudget(input, { ledger, deps: live(send, env) }).then(() => "ok", (e) => (e instanceof BudgetError ? "budget" : "error"));
      return { result, sent: send.mock.calls.length, held: Number(held().toFixed(4)), rows: state.rows };
    };
    const status = (code: number) => async () => new Response("no", { status: code });
    const lost = (code?: string) => async () => Promise.reject(Object.assign(new TypeError("fetch failed"), code && { cause: { code } }));
    const two = { TOGETHER_API_KEY: crypto.randomUUID() };
    expect(await outcome([status(400)])).toEqual({ result: "error", sent: 1, held: 0, rows: [] });
    expect(await outcome([status(503)])).toEqual({ result: "ok", sent: 2, held: 0, rows: [0.0004] });
    expect(await outcome([lost("ECONNREFUSED")])).toEqual({ result: "error", sent: 1, held: 0, rows: [] });
    expect(await outcome([lost()])).toEqual({ result: "error", sent: 1, held: most, rows: [] });
    // The first provider may have answered into nowhere. The second one needs money of its own.
    expect(await outcome([lost()], two)).toEqual({ result: "ok", sent: 2, held: most, rows: [0.0004] });
    expect(await outcome([lost()], two, { site: 5 - most })).toEqual({ result: "budget", sent: 1, held: most, rows: [] });
    expect(await outcome([async () => new Response("not json")])).toEqual({ result: "error", sent: 1, held: most, rows: [] });
  });

  test("the database decides on both limits in one question, and a refusal or a strange answer is a no", async () => {
    const session = sessionHash("a");
    const { db, calls } = database({ reserve: { ok: true, hold: id }, record: { ok: true } });
    await chatWithBudget(input, { ledger: rpcLedger(db, async () => session), deps: live(answer, { TEMPO_AI_DAILY_BUDGET_USD: "3" }) });
    expect(calls.map(({ op, a }) => [op, a.session, a.hold, a.cap, a.app])).toEqual([
      // The visit that asked pays: its session goes with the money set aside.
      ["reserve", session, undefined, 3, "tempo"],
      ["record", undefined, id, undefined, "tempo"],
    ]);
    calls.length = 0;
    // Work in the background, and everyone else.
    await chatWithBudget(input, { ledger: rpcLedger(db), deps: live(answer) });
    expect(calls.every(({ a }) => !("session" in a))).toBe(true);
    for (const reply of [{}, { ok: false }, { ok: "true", hold: id }, { ok: true }]) {
      const send = mock(answer);
      await refusedBy(chatWithBudget(input, { ledger: rpcLedger(database({ reserve: reply }).db), deps: live(send) }));
      expect(send).not.toHaveBeenCalled();
    }
    // A database that does not answer is not a used-up budget, and still nothing is sent.
    const down = mock(answer);
    const both = { TOGETHER_API_KEY: crypto.randomUUID() };
    const work = chatWithBudget(input, { ledger: rpcLedger(async () => Promise.reject(Error("down"))), deps: live(down, both) });
    await expect(work).rejects.toThrow("down");
    expect(down).not.toHaveBeenCalled();
  });

  test("holds with the fake model too, in one question before the answer", async () => {
    const fake = { env: { AI_PROVIDER: "fake" }, fetch: answer as never, sleep: async () => {} };
    const ok = database({ record: { ok: true } });
    expect((await chatWithBudget(input, { ledger: rpcLedger(ok.db), deps: fake })).provider).toBe("fake");
    expect(ok.calls).toHaveLength(1);
    expect(ok.calls[0]).toMatchObject({ op: "record", a: { cost_usd: 0, estimate: estimateUsd(input, "practice") } });
    const full = database({ record: { ok: false } });
    let asked = 0;
    const watched = { ...input, get messages() { return asked++, input.messages; } };
    await refusedBy(chatWithBudget(watched, { ledger: rpcLedger(full.db), deps: fake }));
    // Read for the estimate and the row only. The fake model reads them again to answer.
    const refused = asked;
    asked = 0;
    await chatWithBudget(watched, { ledger: rpcLedger(ok.db), deps: fake });
    expect(asked).toBeGreaterThan(refused);
    expect(full.calls).toHaveLength(1);
  });
});

describe("the screen", () => {
  const view = (isAdmin: boolean, mock = false) =>
    ({ mock, account: { access: { isAdmin } }, cal: calendar("UTC"), run: () => {}, go: () => {} }) as unknown as View;
  const draw = (node: ReactNode, value = view(true)) =>
    renderToStaticMarkup(createElement(Context.Provider, { value }, node)).replaceAll("<!-- -->", "");
  const change = async () => true;
  const at = Date.UTC(2026, 11, 24, 10, 5);

  test("is for the admin only", () => {
    for (const value of [view(false), view(true, true)]) {
      expect(draw(createElement(Access), value)).toContain("This item is unavailable.");
      expect(draw(createElement(AccessLink), value) + draw(createElement(AgentAlerts), value)).toBe("");
    }
    expect(draw(createElement(Access))).toContain("Loading");
    expect(draw(createElement(AccessLink))).toContain("Approvals and agent account");
  });

  test("a line says in words where someone stands, and offers what is left to do", () => {
    const line = (state: "waiting" | "approved" | "declined", personId: string | null) =>
      draw(createElement(PersonLine, { person: { id: personId, email, from: personId ? "account" : "list", state, verified: !!personId, at }, busy: false, change }));
    const unproven = { id, email, from: "account" as const, state: "approved" as const, verified: false, at };
    expect(draw(createElement(PersonLine, { person: unproven, busy: false, change }))).toContain("Approved. Gets in once the email and the age statement are there");
    expect(line("waiting", id)).toMatch(/Waiting · Signed up .*24 Dec, 10:05.*Approve .*Decline /s);
    expect(line("approved", null)).toMatch(/Approved\. Gets in at sign-up · Joined the list/);
    expect(line("approved", null)).toContain("Remove address");
    expect(line("waiting", id)).not.toContain("Remove address");
    expect(line("approved", id)).not.toContain(">Approve<");
    expect(line("declined", id)).not.toContain(">Decline<");
  });

  test("agent password fields distinguish signing in from setting a new password", async () => {
    const { AgentSignIn } = await import("../../apps/web/components/auth/AgentSignIn");
    const password = (form: ReactNode) => draw(form).match(/<input\b[^>]*\btype="password"[^>]*>/i)?.[0];
    const agent = { id, email, on: true, signedIn: false, limitUsd: 5, spentTodayUsd: 0, backgroundUsd: 0, seenAt: null };
    expect(password(createElement(AgentSignIn, { disabled: false, onBack: () => {} }))).toMatch(/autocomplete="current-password"/i);
    expect(password(createElement(AgentCard, { agent, busy: false, change }))).toMatch(/autocomplete="new-password"/i);
  });

  test("the agent card and its visits show state, time, device and money. The password has no value", () => {
    const card = (on: boolean, signedIn: boolean) =>
      draw(createElement(AgentCard, { agent: { id, email, on, signedIn, limitUsd: 5, spentTodayUsd: 0.0016, backgroundUsd: 0.001, seenAt: at }, busy: false, change }));
    expect(card(true, true)).toContain("On. Signed in. $0.0016 of $5.00 used today, $0.0010 of it by jobs in the background. Last used 24 Dec, 10:05.");
    expect(card(false, false)).toContain("Off. Nobody can sign in to it.");
    expect(card(true, true)).toMatch(/<input[^>]*type="password"/);
    expect(card(true, true)).not.toMatch(/type="password"[^>]*value=/);
    const visit = { id, agentId: id, email, kind: "sign-in" as const, device: "Chrome on Linux", startedAt: at, seenAt: at, spentTodayUsd: 0, costUsd: 0.02 };
    expect(draw(createElement(VisitLine, { visit }))).toMatch(/Agent account signed in.*24 Dec, 10:05.*Chrome on Linux · \$0\.02 spent/s);
    expect([0, 0.0016, 0.01, 5].map(dollars)).toEqual(["$0.00", "$0.0016", "$0.01", "$5.00"]);
  });

  test("uses the shared parts and tokens only", () => {
    const root = join(import.meta.dir, "../../apps/web/components/flow");
    expect(readFileSync(join(root, "Access.tsx"), "utf8")).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|<button|<input|<textarea/);
    expect(readFileSync(join(root, "areas/access.css"), "utf8")).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|animation/);
  });
});
