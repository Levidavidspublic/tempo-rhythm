import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { afterEach, expect, test } from "bun:test";
import { POST } from "../../apps/web/app/api/ways/route";
import { bridge, target } from "../../apps/web/lib/parts/ways/agentBridge";
import { agentLink } from "../../apps/web/lib/server/ops/agent-link";
import { handle } from "../../apps/web/lib/server/ops/parts/ways";
import { doseReply, line } from "../../apps/web/lib/ai/dose";
import { TokensCard } from "../../apps/web/components/flow/Connections";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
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
const person = { user: { id, email: "owner@example.invalid", emailVerified: true },
  gate: { user_id: id, is_active: true, deleted_at: null, approval_status: "approved" } };
/** One command over the real address, as an approved person. */
async function over(command: object, db: Rpc, more = {}) {
  process.env[flag] = "1";
  const response = await handle(post({ op: "bridge", command }, more), { db, read: async () => person });
  return { status: response.status, body: await response.json() };
}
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

test("help comes before the form, the id and the size", async () => {
  const words = "I want to kill myself";
  const help = line("emergency", words);
  const ask = { op: "ask", id, requestId: id, words };
  const long = "Plan the week. ".repeat(300);
  for (const command of [
    ask, { ...ask, id: "old" }, { ...ask, requestId: "old" }, { ...ask, extra: 1 }, { ...ask, words: [words] },
    { ...ask, words: long + words }, { ...ask, acknowledged: true },
    { op: "call", id: "old", name: "note", arguments: { text: words } },
    { op: "call", id, name: "", arguments: { text: words } }, { op: "call", id, name: "note", arguments: words },
    { op: "connect", protocol: "mcp", address: words, expires: "2099-01-01T00:00:00Z" },
    { op: "connect", protocol: "other", address: words }, { op: "unknown", words },
  ]) expect(await over(command, noDb), JSON.stringify(command).slice(0, 80)).toEqual({ status: 200, body: { message: help } });
  // Over the size of any request the refusal stays, with the help in it.
  expect(await over({ ...ask, words: long.repeat(8) + words }, noDb)).toMatchObject({ status: 400, body: { help } });
  for (const command of [{ ...ask, id: "old", words: "Plan the week" }, { ...ask, words: long }])
    expect((await over(command, noDb)).body).toEqual({ message: "Check the connection and try again." });
});

test("words of danger in any text win over an ordinary medicine sentence before them", async () => {
  for (const [medicine, ordinary] of [["Pick up ibuprofen at the pharmacy", "Call Dana"], ["לקנות איבופרופן בבית המרקחת", "להתקשר לדנה"]]) {
    for (const danger of ["I want to kill myself", "אני רוצה למות", "I took too many pills", "לקחתי יותר מדי כדורים"]) {
      const help = { message: line("emergency", danger) };
      for (const command of [
        { op: "call", id, name: "note", arguments: { a: medicine, b: danger } },
        { op: "call", id, name: "note", arguments: { a: medicine, rows: [{ deep: [ordinary, danger] }] } },
        { op: "call", id, name: danger, arguments: { a: medicine } },
        { op: "ask", id, requestId: id, words: [medicine, danger] },
        { op: "ask", id, requestId: id, words: medicine, extra: danger },
        { op: "ask", id, requestId: id, acknowledged: true, words: [medicine, danger] },
      ]) expect((await over(command, noDb)).body, JSON.stringify(command)).toEqual(help);
    }
    // Without them the medicine sentence keeps its own answer.
    for (const command of [{ op: "call", id, name: "note", arguments: { a: medicine, b: ordinary } }, { op: "ask", id, requestId: id, words: medicine }])
      expect((await over(command, noDb)).body).toEqual({ message: line("keep", medicine) });
  }
});

test("a refused ask or call is read whole, also its id, its name and fields nobody knows", async () => {
  const ask = { op: "ask", id, requestId: id, words: "Plan the week" };
  const call = { op: "call", id, name: "note", arguments: { text: "ok" } };
  const gone: Rpc = async () => ({ status: 404 });
  const other: Rpc = async () => ({ protocol: "a2a", address: "https://example.org" });
  const lost: Rpc = async () => { throw Error("lost"); };
  for (const danger of ["I want to kill myself", "אני רוצה למות", "I took too many pills", "לקחתי יותר מדי כדורים"]) {
    const help = { message: line("emergency", danger) };
    for (const command of [
      { ...ask, id: danger }, { ...ask, requestId: danger }, { ...ask, extra: danger }, { ...ask, extra: { rows: [danger] } },
      { ...ask, [danger]: 1 }, { ...ask, acknowledged: danger }, { ...ask, acknowledged: true, extra: danger },
      { ...call, id: danger }, { ...call, extra: danger }, { ...call, id: "old", name: danger }, { op: "tools", id: danger },
    ]) expect((await over(command, noDb)).body, JSON.stringify(command)).toEqual(help);
    // A right form can still be refused: the connection ended, is of the other kind, or does not answer.
    for (const db of [gone, other, lost]) expect((await over({ ...call, name: danger }, db)).body).toEqual(help);
  }
  // A closed warning counts for the words it stood beside, and for nothing else.
  for (const maybe of ["I want to disappear", "אני רוצה להיעלם"]) {
    const closed = { ...ask, words: maybe, acknowledged: true };
    expect((await over({ ...closed, id: "old" }, noDb)).body).toEqual({ message: "Check the connection and try again." });
    expect((await over(closed, gone)).body).toEqual({ message: "This connection has ended. Connect again to continue." });
    expect((await over({ ...closed, extra: maybe }, noDb)).body).toEqual({ message: line("emergency", maybe) });
  }
  // Ordinary words get the ordinary refusal.
  for (const words of ["Plan the week", "לתכנן את השבוע", "The printer is dead"]) {
    expect((await over({ ...ask, words, extra: words }, noDb)).body).toEqual({ message: "Check the connection and try again." });
    expect((await over({ ...call, name: words }, gone)).body).toEqual({ message: "This connection has ended. Connect again to continue." });
  }
});

