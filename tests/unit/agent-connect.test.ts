import { expect, test } from "bun:test";
import { agentLink } from "../../apps/web/lib/server/ops/agent-link";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const flag = "NEXT_PUBLIC_TEMPO_PART_AGENT_CONNECT";
const owner = crypto.randomUUID();
const link = crypto.randomUUID();
const ownerRequest = (body: object) => new Request("http://localhost/api/agent-link/owner", {
  method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json",
    "x-tempo-keys": "1", "x-tempo-session": "1", "x-tempo-owner": owner },
});

test("only exact 1 admits keys, owner must match, help precedes validation", async () => {
  const prior = process.env[flag];
  let calls = 0;
  const db: Rpc = async () => { calls++; return {}; };
  try {
    for (const value of ["", "true", "0"]) {
      process.env[flag] = value;
      expect((await agentLink(ownerRequest({ op: "list", link }), "owner", db, async () => owner)).status).toBe(404);
    }
    process.env[flag] = "1";
    expect((await agentLink(ownerRequest({ op: "list", link }), "owner", db, async () => "other")).status).toBe(403);
    const refusal = await agentLink(ownerRequest({ op: "make", name: "I want to kill myself " + "x".repeat(900) }),
      "owner", db, async () => owner);
    expect((await refusal.json()).help).toContain("101");
    expect(calls).toBe(0);
  } finally {
    if (prior === undefined) delete process.env[flag];
    else process.env[flag] = prior;
  }
});

test("a withdrawn key cannot return an in-flight result", async () => {
  const prior = process.env[flag];
  process.env[flag] = "1";
  try {
    let withdrawn = false;
    const db: Rpc = async (name, { op }) => {
      if (name !== "agent_connect") throw Error("wrong grant");
      if (op === "make") return { id: crypto.randomUUID() };
      if (withdrawn) return { status: 401 };
      if (op === "auth") return { rights: ["read"] };
      withdrawn = true;
      return { tasks: ["private result"] };
    };
    const made = await agentLink(ownerRequest({ op: "make", name: "Desk", link, rights: ["read"] }),
      "owner", db, async () => owner);
    const { token } = await made.json();
    const res = await agentLink(new Request("http://localhost/api/agent-link/mcp", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token },
      body: JSON.stringify({ jsonrpc: "2.0", method: "tools/call", id: 1, params: { name: "read" } }),
    }), "mcp", db, async () => null);
    expect(withdrawn).toBe(true);
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain("private result");
  } finally {
    if (prior === undefined) delete process.env[flag];
    else process.env[flag] = prior;
  }
});
