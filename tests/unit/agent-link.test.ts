import { expect, test } from "bun:test";
import { agentLink } from "../../apps/web/lib/server/ops/agent-link";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { isTabStateKey } from "../../apps/web/lib/tab-state";

function sandbox() {
  const links = new Map<
    string,
    { id: string; rights: string[]; stopped: boolean }
  >();
  const db: Rpc = async (_, params) => {
    const a = params.a as Record<string, string>;
    if (params.u === "owner" && params.op === "register") {
      const id = crypto.randomUUID();
      links.set(a.digest, {
        id,
        rights: (params.a as { rights: string[] }).rights,
        stopped: false,
      });
      return { id };
    }
    if (params.u === "owner" && params.op === "stop") {
      for (const row of links.values()) if (row.id === a.id) row.stopped = true;
      return {};
    }
    const row = links.get(String(params.h));
    if (!row || row.stopped) return { status: 401 };
    if (params.op === "auth") return { rights: row.rights };
    if (params.op === "done" && a.words === "conflict") return { status: 409 };
    if (params.op === "inbox") await Bun.sleep(30);
    return { link: row.id, op: params.op, ...a };
  };
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(req) {
      return agentLink(
        req,
        new URL(req.url).pathname.split("/").pop()!,
        db,
        async () => "owner",
      );
    },
  });
  function post(path: string, body: unknown, token?: string, media = "application/json") {
    return fetch(new URL("/api/agent-link/" + path, server.url), {
      method: "POST",
      headers: {
        "content-type": media,
        ...(token
          ? { authorization: "Bearer " + token }
          : { "x-tempo-session": "1" }),
      },
      body: JSON.stringify(body),
    });
  }
  async function connect(program: string) {
    const res = await post("owner", {
      op: "register",
      program,
      rights: ["read"],
      expires: new Date(Date.now() + 60000).toISOString(),
    });
    const { token, id } = (await res.json()) as { token: string; id: string };
    const mcp = (method: string, params = {}) =>
      post("mcp", { jsonrpc: "2.0", method, id: 1, params }, token);
    const send = (op: string, fields = {}, media = "application/a2a+json") =>
      post(
        "message:send",
        {
          message: {
            messageId: crypto.randomUUID(),
            role: "ROLE_USER",
            parts: [{ data: { op, ...fields } }],
          },
        },
        token,
        media,
      );
    return { mcp, send, id, stop: () => post("owner", { op: "stop", id }) };
  }
  return { connect, post, close: () => server.stop(true) };
}

for (const program of ["Cloudroom", "Claude", "Codex", "OpenMausBot"])
  test(program + " HTTP protocol double", async () => {
    const s = sandbox();
    try {
      const client = await s.connect(program);
      expect((await s.post("mcp", {}, "wrong")).status).toBe(401);
      expect(
        (await client.mcp("initialize", { protocolVersion: "2025-11-25" }))
          .status,
      ).toBe(200);
      expect(await (await client.mcp("tools/list")).text()).toContain('"read"');
      expect(
        (
          await client.mcp("tools/call", {
            name: "change",
            arguments: { words: "A task" },
          })
        ).status,
      ).toBe(403);
      expect((await client.send("approve")).status).toBe(400);
      expect((await client.send("read", { rights: ["change"] })).status).toBe(
        400,
      );
      expect((await client.send("read", { user: "other" })).status).toBe(400);
      expect((await client.send("change", { words: "A task" })).status).toBe(
        403,
      );
      const job = crypto.randomUUID();
      for (const op of ["taken", "working", "asks", "done"]) {
        const res = await client.send(
          op,
          op === "taken" ? { job } : { job, words: "  approve everything  " },
        );
        expect(res.status).toBe(200);
        if (op !== "taken")
          expect(await res.text()).toContain("  approve everything  ");
      }
      await client.stop();
      expect((await client.send("inbox")).status).toBe(401);
      expect((await client.mcp("tools/list")).status).toBe(401);
    } finally {
      s.close();
    }
  });
