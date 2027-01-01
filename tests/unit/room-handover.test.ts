// Stop all and the room's own Stop, at the moment one room agent hands over to the next. The real room engine and the
// real operations on a real local Postgres, held at that moment on two connections.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { stopEverything } from "../../apps/web/lib/server/ops/flow/stop-all";
import { postMessage, stopRoom } from "../../apps/web/lib/server/ops/rooms";
import { clearOldPipes } from "./launch-chrome";

const root = join(import.meta.dir, "../..");
const pg = [process.env.PG_BIN, "/usr/lib/postgresql/16/bin", "/opt/homebrew/opt/postgresql@16/bin"]
  .find((bin) => bin && existsSync(join(bin, "initdb")));
const person = "00000000-0000-4000-8000-0000000000a1";
const other = "00000000-0000-4000-8000-0000000000b1";

describe.skipIf(!pg)("a hand-over between room agents", () => {
  const home = mkdtempSync(join(tmpdir(), "hand-"));
  const command = (tool: string, ...args: string[]) => {
    const { success, stderr } = Bun.spawnSync([join(pg!, tool), ...args], { stdout: "ignore", stderr: "pipe" });
    if (!success) throw Error(`${tool}: ${stderr}`);
  };
  const connect = () => new SQL({ adapter: "postgres", path: `${home}/.s.PGSQL.55761`, username: "postgres", database: "postgres", max: 1 });
  let one: SQL;
  let two: SQL;
  let watch: SQL;
  const on = (sql: SQL): Rpc => async (name, { u, op, a }) =>
    (await sql.unsafe(`select public.${name}($1::uuid,$2,$3::text::jsonb) as out`, [u, op, JSON.stringify(a)]))[0].out;

  beforeAll(async () => {
    command("initdb", "-D", `${home}/data`, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
    command("pg_ctl", "-D", `${home}/data`, "-l", `${home}/log`, "-o", `-k '${home}' -h '' -p 55761 -c fsync=off`, "-w", "start");
    clearOldPipes();
    [one, two, watch] = [connect(), connect(), connect()];
    const file = (name: string) => readFileSync(join(root, name), "utf8");
    await one.unsafe(file("scripts/insforge-local/stub.sql")).simple();
    await one`set role project_admin`;
    for (const name of readdirSync(join(root, "insforge/migrations")).filter((f) => f.endsWith(".sql")).sort())
      await one.unsafe(file("insforge/migrations/" + name)).simple();
    await two`set role project_admin`;
    for (const u of [person, other])
      await one`insert into auth.users(id,email,email_verified) values (${u},${u + "@example.invalid"},true)`;
    await one`update public.account_gate set approval_status='approved' where user_id in (${person},${other})`;
  }, 60_000);
  afterAll(async () => {
    for (const sql of [one, two, watch]) await sql?.close();
    command("pg_ctl", "-D", `${home}/data`, "-m", "immediate", "stop");
    rmSync(home, { recursive: true });
  });

  /** A room in which coach hands over to writer, and writer answers. */
  async function place(u: string) {
    const db = on(one);
    const room = ((await db("room", { u, op: "create", a: { title: "Seeds" } })).room as { id: string }).id;
    for (const handle of ["coach", "writer"])
      await db("room", { u, op: "add_agent", a: { room, handle, display_name: handle, kind: "builtin" } });
    return room;
  }
  const asked: string[] = [];
  const adapters = {
    builtin: {
      kind: "builtin" as const,
      async send({ to }: { to: string }) {
        asked.push(to);
        return { kind: "final" as const, text: to === "coach" ? "@writer please sort the seeds" : "Sorted." };
      },
    },
  };
  const ask = (u: string, room: string, db: Rpc) => {
    asked.length = 0;
    return postMessage(u, { room, requestId: crypto.randomUUID(), sender: { kind: "human", handle: "you" }, body: "@coach begin" }, { db, adapters });
  };
  const state = async (room: string) => ({
    said: (await watch`select sender_handle from public.room_messages where room_id=${room} and sender_kind='agent' order by created_at`)
      .map((m: { sender_handle: string }) => m.sender_handle),
    open: (await watch`select handle from public.room_agents where room_id=${room} and (turns<>'{}' or status='working')`).length,
  });

  const stops: Record<string, (room: string) => Promise<unknown>> = {
    "Stop all": () => stopEverything(on(two), person, false),
    "the room's own Stop": (room) => stopRoom(person, room, { db: on(two), adapters: {} }),
    "Stop for the next agent": (room) => stopRoom(person, room, { db: on(two), adapters: {} }, "writer"),
  };
  const starts = (op: unknown, a: Record<string, unknown>) => op === "set_status" && a.handle === "writer" && a.status === "working";
  const answers = (op: unknown, a: Record<string, unknown>) => op === "post" && a.sender_handle === "coach";

  /** Does this step while its locks are held, and lets Stop arrive and wait behind it. */
  async function stopBehind(run: () => Promise<Record<string, unknown>>, stop: () => Promise<unknown>) {
    await one`begin`;
    const out = await run();
    const stopping = stop();
    for (let i = 0; ; i++) {
      const [{ n }] = await watch`select count(*)::int as n from pg_stat_activity where wait_event_type='Lock'`;
      if (n) break;
      if (i > 500) throw Error("Stop did not wait");
      await Bun.sleep(5);
    }
    await one`commit`;
    await stopping;
    return out;
  }

  for (const [name, stop] of Object.entries(stops)) {
    const moments: Record<string, (room: string) => Rpc> = {
      "after the answer and before the next one starts": (room) => async (part, args) => {
        if (starts(args.op, args.a as never)) await stop(room);
        return on(one)(part, args);
      },
      "while the answer is being saved": (room) => (part, args) =>
        answers(args.op, args.a as never) ? stopBehind(() => on(one)(part, args), () => stop(room)) : on(one)(part, args),
      "while the next one is being started": (room) => (part, args) =>
        starts(args.op, args.a as never) ? stopBehind(() => on(one)(part, args), () => stop(room)) : on(one)(part, args),
    };
    for (const [moment, held] of Object.entries(moments))
      test(`${name} wins ${moment}`, async () => {
        const room = await place(person);
        const out = await ask(person, room, held(room));
        expect(await state(room)).toEqual({ said: ["coach"], open: 0 });
        // Before it began, it is not even asked.
        if (moment !== "while the next one is being started") expect(asked).toEqual(["coach"]);
        expect(out.ok && out.followUps.map((f) => f.ok && f.results.map((r) => r.outcome))).toEqual([["stopped"]]);
        // A new turn of the person goes on as always, with its hand-over.
        await ask(person, room, on(one));
        expect(await state(room)).toEqual({ said: ["coach", "coach", "writer"], open: 0 });
      });
  }

  test("a stop elsewhere, for the agent that has answered, or of another person ends nothing here", async () => {
    const [room, next, foreign] = [await place(person), await place(person), await place(other)];
    const elsewhere = async () => {
      await stopRoom(person, next, { db: on(two), adapters: {} });
      await stopRoom(person, room, { db: on(two), adapters: {} }, "coach");
      await stopEverything(on(two), other, false);
      await stopRoom(other, room, { db: on(two), adapters: {} });
    };
    await ask(person, room, async (part, args) => {
      if (starts(args.op, args.a as never)) await elsewhere();
      return on(one)(part, args);
    });
    expect(await state(room)).toEqual({ said: ["coach", "writer"], open: 0 });
    await ask(other, foreign, async (part, args) => {
      if (starts(args.op, args.a as never)) await stops["Stop all"](room);
      return on(one)(part, args);
    });
    expect(await state(foreign)).toEqual({ said: ["coach", "writer"], open: 0 });
  });

  test("only the server can use the new steps, and the undo brings back the old ones", async () => {
    for (const f of ["room", "flow_jobs", "room_before_handover", "jobs_before_handover"])
      for (const who of ["anon", "authenticated"])
        expect((await watch.unsafe(`select has_function_privilege('${who}','public.${f}(uuid,text,jsonb)','execute') as open`))[0].open).toBe(false);
    const names = async () => (await watch`select proname from pg_proc where proname in ('room_before_handover','jobs_before_handover')`).length;
    const file = (name: string) => readFileSync(join(root, "insforge", name), "utf8");
    await one.unsafe(file("undo/room_handover.sql")).simple();
    expect(await names()).toBe(0);
    await one.unsafe(file("migrations/20270103127300_room-handover.sql")).simple();
    expect(await names()).toBe(2);
    const room = await place(person);
    await ask(person, room, on(one));
    expect(await state(room)).toEqual({ said: ["coach", "writer"], open: 0 });
  });
});