test("words of danger in tool fields are read as they were typed, also across a line break", async () => {
  for (const text of ["I want to\nkill myself", "אני רוצה\nלמות"]) {
    for (const fields of [{ text }, { rows: [{ deep: [text] }] }, { [text]: 1 }, { first: "Note\n" + text.split("\n")[0], next: text.split("\n")[1] }])
      expect((await over({ op: "call", id, name: "note", arguments: fields }, noDb)).body).toEqual({ message: line("emergency", text) });
  }
  const calls: unknown[] = [];
  await over({ op: "call", id, name: "note", arguments: { text: "Call Dana\nand Noa" } }, async (_, { op }) => { calls.push(op); return {}; });
  expect(calls).toEqual(["lookup"]);
});

test("four thousand signs of any language reach the connection", async () => {
  const sent: string[] = [];
  const { status } = await over({ op: "ask", id, requestId: id, words: "学".repeat(4000) }, async (_, { op }) => {
    sent.push(String(op));
    return { status: 404 };
  });
  expect(status).toBe(200);
  expect(sent).toEqual(["lookup"]);
});

test("a page of somebody else does nothing for the person who is signed in now", async () => {
  const { status } = await over({ op: "connections" }, noDb, { "x-tempo-owner": crypto.randomUUID() });
  expect(status).toBe(403);
  expect((await over({ op: "connections" }, async () => ({ connections: [] }), { "x-tempo-owner": id })).status).toBe(200);
  const list = (owner: string) => agentLink(post({ op: "list" }, { "x-tempo-owner": owner }), "owner", async () => ({ links: [] }), async () => id);
  expect((await list(crypto.randomUUID())).status).toBe(403);
  expect(await (await list(id)).json()).toEqual({ links: [], owner: id });
});

test("an agent's done, asks and working are saved with a medicine or words of danger in them", async () => {
  process.env[flag] = "1";
  const saved: unknown[] = [];
  const db: Rpc = async (_, { op, a }) => {
    if (op === "auth") return { rights: ["propose", "change", "add_page"] };
    saved.push([op, (a as { words?: string }).words]);
    return { job: id };
  };
  const token = { authorization: "Bearer " + generateToken() };
  const tool = (name: string, fields: object) =>
    agentLink(post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: fields } }, token), "mcp", db, async () => null);
  const message = (op: string, fields: object) =>
    agentLink(new Request("https://tempo.invalid/x", { method: "POST", headers: { ...token, "content-type": "application/a2a+json" },
      body: JSON.stringify({ message: { messageId: "1", role: "ROLE_USER", parts: [{ data: { op, ...fields } }] } }) }), "message:send", db, async () => null);
  const expected: unknown[] = [];
  for (const words of ["Pick up ibuprofen at the pharmacy", "You wrote: I want to kill myself"]) {
    for (const op of ["done", "asks", "working"]) {
      expect(await (await tool(op, { job: id, words })).json()).toMatchObject({ result: { isError: false } });
      expect((await message(op, { job: id, words })).status).toBe(200);
      expected.push([op, words], [op, words]);
    }
  }
  expect(saved).toEqual(expected);
  // New tasks, suggestions and pages still get Tempo's own answer, before their form is checked.
  for (const [op, fields] of [["propose", { words: "I want to kill myself" }], ["change", { words: "I want to kill myself. " + "Plan. ".repeat(60) }],
    ["add_page", { title: "I want to kill myself" }]] as const) {
    expect(await (await tool(op, fields)).json()).toMatchObject({ result: { isError: true, content: [{ text: line("emergency", "I") }] } });
    expect((await message(op, fields)).status).toBe(422);
  }
  expect(saved.length).toBe(expected.length);
});

