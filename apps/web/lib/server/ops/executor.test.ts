// A connection whose key is refused has to say so, else the person sees "connected" and nothing works. All values are invented.
import { expect, test } from "bun:test";
import { encryptSecret, loadConnectionsKey, secretAad } from "@/convex/lib/connections/crypto";
import { connect, owner } from "./connect";
import { agents } from "./agents";
import { executor } from "./executor";

const env = {
  EXECUTOR_MCP_URL: "https://executor.example.com/mcp",
  SITE_URL: "https://tempo.example.com",
  TEMPO_EXECUTOR_ENABLED: "true",
  TEMPO_CRON_SECRET: crypto.randomUUID(),
  TEMPO_CONNECTIONS_KEY: Buffer.alloc(32, 7).toString("base64"),
  TEMPO_AGENT_TOOLS: JSON.stringify([{ path: "tools.demo.run", field: "text", readOnly: true }]),
};
async function setup(expired: boolean, answer: (url: string) => Response | Promise<Response>) {
  const key = await loadConnectionsKey(env);
  if (!key) throw Error("no key");
  const grant = {
    resource: env.EXECUTOR_MCP_URL,
    redirect: "https://tempo.example.com/api/connect/callback",
    client: { clientId: "c", tokenEndpointAuthMethod: "none" },
    meta: { issuer: "https://auth.example.com", tokenEndpoint: "https://auth.example.com/token", revocationEndpoint: "https://auth.example.com/end" },
    tokens: { accessToken: "old", refreshToken: "again" },
    expires: Date.now() + (expired ? -1000 : 3_600_000),
  };
  const sealed = await encryptSecret(key, JSON.stringify(grant), secretAad("u", "grant"));
  const ops: string[] = [];
  const db = async (name: string, { op, a }: Record<string, unknown>) => {
    if (name === "executor_cleanup") return {};
    ops.push(name === "connect_job" ? `job ${op} ${(a as { state?: string }).state ?? ""}`.trim() : String(op));
    if (op === "read") return { id: "connection", sealed };
    if (op === "claim") return { version: 2, path: "tools.demo.run", input: { text: "x" } };
    return {};
  };
  const pending = (hash: string) => encryptSecret(key, JSON.stringify({ ...grant, verifier: "local" }), secretAad("u", hash));
  return { sealed, pending, ops, db: db as never, provider: { env, send: async (url: string) => answer(url) } as never };
}

test("a refresh that is refused for good marks the connection, a slow network does not", async () => {
  for (const [reply, marked] of [
    [() => Response.json({ error: "invalid_grant" }, { status: 400 }), true],
    [() => Response.json({ error: "invalid_client" }, { status: 401 }), true],
    [() => Response.json({ error: "server_error" }, { status: 503 }), false],
    [() => Promise.reject(new TypeError("network")), false],
  ] as [() => Response | Promise<Response>, boolean][]) {
    const { ops, db, provider } = await setup(true, reply);
    await expect(executor("u", db, provider).use(async () => "done")).rejects.toThrow();
    expect(ops).toEqual(marked ? ["read", "reauth"] : ["read"]);
  }
});
test("a job whose key is refused is kept as unknown, and the connection is marked", async () => {
  const refused = await setup(false, () => new Response("", { status: 401 }));
  await expect(agents("u", { op: "run", task: "t", id: "j", version: 1 }, refused.db, refused.provider)).rejects.toThrow();
  expect(refused.ops).toEqual(["read", "job claim", "job finish unknown", "reauth"]);
  const down = await setup(false, () => new Response("", { status: 500 }));
  await agents("u", { op: "run", task: "t", id: "j", version: 1 }, down.db, down.provider);
  expect(down.ops).toEqual(["read", "job claim", "job finish unknown"]);
});

