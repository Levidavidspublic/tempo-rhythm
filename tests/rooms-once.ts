// bun tests/rooms-once.ts — two HTTP workers, one throwaway Postgres 16. No hosted services.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import type { Rpc } from "../apps/web/lib/server/ops/connect";
import { roomsRoute } from "../apps/web/lib/server/ops/rooms";

const [, , socket, owner] = Bun.argv;
const connect = (path: string) => new SQL({ adapter: "postgres", path, username: "postgres", database: "postgres", max: 1 });

if (socket) {
  const db = connect(socket);
  await db`set role project_admin`;
  const gate = Promise.withResolvers<void>();
  let answer = Promise.withResolvers<void>();
  let waiting = false;
  let calls = 0;
  const rpc: Rpc = async (name, { u, op, a }) => {
    assert.equal(name, "room");
    const input = a as Record<string, unknown>;
    // Both workers must finish reading before either tries to insert.
    if (op === "post" && input.sender_kind === "human" && input.body === "race שלום") {
      waiting = true;
      await gate.promise;
    }
    const [row] = await db`select public.room(${u},${op},${JSON.stringify(a)}::text::jsonb) as result`;
    return row.result;
  };
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0, idleTimeout: 150,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/api/rooms") return roomsRoute(req as never, rpc, async () => owner, () => ({
        builtin: {
          kind: "builtin",
          async send(env) {
            calls++;
            if (env.text.includes("hold") || env.text === "race שלום") await answer.promise;
            return { kind: "final", text: "Reply " + env.text };
          },
        },
      }));
      if (path === "/go") gate.resolve();
      if (path === "/answer") answer.resolve();
      if (path === "/hold") {
        answer = Promise.withResolvers<void>();
        calls = 0;
      }
      return Response.json({ waiting, calls });
    },
  });
  console.log(server.port);
} else {
  const root = mkdtempSync(join(tmpdir(), "rooms-once-"));
  const path = root + "/.s.PGSQL.55439";
  const run = (...cmd: string[]) => {
    const result = Bun.spawnSync(cmd);
    assert.equal(result.exitCode, 0, result.stderr.toString());
    return result.stdout.toString();
  };
  assert.match(run("pg_ctl", "--version"), / 16\./);
  run("initdb", "-D", root, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
  run("pg_ctl", "-D", root, "-l", root + "/pg.log", "-o", `-k '${root}' -h '' -p 55439`, "-w", "start");
  const db = connect(path);
  const u = crypto.randomUUID();
  const workers: Bun.Subprocess[] = [];
  const start = async () => {
    const proc = Bun.spawn([process.execPath, import.meta.path, path, u], { stdout: "pipe", stderr: "inherit" });
    workers.push(proc);
    const port = Number(new TextDecoder().decode((await proc.stdout.getReader().read()).value));
    assert(port);
    const call = async (url: string, data?: object) => {
      const res = await fetch("http://127.0.0.1:" + port + url, {
        method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify(data ?? {}),
      });
      assert.equal(res.status, 200);
      return res.json() as Promise<any>;
    };
    return { call, proc, room: (data: object) => call("/api/rooms", data) };
  };
  const until = async (ready: () => Promise<boolean>, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (!(await ready())) {
      assert(Date.now() < end, "condition did not become true in time");
      await Bun.sleep(100);
    }
  };
  const sql = async (file: string) => db.unsafe(await Bun.file(file).text()).simple();
  const migration = "insforge/migrations/20261227130000_rooms-once.sql";
  try {
    await sql("scripts/insforge-local/stub.sql");
    await db`set role project_admin`;
    for (const file of readdirSync("insforge/migrations").filter((s) => s.endsWith(".sql")).sort())
      await sql("insforge/migrations/" + file);
    await db`insert into auth.users(id,email,email_verified) values (${u},'river@example.invalid',true)`;
    await db`update account_gate set approval_status='approved' where user_id=${u}`;
    const [left, right] = await Promise.all([start(), start()]);
    const room = (await left.room({ op: "create", title: "Two servers", answer_rule: "all" })).room.id;
    const add = (handle: string) => left.room({ op: "add_agent", room, handle, display_name: handle, kind: "builtin" });
    await add("coach");
    const post = { op: "post", room, body: "race שלום", requestId: crypto.randomUUID() };
    const a = left.room(post), b = right.room(post);
    await until(async () => (await left.call("/")).waiting && (await right.call("/")).waiting);
    await Promise.all([left.call("/go"), right.call("/go")]);
    await until(async () => (await left.call("/")).calls + (await right.call("/")).calls >= 1);
    const messages = () => db`select id,body,sender_kind from room_messages where user_id=${u} and room_id=${room} order by created_at,id`;
    assert.equal((await messages()).length, 1, "concurrent delivery saved two human messages");
    const receipt = await Promise.race([a, b, Bun.sleep(2500).then(() => null)]);
    assert.equal(receipt?.message?.body, post.body, "retry should return during the first turn");
    const get = () => right.room({ op: "get", room });
    assert.equal((await get()).agents[0].status, "working");
    await Promise.all([left.call("/answer"), right.call("/answer")]);
    assert.deepEqual(await a, await b);
    assert.equal((await left.call("/")).calls + (await right.call("/")).calls, 1);
    assert.deepEqual((await messages()).map((m) => m.sender_kind), ["human", "agent"]);
    console.log("Concurrent requests, early receipt and one reply verified");
    await add("writer");
    const [dying, living] = [left, right];
    await Promise.all([dying.call("/hold"), living.call("/hold")]);
    const hold = (handle: string) => ({ ...post, requestId: crypto.randomUUID(), body: "@" + handle + " hold" });
    const lost = dying.room(hold("coach")).catch(() => null);
    const slow = living.room(hold("writer"));
    await until(async () => (await dying.call("/")).calls === 1 && (await living.call("/")).calls === 1);
    const killed = Date.now();
    dying.proc.kill("SIGKILL");
    await dying.proc.exited;
    await lost;
    assert.equal(dying.proc.signalCode, "SIGKILL");
    const view = () => living.room({ op: "get", room });
    await until(async () => {
      const out = await view();
      assert.equal(out.agents[1].status, "working");
      return out.agents[0].status === "offline";
    }, 60000);
    const elapsed = Date.now() - killed;
    assert(elapsed <= 60000);
    assert.equal((await view()).messages.filter((m: any) => m.body === "@coach did not answer. You can ask again.").length, 1);
    await living.call("/answer");
    await slow;
    assert.equal((await view()).agents[1].status, "idle");
    assert.equal((await messages()).filter((m) => m.body === "Reply @writer hold").length, 1);
    console.log("Killed worker offline after", elapsed, "ms. Living worker completed.");
    // A replacement process only has the persisted rows.
    const remote = await start();
    await remote.call("/go");
    assert.deepEqual(await remote.room(post), receipt);
    assert.equal((await remote.call("/")).calls, 0);
    const late = remote.room(hold("coach"));
    await until(async () => (await remote.call("/")).calls === 1);
    const stop = { op: "stop", room, handle: "coach" };
    const stops = await Promise.all([living.room(stop), remote.room(stop)]);
    assert.deepEqual(stops.map((s) => s.stopped).sort(), [0, 1]);
    await remote.call("/answer");
    await late;
    assert(!(await messages()).some((m) => m.body === "Reply @coach hold"));
    console.log("Concurrent Stop counted once. No late row.");
    const old = await living.room({ op: "post", room, body: "@coach old browser" });
    assert.equal(old.results[0].message.body, "Reply @coach old browser");
    await sql("insforge/tests/rooms-once.sql");
    await sql("insforge/tests/rooms-wave3.sql");
    const one = crypto.randomUUID(), two = crypto.randomUUID();
    await db`insert into auth.users(id,email) values (${one},'cedar@example.invalid'),(${two},'pine@example.invalid')`;
    run("psql", "-X", "-h", root, "-p", "55439", "-U", "postgres", "-v", "owner_id=" + one,
      "-v", "other_id=" + two, "-f", "insforge/tests/updates-wave3.sql");
    const before = await messages();
    const [{ def }] = await db`select pg_get_functiondef('public.room_before_once(uuid,text,jsonb)'::regprocedure) as def`;
    await db`select room(${u},'set_status',jsonb_build_object('room',${room}::text,'handle','coach','status','working','turn_id',gen_random_uuid()))`;
    await sql("insforge/undo/rooms_once.sql");
    const [{ restored }] = await db`select pg_get_functiondef('public.room(uuid,text,jsonb)'::regprocedure) as restored`;
    assert.equal(restored, def.replace("public.room_before_once(", "public.room("));
    assert.deepEqual(await messages(), before);
    await sql(migration);
    assert.deepEqual(await messages(), before);
    await sql("insforge/tests/rooms-once.sql");
    console.log("SQL, Updates, migration / undo / migration and existing messages verified");
  } finally {
    for (const proc of workers) {
      if (proc.exitCode === null && !proc.signalCode) proc.kill();
      await proc.exited;
    }
    await db.close();
    run("pg_ctl", "-D", root, "-m", "fast", "-w", "stop");
  }
}
