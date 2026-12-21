import { zipSync } from "fflate";
// From repo root, install proof dependencies separately (see scripts/connect/README.md).
import { features, fake, provider, seen, encrypted } from "./fake";
import { executor } from "../../apps/web/lib/server/ops/executor";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mcp } from "../../apps/web/lib/server/ops/mcp";
import { connect, rpc } from "../../apps/web/lib/server/ops/connect";

const sql = new PGlite();
const read = (file: string) => readFileSync(file, "utf8");
await sql.exec(read("scripts/insforge-local/stub.sql"));
for (const name of readdirSync("insforge/migrations")
  .filter((n) => n.endsWith(".sql"))
  .sort()) {
  assert.match(name, /^\d{14}_[a-z0-9-]+\.sql$/);
  await sql.exec(
    "begin; set local role project_admin;\n" + read("insforge/migrations/" + name) + "\ncommit;"
  );
}
for (const role of ["anon", "authenticated"]) {
  const exposed = await sql.query(
    "select proname from pg_proc where pronamespace='public'::regnamespace and left(proname,8)='connect_' and has_function_privilege($1::name,oid,'EXECUTE')",
    [role]
  );
  assert.equal(exposed.rows.length, 0);
  for (const table of [
    "mcp_tokens",
    "connection_secrets",
    "oauth_pending",
    "connect_jobs",
    "connect_skills",
  ]) {
    const access = await sql.query(
      "select has_any_column_privilege($1::name,$2::text,'SELECT,INSERT,UPDATE') as allowed",
      [role, table]
    );
    assert.equal(access.rows[0].allowed, false);
  }
}
console.log("PASS migration names and private SQL privileges");
const u = crypto.randomUUID(),
  other = crypto.randomUUID();
await sql.query(
  "insert into auth.users(id,email,email_verified) values ($1,'a@example.invalid',true),($2,'b@example.invalid',true)",
  [u, other]
);
await sql.exec("update public.account_gate set approval_status='approved'; set role project_admin");
async function database(name: string, input: Record<string, unknown>) {
  assert.match(name, /^connect_[a-z_]+$/);
  const fields = Object.keys(input).map((field, i) => {
    assert.match(field, /^[a-z_]+$/);
    return field + " => $" + (i + 1);
  });
  const result = await sql.query(
    "select public." + name + "(" + fields.join(",") + ") as data",
    Object.values(input)
  );
  return result.rows[0].data;
}
// Exercise the actual SDK, transport adapter and RPC signatures, with only the
// hosted InsForge gateway replaced. The test process never contacts a project.
const gateway = "https://database.example.invalid";
process.env.NEXT_PUBLIC_INSFORGE_URL = gateway;
process.env.INSFORGE_API_KEY = crypto.randomUUID();
const originalFetch = globalThis.fetch;
globalThis.fetch = Object.assign(
  async (target, init) => {
    const url = new URL(target instanceof Request ? target.url : target);
    if (url.hostname === "127.0.0.1") return originalFetch(target, init);
    if (url.origin !== gateway || !url.pathname.startsWith("/api/database/rpc/"))
      throw Error("Unexpected destination");
    const request = new Request(target, init);
    assert.equal(request.method, "POST");
    try {
      return Response.json(await database(url.pathname.split("/").pop()!, await request.json()));
    } catch {
      return Response.json({ message: "Denied" }, { status: 403 });
    }
  },
  { preconnect: originalFetch.preconnect }
);
const db = rpc;
const local = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/" && request.method === "GET")
      return new Response("<body></body>", { headers: { "content-type": "text/html" } });
    if (path === "/api/mcp")
      return request.method === "POST" ? mcp(request, db) : new Response(null, { status: 405 });
    return connect(
      request,
      path.split("/").pop(),
      db,
      async () => (request.headers.get("x-test-other") ? other : u),
      provider
    );
  },
});
const url = new URL("/api/mcp", local.url);
async function post(action: string, input: unknown, second = false) {
  return fetch(new URL("/api/connect/" + action, url), {
    method: "POST",
    body: JSON.stringify(input),
    headers: {
      "content-type": "application/json",
      "x-tempo-session": "1",
      ...(second ? { "x-test-other": "1" } : {}),
    },
  });
}
async function action(name: string, input: unknown, second = false) {
  const res = await post(name, input, second);
  assert.equal(res.status, 200);
  return res.json();
}
const tokens = (op: string, fields = {}, second = false) =>
  action("tokens", { op, ...fields }, second);