test("disconnect also ends a renewal that finishes later", async () => {
  const { sealed } = await setup(true, () => { throw Error("local only"); });
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  let connected = true;
  let worked = false;
  let finished = false;
  const events: string[] = [];
  const client = executor("u", async (name, { op, a }) => {
    if (name === "executor_cleanup") {
      if (op === "finish") finished = true;
      return { rows: !connected && !finished ? [{ id: "one", user: "u", sealed }] : [] };
    }
    events.push(String(op));
    if (op === "read" && connected) return { id: "connection", sealed };
    if (op === "read" && (a as { confirm?: boolean }).confirm) return { sealed: null };
    if (op === "disconnect") {
      connected = false;
      return { retired: "one" };
    }
    if (op === "refresh" && connected && (a as { before: unknown }).before === sealed) return {};
    throw Error("Ended");
  }, {
    env,
    async send(url, init) {
      if (url === "https://auth.example.com/token") {
        started.resolve();
        await finish.promise;
        return Response.json({ access_token: "next", refresh_token: "later", token_type: "Bearer" });
      }
      if (url !== "https://auth.example.com/end") throw Error("local only");
      const form = new URLSearchParams(String(init?.body));
      const renewed = ["next", "later"].includes(form.get("token") ?? "");
      events.push((renewed ? "new " : "first ") + form.get("token_type_hint"));
      return new Response(null, { status: 200 });
    },
  });
  const pending = client.use(async () => { worked = true; });
  await started.promise;
  expect(await client.disconnect()).toEqual({ revoked: true });
  finish.resolve();
  await expect(pending).rejects.toThrow("Ended");
  await expect(client.use(async () => { worked = true; })).rejects.toThrow("Ended");
  expect(worked).toBe(false);
  expect(events).toEqual([
    "read", "disconnect", "first refresh_token", "first access_token",
    "refresh", "read", "new refresh_token", "new access_token", "read",
  ]);
});

test("two renewals keep the first saved connection when the other finishes later", async () => {
  for (const late of ["refused", "rotated", "unchanged"]) {
    const { sealed } = await setup(true, () => { throw Error("local only"); });
    let current = sealed;
    let connected = true;
    const started = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const ended: string[] = [];
    let calls = 0;
    const connect = () => executor("u", async (_, { op, a }) => {
      const row = a as { before: string; sealed: string };
      if (op === "read" && connected) return { id: "connection", sealed: current };
      if (op === "reauth") connected = false;
      if (op === "refresh") {
        if (row.before !== current) return { ok: false };
        current = row.sealed;
      }
      return {};
    }, {
      env,
      async send(url, init) {
        if (url.endsWith("/end")) {
          const form = new URLSearchParams(String(init?.body));
          ended.push(form.get("token") ?? "");
          return new Response(null);
        }
        if (!url.endsWith("/token")) throw Error("local only");
        if (++calls === 1) {
          started.resolve();
          await finish.promise;
          if (late === "refused") return Response.json({ error: "invalid_grant" }, { status: 400 });
          return Response.json({ access_token: "unused", refresh_token: late === "rotated" ? "unused-next" : "again", token_type: "Bearer" });
        }
        return Response.json({ access_token: "saved", token_type: "Bearer", expires_in: 3600 });
      },
    });
    const slow = connect().use(async () => "late");
    await started.promise;
    expect(await connect().use(async () => "first")).toBe("first");
    finish.resolve();
    await expect(slow).rejects.toThrow();
    expect(connected).toBe(true);
    expect(await connect().use(async () => "still connected")).toBe("still connected");
    expect(calls).toBe(2);
    expect(ended).toEqual(late === "refused" ? [] : late === "rotated" ? ["unused-next", "unused"] : ["unused"]);
  }
});