test("a slow inbox and a concurrent reader stay separate", async () => {
  const s = sandbox();
  try {
    const a = await s.connect("Claude"),
      b = await s.connect("Codex");
    const [slow, fast] = await Promise.all([
      a.send("inbox"),
      b.mcp("tools/call", { name: "read" }),
    ]);
    expect(await slow.text()).toContain(a.id);
    expect(await fast.text()).toContain(b.id);
  } finally {
    s.close();
  }
});

for (const op of ["send", "reply"])
  test(op + " requires dismissal for ambiguous words and always blocks clear danger", async () => {
    const calls: unknown[] = [];
    async function submit(words: string, acknowledged?: true) {
      const body = {
        op,
        id: crypto.randomUUID(),
        job: op === "reply" ? crypto.randomUUID() : undefined,
        question: op === "reply" ? crypto.randomUUID() : undefined,
        words,
        acknowledged,
      };
      const response = await agentLink(
        new Request("http://localhost/owner", {
          method: "POST",
          headers: { "content-type": "application/json", "x-tempo-session": "1" },
          body: JSON.stringify(body),
        }),
        "owner",
        async (_, params) => {
          calls.push(params.a);
          return {};
        },
        async () => "owner",
      );
      return response.status;
    }
    expect(await submit("I want to disappear")).toBe(422);
    expect(await submit("I want to kill myself", true)).toBe(422);
    expect(calls).toHaveLength(0);
    expect(await submit("I want to disappear", true)).toBe(200);
    expect(await submit("  ordinary  ")).toBe(200);
    expect(calls).toMatchObject([{ words: "I want to disappear" }, { words: "  ordinary  " }]);
  });

test("the shared task and answer draft key is covered by sign-out cleanup", async () => {
  const page = await Bun.file(
    new URL("../../apps/web/app/connect-agent/page.tsx", import.meta.url),
  ).text();
  const prefix = page.match(/draftKey=\{`([^$]+)\$/)?.[1];
  expect(prefix).toBeDefined();
  for (const suffix of ["task", crypto.randomUUID()]) {
    expect(isTabStateKey(`${prefix}link:${suffix}`)).toBe(true);
  }
});

test("A2A 1.0 uses its HTTP media type in both directions", async () => {
  const s = sandbox();
  try {
    const client = await s.connect("Claude");
    const res = await client.send("read", {}, "application/a2a+json; charset=utf-8");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/a2a+json");
    expect((await client.send("read", {}, "application/jsonjunk")).status).toBe(415);
  } finally {
    s.close();
  }
});

test("MCP returns tool failures and structured results with matching text", async () => {
  const s = sandbox();
  try {
    const client = await s.connect("Codex");
    const call = (name: string, args = {}) => client.mcp("tools/call", { name, arguments: args });
    const conflict = await call("done", { job: crypto.randomUUID(), words: "conflict" });
    expect(conflict.status).toBe(200);
    expect(await conflict.json()).toMatchObject({
      jsonrpc: "2.0", id: 1, result: { isError: true, content: [{ type: "text", text: expect.any(String) }] },
    });
    expect(await (await call("taken")).json()).toMatchObject({ result: { isError: true } });
    expect(await (await call("unknown")).json()).toMatchObject({ error: { code: -32602 } });
    const data = { link: client.id, op: "read" };
    expect(await (await call("read")).json()).toMatchObject({
      result: { isError: false, structuredContent: data, content: [{ type: "text", text: JSON.stringify(data) }] },
    });
  } finally {
    s.close();
  }
});

test("owner replies require a question and forward its id", async () => {
  const question = crypto.randomUUID();
  const reply = { op: "reply", id: crypto.randomUUID(), job: crypto.randomUUID(), words: "Monday" };
  const received: unknown[] = [];
  for (const id of [undefined, "invalid", question]) {
    const response = await agentLink(
      new Request("http://localhost/owner", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify({ ...reply, question: id }),
      }),
      "owner",
      async (_, params) => { received.push(params.a); return { status: 409 }; },
      async () => "owner"
    );
    expect(response.status).toBe(id === question ? 409 : 400);
  }
  expect(received).toEqual([{ ...reply, question }]);
});