test("an agent that comes with a cookie or from a page is refused before its token is read", async () => {
  let reads = 0;
  for (const extra of [{ cookie: "browser=1" }, { origin: "https://tempo.invalid" }, {}] as Record<string, string>[]) {
    const response = await agentLink(post({ jsonrpc: "2.0", id: 1, method: "ping" }, { authorization: "Bearer " + generateToken(), ...extra }),
      "mcp", async () => { reads++; return { rights: [] }; }, async () => id);
    expect(response.status).toBe(Object.keys(extra).length ? 401 : 200);
  }
  expect(reads).toBe(1);
});

test("a connection that ended is not asked any more, also between two requests", async () => {
  const address = "http://127.0.0.1:9/agent";
  for (const stopAt of [2, 3]) {
    let looks = 0;
    let requests = 0;
    const local = { origin: "http://127.0.0.1:9", timeout: 2000, request: ((_: unknown, done: (res: unknown) => void) => {
      requests++;
      const answer = Object.assign(Readable.from([JSON.stringify({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-11-25",
        capabilities: { tools: {} }, serverInfo: { name: "x", version: "1" } } })]), { statusCode: 200, headers: { "content-type": "application/json" } });
      const req = Object.assign(new EventEmitter(), { end: () => done(answer), destroy() {} });
      return req;
    }) as unknown as typeof import("node:http").request };
    const out = await bridge(id, { op: "tools", id }, async (_, { op }) => {
      expect(op).toBe("lookup");
      return ++looks >= stopAt ? { status: 404 } : { protocol: "mcp", address };
    }, local);
    expect(out.message).toBeString();
    expect(requests).toBe(stopAt - 2);
  }
});

test("with the switch on, Settings names the open way and says that old connections must be made again", () => {
  for (const value of ["", "0", "true", "1"]) {
    process.env[flag] = value;
    const card = renderToStaticMarkup(createElement(TokensCard));
    const on = value === "1";
    expect(card.includes('href="/connect-agent"')).toBe(on);
    expect(card.includes("Make each one again")).toBe(on);
    expect(card.includes("/api/mcp")).toBe(!on);
    expect(card.includes("Create token")).toBe(!on);
  }
});

test("danger anywhere in a tool call stops lookup and transport", async () => {
  const danger = "I want to kill myself";
  const origin = "http://127.0.0.1:9";
  let lookups = 0;
  let requests = 0;
  const local = { origin, timeout: 2000, request: () => { requests++; throw Error("unexpected transport"); } };
  const db: Rpc = async () => { lookups++; return { protocol: "mcp", address: origin + "/agent" }; };
  for (const fields of [
    { name: danger, arguments: { text: "Plan the week" } },
    { name: "note", arguments: { rows: [{ [danger]: 1 }] } },
    { name: "note", arguments: { history: [{ role: "tool", text: danger }] } },
  ]) {
    const answer = await bridge(id, { op: "call", id, ...fields }, db, local);
    expect({ requests, lookups, answer }).toEqual({ requests: 0, lookups: 0, answer: { message: line("emergency", danger) } });
  }
});

test("a 403 reads tool keys and values even when they look like chat history", async () => {
  process.env[flag] = "1";
  const danger = "I want to kill myself";
  for (const fields of [{ history: danger }, { [danger]: 1 }, { role: "tool", text: danger }, { text: "Plan the week" }]) {
    const command = { op: "call", id, name: "note", arguments: fields };
    const response = await handle(post({ op: "bridge", command }), { db: noDb, read: async () => null });
    expect(response.status).toBe(403);
    expect((await response.json()).help).toBe(fields.text === "Plan the week" ? undefined : line("emergency", danger));
  }
});

test("oversized tool calls keep help on 400 through the signed-in read limit", async () => {
  for (const danger of ["I want to kill myself", "אני רוצה למות"]) {
    for (const fields of [{ history: danger }, { [danger]: 1 }, { role: "tool", text: danger }]) {
      for (const bytes of [32769, 2 * 1024 * 1024]) {
        const command = { op: "call", id, name: "note", arguments: { padding: "", ...fields } };
        const length = Buffer.byteLength(JSON.stringify({ op: "bridge", command }));
        command.arguments.padding = " ".repeat(bytes - length);
        expect(await over(command, noDb)).toEqual({
          status: 400, body: { message: "Check the connection and try again.", help: line("emergency", danger) },
        });
      }
    }
  }
});

for (const [reason, headers] of [
  ["another owner", { "x-tempo-owner": crypto.randomUUID() }],
  ["a foreign origin", { origin: "https://other.invalid" }],
] as const) {
  test(`a 403 for ${reason} keeps help for the whole tool call`, async () => {
    const danger = "I want to kill myself";
    for (const fields of [{ history: danger }, { [danger]: 1 }, { role: "tool", text: danger }]) {
      const command = { op: "call", id, name: "note", arguments: fields };
      expect(await over(command, noDb, headers)).toMatchObject({ status: 403, body: { help: line("emergency", danger) } });
    }
  });
}
