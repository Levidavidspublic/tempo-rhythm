import { afterEach, expect, test } from "bun:test";
import { POST } from "../../apps/web/app/api/ways/route";
import { bridge, target } from "../../apps/web/lib/parts/ways/agentBridge";
import { agentLink } from "../../apps/web/lib/server/ops/agent-link";
import { handle } from "../../apps/web/lib/server/ops/parts/ways";
import { doseReply } from "../../apps/web/lib/ai/dose";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { generateToken } from "../../convex/lib/mcp/token";

const flag = "NEXT_PUBLIC_TEMPO_PART_WAYS";
const previous = process.env[flag];
afterEach(() => {
  if (previous === undefined) delete process.env[flag];
  else process.env[flag] = previous;
});
const id = crypto.randomUUID();
const headers = { "content-type": "application/json", "x-tempo-session": "1" };
const post = (body: object, more = {}) => new Request("https://tempo.invalid/api/ways", {
  method: "POST", headers: { ...headers, ...more }, body: JSON.stringify(body),
}) as Parameters<typeof POST>[0];
const noDb: Rpc = async () => { throw Error("unexpected database access"); };

test("only exact one opens Ways and extends the MCP list", async () => {
  for (const value of ["", "0", "true", "01", "1 ", "1"]) {
    process.env[flag] = value;
    const request = new Request("https://tempo.invalid/api/ways", { method: "POST" });
    expect((await POST(request as Parameters<typeof POST>[0])).status).toBe(value === "1" ? 403 : 404);
    const response = await agentLink(post({ jsonrpc: "2.0", id: 1, method: "tools/list" },
      { authorization: "Bearer " + generateToken() }), "mcp",
      async name => {
        expect(name).toBe(value === "1" ? "ways_link" : "agent_link");
        return { rights: ["read", "read_pages"] };
      }, async () => null);
    const raw = await response.text();
    expect(raw).toContain('"read"');
    expect(raw.includes('"read_pages"')).toBe(value === "1");
    expect(raw).not.toContain('"add_page"');
  }
});

test("approved people only, from their own origin", async () => {
  process.env[flag] = "1";
  let calls = 0;
  for (const [gate, extra] of [
    [{}, { origin: "https://other.invalid" }], [{}, { "sec-fetch-site": "cross-site" }],
    [{}, { authorization: "unsupported" }], [{}, { "x-tempo-session": "0" }],
    [{ legacy_convex_id: "agent:example" }, {}], [{ approval_status: "pending" }, {}],
  ] as const) {
    const res = await handle(post({ op: "bridge", command: { op: "connections" } }, extra), {
      db: async () => { calls++; return {}; },
      read: async () => ({ user: { id, email: "owner@example.invalid", emailVerified: true },
        gate: { user_id: id, is_active: true, deleted_at: null, approval_status: "approved", ...gate } }),
    });
    expect(res.status).toBe(403);
  }
  expect(calls).toBe(0);
});

test("HTTPS and public addresses only, including every DNS result", async () => {
  for (const url of ["http://example.org", "https://localhost", "https://example.internal", "https://127.0.0.1",
    "https://example.org:8443", "https://example.org/?extra=1", "https://example.org/#section"]) {
    await expect(target(url, undefined, async () => ["8.8.8.8"])).rejects.toThrow();
  }
  for (const ip of ["10.0.0.1", "127.0.0.1", "::1", "fd00::1", "169.254.169.254"]) {
    await expect(target("https://example.org", undefined, async () => ["8.8.8.8", ip])).rejects.toThrow();
  }
  expect((await target("https://example.org", undefined, async () => ["8.8.8.8"])).ip).toBe("8.8.8.8");
});

test("help and medicine responses take priority before connection lookup", async () => {
  for (const [words, kind] of [["I took too many pills", "emergency"], ["I missed my pill", "dose"]] as const) {
    const answer = await bridge(id, { op: "ask", id, requestId: crypto.randomUUID(), words }, noDb);
    expect(answer.message).toBe(doseReply(kind, words));
  }
});

test("task grants never grant page access, and an agent cannot edit existing words", async () => {
  process.env[flag] = "1";
  const calls: unknown[] = [];
  for (const name of ["add_page", "read_pages", "edit", "delete", "approve"]) {
    const res = await agentLink(post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name } },
      { authorization: "Bearer " + generateToken() }), "mcp", async (_, a) => {
        calls.push(a.op);
        return { rights: ["read", "change"] };
      }, async () => null);
    expect(await res.text()).toContain('"error"');
    if (name.endsWith("page") || name.endsWith("pages")) expect(res.status).toBe(403);
  }
  expect(calls).toEqual(Array(5).fill("auth"));
});

test("no destination can be supplied at call time", async () => {
  let calls = 0;
  const out = await bridge(id, { op: "call", id, name: "example", arguments: {}, address: "https://example.org" },
    async () => { calls++; return {}; });
  expect(calls).toBe(0);
  expect(out.message).toBeString();
});