test("a callback returns unused grants promptly and leaves the saved connection alone", async () => {
  for (const outcome of ["listing failed", "disconnected", "saved", "lost", "unknown", "replace"]) {
    const { pending, sealed } = await setup(false, () => { throw Error("local only"); });
    const operations: string[] = [], ended: string[] = [];
    let staged: unknown;
    let written: unknown;
    const returned: string[] = [];
    const client = executor("u", async (name, { op, a }) => {
      if (name === "executor_cleanup" && op === "stage") {
        operations.push("stage");
        staged = (a as { sealed: string }).sealed;
        return {};
      }
      if (name === "executor_cleanup") return { rows: op === "claim" && outcome === "replace"
        ? [{ id: "old", user: "u", sealed, current: written }] : [] };
      if (op === "commit") written = (a as { sealed: string }).sealed;
      operations.push(String(op));
      if (op === "consume") return { pending: await pending((a as { hash: string }).hash) };
      if (op === "commit" && outcome === "replace") return { retired: "old" };
      if (op === "commit" && ["disconnected","lost","unknown"].includes(outcome)) throw Error("Disconnected");
      if (op === "read") {
        if (outcome === "unknown") throw Error("Offline");
        return { sealed: outcome === "lost" ? written : null };
      }
      return {};
    }, {
      env,
      async send(url, init) {
        if (url.endsWith("/token")) return Response.json({ access_token: "new", refresh_token: "next", token_type: "Bearer" });
        if (url.endsWith("/end")) {
          const form = new URLSearchParams(String(init?.body));
          returned.push(form.get("token") ?? "");
          ended.push(form.get("token_type_hint") ?? "");
          if (outcome === "listing failed")
            return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(Error("Stopped"))));
          throw Error("Offline");
        }
        if (url !== env.EXECUTOR_MCP_URL) throw Error("local only");
        const { method, id } = JSON.parse(String(init?.body));
        if (method === "notifications/initialized") return new Response(null, { status: 202 });
        const tools = outcome === "listing failed" ? [] : [{ name: "search", inputSchema: {} }];
        return Response.json({ jsonrpc: "2.0", id, result: method === "initialize" ? {} : { tools } });
      },
    });
    const start = performance.now();
    const result = client.callback(new URLSearchParams({ state: "local", code: "demo" }));
    if (["saved","lost","replace"].includes(outcome)) await result;
    else await expect(result).rejects.toThrow(outcome === "listing failed" ? "No Executor catalog" : "Disconnected");
    expect(performance.now() - start).toBeLessThan(2500);
    expect(typeof staged).toBe("string");
    if (outcome !== "listing failed") expect(staged === written).toBe(true);
    expect(operations).toEqual(outcome === "listing failed" ? ["consume","stage"] :
      ["lost","unknown","disconnected"].includes(outcome) ? ["consume","stage","commit","read"] : ["consume","stage","commit"]);
    if (outcome === "replace") expect(returned).toEqual(["again", "old"]);
    expect(ended).toEqual(["saved","lost","unknown"].includes(outcome) ? [] : ["refresh_token", "access_token"]);
  }
});

test("only a verified owner may disconnect after approval changes", async () => {
  for (const status of ["pending", "revoked", "inactive", "inactive-pending", "deleted", "signed-out", "unverified", "agent"]) {
    for (const [action, op] of [["executor","disconnect"],["executor","start"],["executor","read"],["executor","commit"],["executor","refresh"],
      ["executor","consume"],["executor","reauth"],["executor","client"],["tokens","list"],["agents","run"],["memory","disconnect"],["skills","list"]]) {
      const request = new Request("https://tempo.example.com", {
        method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify({ op, u: "other" }),
      }) as Parameters<typeof connect>[0];
      const calls: unknown[] = [];
      const response = await connect(request, action, async (name, args) => {
        if (name === "connect_executor") calls.push([args.u, args.op]);
        return {};
      }, (req, disconnect) => owner(req, disconnect, async () => status === "signed-out" ? null : ({
        user: { id: "u", email: "u@example.com", emailVerified: status !== "unverified" },
        gate: { user_id: "u", legacy_convex_id: status === "agent" ? "agent:u" : null, is_active: !status.startsWith("inactive"), deleted_at: status === "deleted" ? 1 : null,
          approval_status: status.endsWith("pending") ? "pending" : "revoked" },
      })), { env: {}, send: async () => { throw Error("local"); } });
      const allowed = ["pending","revoked","inactive"].includes(status) && action === "executor" && op === "disconnect";
      expect(response.status).toBe(allowed ? 200 : 403);
      expect(calls).toEqual(allowed ? [["u", "disconnect"]] : []);
    }
  }
});

test("retirement waits for a key and retries offline work with the switch off", async () => {
  const { sealed } = await setup(false, () => new Response(null));
  const finished: unknown[] = [];
  let calls = 0;
  for (const mode of ["missing","offline","ready"]) {
    const client = executor("u", async (name, { op, a }) => {
      if (name === "connect_executor") return { retired: "one" };
      if (op === "finish") finished.push(a);
      return { rows: [{ id: "one", user: "u", sealed }] };
    }, { env: mode === "missing" ? {} : { TEMPO_CONNECTIONS_KEY: env.TEMPO_CONNECTIONS_KEY, TEMPO_EXECUTOR_ENABLED: "false" },
      async send() { calls++; return new Response(null, { status: mode === "offline" ? 503 : 200 }); } });
    expect(await client.disconnect()).toEqual({ revoked: mode === "ready" });
  }
  expect(calls).toBe(4);
  expect(finished).toEqual([{ ids: ["one"] }]);
});

