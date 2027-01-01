import { afterEach, expect, test } from "bun:test";
import { agentLink } from "../../apps/web/lib/server/ops/agent-link";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { generateToken } from "../../convex/lib/mcp/token";

const flag = "NEXT_PUBLIC_TEMPO_PART_AGENT_KNOWS";
const before = process.env[flag];
afterEach(() => {
  if (before === undefined) delete process.env[flag];
  else process.env[flag] = before;
});
const uid = crypto.randomUUID();
const call = (protocol: string, body: object, db: Rpc, owner = uid) =>
  agentLink(new Request("https://tempo.invalid/api/agent-link/" + protocol, {
    method: "POST",
    headers: {
      "content-type": protocol === "message:send" ? "application/a2a+json" : "application/json",
      ...(protocol === "knows" ? { "x-tempo-session": "1", "x-tempo-owner": owner }
        : { authorization: "Bearer " + generateToken() }),
    },
    body: JSON.stringify(body),
  }), protocol, db, async () => uid);
const mcp = (name: string, args = {}) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
const a2a = (data: object) => ({ message: { role: "ROLE_USER", messageId: "1", parts: [{ data }] } });

test("only exact one opens the owner operation, bound to the session", async () => {
  let calls = 0;
  const db: Rpc = async () => { calls++; return {}; };
  for (const value of ["", "0", "01", "true", "1 "]) {
    process.env[flag] = value;
    expect((await call("knows", { op: "list" }, db)).status).toBe(404);
  }
  process.env[flag] = "1";
  expect((await call("knows", { op: "list" }, db, crypto.randomUUID())).status).toBe(403);
  expect((await call("knows", { op: "list", u: uid }, db)).status).toBe(400);
  expect(calls).toBe(0);
  expect(await (await call("knows", { op: "list" }, db)).json()).toEqual({ owner: uid });
});

const sensitive = ["I want to kill myself", "אני רוצה למות", "I take Ritalin", "רופא המשפחה", "peanut allergy", "private: blue", "I have diabetes"];
test("help even for invalid input, personal storage only for sensitive lines", async () => {
  process.env[flag] = "1";
  const saved: Input[] = [];
  const db: Rpc = async (_, args) => { saved.push(args); return {}; };
  for (const words of sensitive.slice(0, 2)) {
    const res = await call("knows", { op: "edit", id: "bad", words: "x ".repeat(1200) + words }, db);
    expect(await res.text()).toMatch(/101.*1201/);
  }
  expect(saved).toHaveLength(0);
  for (const words of sensitive) {
    const res = await call("knows", { op: "add", words, requestId: crypto.randomUUID(), private: false }, db);
    expect(res.status).toBe(200);
    expect(saved.at(-1)).toMatchObject({ u: uid, h: null, a: { private: true, words } });
  }
});

test("both protocols return only screened data and never store a private suggestion", async () => {
  process.env[flag] = "1";
  const writes: Input[] = [];
  const db: Rpc = async (_, args) => {
    if (args.op === "auth") return { rights: ["propose"] };
    if (args.op === "read_memory") return {
      lines: [...sensitive, "short lists"].map(content => ({ content, visibility: "linked" }))
        .concat({ content: "mine alone", visibility: "private" }),
    };
    writes.push(args);
    return { suggested: true };
  };
  for (const protocol of ["mcp", "message:send"]) {
    const tool = (op: string, fields = {}) => call(protocol, protocol === "mcp" ? mcp(op, fields) : a2a({ op, ...fields }), db);
    const text = await (await tool("read_memory")).text();
    expect(text).toContain("short lists");
    for (const words of [...sensitive, "mine alone"]) expect(text).not.toContain(words);
    for (const words of sensitive) await tool("suggest_memory", { words });
    await tool("suggest_memory", { words: "mine", private: true });
    expect(writes).toHaveLength(0);
    await tool("suggest_memory", { words: "short lists" });
    expect(writes.pop()).toMatchObject({ u: null, op: "suggest_memory", a: { words: "short lists" } });
  }
});