try {
  assert.equal((await fetch(url, { method: "POST" })).status, 401);
  const { token, tokens: created } = await tokens("create", { name: "Proof" });
  const id = created[0].id;
  assert.ok(token && id);
  assert.ok(!JSON.stringify(await tokens("list")).includes(token));
  assert.equal((await tokens("list", {}, true)).tokens.length, 0);
  assert.ok(!(await post("tokens", { op: "revoke", id }, true)).ok);
  const summary = await sql.query("select length(token_hash) as n from mcp_tokens where id=$1", [
    id,
  ]);
  assert.equal(summary.rows[0].n, 64);
  const headers = { authorization: "Bearer " + token };
  const ping = async () =>
    fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", method: "ping", id: 9 }),
    });
  const client = new Client({ name: "local-proof", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
  assert.equal((await client.listTools()).tools.length, 11);
  async function call(name: string, args = {}, fail = false) {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(!!result.isError, fail, name);
    return result.structuredContent;
  }
  const taskId = (await call("task_create", { title: "Local", dueAtMs: 1000 })).task.id;
  assert.equal((await call("tasks_list")).tasks.length, 1);
  assert.equal((await call("today_plan_get", { date: "1970-01-01" })).tasksDue[0].id, taskId);
  assert.equal(
    (await call("task_update", { taskId, completed: true, dueAtMs: null })).task.status,
    "done"
  );
  const noteId = (await call("note_create", { title: "Note" })).note.id;
  await call("note_update", { noteId, pinned: true, body: "Changed" });
  assert.equal((await call("notes_list", { pinnedOnly: true })).notes[0].body, "Changed");
  const eventId = (await call("calendar_create", { title: "Call", startsAtMs: 10 })).event.id;
  await call("calendar_update", { eventId, startsAtMs: 11 });
  assert.equal((await call("calendar_list", { fromMs: 11, toMs: 12 })).events[0].id, eventId);
  await call("calendar_list", { fromMs: 100, toMs: 10 }, true);
  assert.equal((await call("brain_dump", { text: "One\nTwo" })).accepted, false);
  assert.equal((await call("tasks_list")).tasks.length, 0);
  assert.equal((await call("brain_dump", { text: "One\nTwo", accept: true })).taskIds.length, 2);
  await sql.query("update tasks set user_id=$1 where id=$2", [other, taskId]);
  await call("task_update", { taskId, title: "Denied" }, true);
  assert.equal((await call("tasks_list", { status: "all" })).tasks.length, 2);
  await sql.query("update notes set user_id=$1 where id=$2", [other, noteId]);
  await sql.query("update calendar_events set user_id=$1 where id=$2", [other, eventId]);
  await call("note_update", { noteId, title: "Denied" }, true);
  await call("calendar_update", { eventId, title: "Denied" }, true);
  assert.equal((await call("notes_list")).notes.length, 0);
  assert.equal((await call("calendar_list", { fromMs: 10, toMs: 12 })).events.length, 0);
  await sql.exec("update account_gate set approval_status='pending'");
  assert.equal((await ping()).status, 403);
  await sql.exec(
    "update account_gate set approval_status='approved'; update mcp_tokens set window_count=119"
  );
  assert.equal((await ping()).status, 200);
  assert.equal((await ping()).status, 429);
  await tokens("revoke", { id });
  assert.equal((await ping()).status, 401);
  await client.close();
  console.log("PASS 11 tools, SDK Streamable HTTP, owner isolation, 401/403/429, revoke");
  for (let i = 0; i < 10; i++) await tokens("create", { name: "Limit" }, true);
  assert.equal((await post("tokens", { op: "create", name: "Over limit" }, true)).status, 409);
  await sql.query("update profiles set onboarded_at=1 where user_id=$1", [u]);
  const connected = () =>
    sql.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [u]);
      const { rows } = await tx.query("select public.flow_connection_status() as status");
      return rows[0].status === "connected";
    });
  const cancelled = await action("executor", { op: "start" });
  const denial = new URLSearchParams({
    state: new URL(cancelled.url).searchParams.get("state")!,
    error: "access_denied",
  });
  const service = executor(u, db, provider);
  await assert.rejects(service.callback(denial));
  assert.equal(await connected(), false);
  await assert.rejects(service.use(async (s) => s.listTools()));
  const start = await action("executor", { op: "start" });
  const consent = await provider.send(start.url);
  const params = new URL(consent.headers.get("location")!).searchParams;
  await assert.rejects(executor(other, db, provider).callback(params));
  await service.callback(params);
  assert.equal(await connected(), true);
  await assert.rejects(service.callback(params));
  const grant = (await db("connect_executor", { u, op: "read", a: {} })).sealed;
  assert.ok(encrypted(grant));
  assert.equal(await service.use(async (s) => (await s.listTools())[0].name), "search");
  const lookup = await action("memory", { op: "search", text: "Sample" });
  assert.deepEqual(lookup, {
    canSave: false,
    matches: [{ text: "Sample found", source: "Test note" }],
  });
  const save = { op: "save", text: "Sample" };
  assert.ok(!(await post("memory", { ...save, approved: true })).ok);
  features.save = true;
  assert.ok(!(await post("memory", save)).ok);
  assert.ok((await action("memory", { ...save, approved: true })).saved);
  assert.equal(seen.filter((x) => x.endsWith("memory_add")).length, 1);
  console.log("PASS Nowledge lookup, source and conditional save");
  const task = (await sql.query("select id from tasks where user_id=$1 limit 1", [u])).rows[0].id;
  const job = async (op: string, fields = {}) =>
    (await action("agents", { task, op, ...fields })).jobs[0];
  const decide = (j, decision = "yes") => ({ id: j.id, version: j.version, decision });
  const readJob = await job("queue", { path: "tools.demo.read" });
  assert.equal(readJob.state, "waiting");
  const done = await job("run", decide(readJob, ""));
  assert.equal(done.state, "done");
  assert.ok(done.result.startsWith("Read "));
  assert.ok(!(await post("agents", { op: "list", task }, true)).ok);
  const write = { path: "tools.demo.send", read: true };
  const first = await job("queue", write);
  assert.equal(first.state, "needs you");
  assert.ok(!(await post("agents", { op: "run", task, ...decide(first, "") })).ok);
  assert.equal((await job("decline", decide(first))).state, "declined");
  assert.ok(!seen.includes(write.path));
  const next = await job("queue", write);
  const pause = await job("run", decide(next));
  assert.equal(pause.state, "needs you");
  assert.ok(!(await post("agents", { op: "run", task, ...decide(next) })).ok);
  assert.equal((await job("run", decide(pause))).result, "Approved test result");
  assert.equal((await job("list")).state, "done");
  assert.equal(seen.filter((x) => x === write.path).length, 1);
  assert.equal(seen.filter((x) => x === "resume").length, 1);
  console.log(
    "PASS agent read, card, decline, approval, paused resume, replay rejection, task result"
  );

  assert.ok((await action("executor", { op: "disconnect" })).revoked);
  assert.equal(await connected(), false);
  assert.equal(seen.filter((x) => x === "revoke").length, 2);
  assert.equal(
    (
      await sql.query(
        "select * from connection_secrets where access_token_cipher is not null or refresh_token_cipher is not null"
      )
    ).rows.length,
    0
  );
  await assert.rejects(service.use(async (s) => s.listTools()));
  console.log(
    "PASS OAuth discovery, registration, S256, cancel, user binding, replay, encrypted grant, disconnect and Flow status"
  );
  const doc = (name: string) =>
    Buffer.from(
      "---\nname: " +
        name +
        "\ndescription: Help with " +
        name +
        "\n---\n- Prepare {{task}}\n- Review"
    );
  const unsafe = Buffer.from(zipSync({ "../SKILL.md": doc("outside") })).toString("base64");
  assert.ok(
    !(await post("skills", { op: "import", files: [{ name: "unsafe.zip", data: unsafe }] })).ok
  );
  const file = { name: "SKILL.md", data: doc("baking").toString("base64") };
  const zip = {
    name: "bundle.zip",
    data: Buffer.from(
      zipSync({ "one/SKILL.md": doc("garden"), "two/SKILL.md": doc("pottery") })
    ).toString("base64"),
  };
  const library = (input: unknown) => action("skills", input);
  const { items } = await library({ op: "import", files: [file, zip] });
  assert.equal(items.length, 3);
  assert.ok(items.every((x) => !("body" in x)));
  assert.equal((await action("skills", { op: "list" }, true)).items.length, 0);
  const garden = items.find((x) => x.name === "garden");
  const coach = { op: "coach", text: "garden design" };
  const match = await library(coach);
  assert.equal(match.name, "garden");
  assert.equal(match.steps[0], "Prepare garden design");
  await library({ op: "toggle", id: garden.id, enabled: false });
  assert.deepEqual(await library(coach), {});
  assert.equal((await library({ op: "remove", id: garden.id })).items.length, 2);
  assert.ok(!(await post("skills", { op: "load", id: items[0].id })).ok);
  console.log("PASS private SKILL.md, deflated ZIP, metadata, one match, disable and remove");
  if (process.argv.includes("--browser")) {
    const { browserProof } = await import("./browser");
    const fresh = crypto.randomUUID();
    await sql.query(
      "insert into tasks(id,user_id,title,status,priority,created_at,updated_at) values ($1,$2,'One','todo','medium',1,1)",
      [fresh, u]
    );
    features.save = false;
    await browserProof(url.origin, fresh, u, db, connected);
    assert.equal(await connected(), false);
  }
  await sql.exec(read("insforge/undo/connect_agents.sql"));
  await sql.exec(read("insforge/undo/connect_skills.sql"));
  await sql.exec(read("insforge/undo/connect_executor.sql"));
  await sql.exec(read("insforge/undo/connect_mcp.sql"));
  console.log("PASS migration undo");
} finally {
  fake.stop(true);
  local.stop(true);
  await sql.close();
}