test("a lost refresh response checks the saved grant before returning unused tokens", async () => {
  const { sealed } = await setup(true, () => new Response(null));
  for (const result of ["stored", "different", "unknown"]) {
    let written: unknown;
    let ended = 0;
    const client = executor("u", async (name, { op, a }) => {
      if (name === "executor_cleanup") return {};
      if (op === "refresh") { written = (a as { sealed: string }).sealed; throw Error("lost"); }
      if (written && result === "unknown") throw Error("offline");
      return { id: "connection", sealed: written && result === "stored" ? written : sealed };
    }, { env, async send(url) {
      if (url.endsWith("/end")) { ended++; return new Response(null); }
      return Response.json({ access_token: "unused", token_type: "Bearer" });
    } });
    const run = client.use(async () => "ok");
    if (result === "stored") expect(await run).toBe("ok");
    else await expect(run).rejects.toThrow();
    expect(ended).toBe(result === "different" ? 1 : 0);
  }
});

test("a refusal names exactly the seal the request used, including after renewal", async () => {
  for (const expired of [false, true]) {
    const { sealed } = await setup(expired, () => new Response(null));
    let used = sealed;
    let matched = false;
    const client = executor("u", async (name, { op, a }) => {
      if (name === "executor_cleanup") return {};
      if (op === "read") return { id: "connection", sealed };
      if (op === "refresh") used = (a as { sealed: string }).sealed;
      if (op === "reauth") matched = (a as { before: string }).before === used;
      return {};
    }, { env, async send(url) {
      return url.endsWith("/token") ? Response.json({ access_token: "unused", token_type: "Bearer" })
        : new Response(null, { status: 401 });
    } });
    await expect(client.use(async (session) => session.listTools())).rejects.toThrow();
    expect(matched).toBe(true);
  }
});

test("starting requires both switches before discovery", async () => {
  for (const [enabled, clock, expected] of [
    ["true", undefined, false], ["true", " ", false], ["false", crypto.randomUUID(), false],
    ["true", crypto.randomUUID(), true],
  ] as const) {
    let discovery = false;
    const client = executor("u", async () => ({}), {
      env: { ...env, TEMPO_EXECUTOR_ENABLED: enabled, TEMPO_CRON_SECRET: clock },
      async send() { discovery = true; throw Error("local"); },
    });
    await expect(client.start()).rejects.toThrow();
    expect(discovery).toBe(expected);
  }
});

test("maintenance drains due rows without a session and stops at the batch limit", async () => {
  const { cleanExecutor } = await import("./executor");
  const { sealed } = await setup(false, () => new Response(null));
  for (const due of [0, 2, 20]) {
    let claims = 0, finished = 0;
    const counts = await cleanExecutor(async (name, { op }) => {
      if (name !== "executor_cleanup") throw Error("unexpected work");
      if (op === "finish") { finished++; return {}; }
      claims++;
      return { rows: claims <= due ? [{ id: String(claims), user: "u", sealed }] : [], expired: 1 };
    }, { env: { TEMPO_CONNECTIONS_KEY: env.TEMPO_CONNECTIONS_KEY }, send: async () => new Response(null) });
    const limit = Math.min(due, 4);
    expect(counts).toEqual({ claimed: limit, revoked: limit, expired: Math.min(due+1, 4) });
    expect([claims, finished]).toEqual([Math.min(due+1, 4), limit]);
  }
});

test("only Executor reads a request body before identifying the owner", async () => {
  for (const action of ["executor", "skills", "tokens", "memory", "agents"]) {
    const request = new Request("https://tempo.example.com", {
      method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify({ op: "disconnect" }),
    }) as Parameters<typeof connect>[0];
    const response = await connect(request, action, async () => { throw Error("unexpected call"); }, async () => null);
    expect(response.status).toBe(403);
    expect(request.bodyUsed).toBe(action === "executor");
  }
});
