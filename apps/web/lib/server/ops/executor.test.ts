// A connection whose key is refused has to say so, else the person sees "connected" and nothing works. All values are invented.
import { expect, test } from "bun:test";
import { encryptSecret, loadConnectionsKey, secretAad } from "@/convex/lib/connections/crypto";
import { agents } from "./agents";
import { executor } from "./executor";

const env = {
  EXECUTOR_MCP_URL: "https://executor.example.com/mcp",
  SITE_URL: "https://tempo.example.com",
  TEMPO_EXECUTOR_ENABLED: "true",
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
    ops.push(name === "connect_job" ? `job ${op} ${(a as { state?: string }).state ?? ""}`.trim() : String(op));
    if (op === "read") return { id: "connection", sealed };
    if (op === "claim") return { version: 2, path: "tools.demo.run", input: { text: "x" } };
    return {};
  };
  return { sealed, ops, db: db as never, provider: { env, send: async (url: string) => answer(url) } as never };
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
  const events: string[] = [];
  const client = executor("u", async (_, { op, a }) => {
    events.push(String(op));
    if (op === "read" && connected) return { id: "connection", sealed };
    if (op === "disconnect") {
      connected = false;
      return { sealed };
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
    "refresh", "new refresh_token", "new access_token", "read",
  ]);
});
