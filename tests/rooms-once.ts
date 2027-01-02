// bun tests/rooms-once.ts — two HTTP workers, one throwaway Postgres 16. No hosted services.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import type { Rpc } from "../apps/web/lib/server/ops/connect";
import { autoPatchBrief } from "../apps/web/lib/server/ops/room-brief";
import { decideApproval, type EngineDeps, postMessage, roomsRoute, runningIn, stopRoom } from "../apps/web/lib/server/ops/rooms";
import { parseTempoBlocks } from "../packages/utils/src/blocks";

const [, , socket, owner] = Bun.argv;
const connect = (path: string) => new SQL({ adapter: "postgres", path, username: "postgres", database: "postgres", max: 1 });

if (socket) {
  const db = connect(socket);
  await db`set role project_admin`;
  const gate = Promise.withResolvers<void>();
  let answer = Promise.withResolvers<void>();
  let waiting = false;
  let calls = 0, renewals = 0;
  const rpc: Rpc = async (name, { u, op, a }) => {
    assert.equal(name, "room");
    const input = a as Record<string, unknown>;
    // The live writer loses two renewals after its initial reservation check.
    if (op === "heartbeat" && input.handle === "writer" && [2, 3].includes(++renewals))
      throw new Error("Missed renewal");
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
      return Response.json({ waiting, calls, renewals });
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
  // Every write of a send and of a yes, one after another: it does not arrive, or only its reply gets lost, once, twice
  // or until the request ends. Then the same send or the same yes comes again. One agent is asked, exactly once.
  const replies = async () => {
    // A person of their own, so that the later counts of answering agents stay as they were.
    const person = crypto.randomUUID();
    await db`insert into auth.users(id,email,email_verified) values (${person},'brook@example.invalid',true)`;
    await db`update account_gate set approval_status='approved' where user_id=${person}`;
    const real: Rpc = async (_, { op, a }) =>
      (await db`select room(${person},${op},${JSON.stringify(a)}::text::jsonb) as result`)[0].result;
    let tried = 0, told = 0;
    const room = (await real("room", { op: "create", a: { title: "Losses" } })).room as { id: string };
    await real("room", { op: "add_agent", a: { room: room.id, handle: "reed", display_name: "Reed", kind: "builtin" } });
    const one = async (kind: "send" | "card" | "yes", at: number, arrives: boolean, burst: number) => {
      const requestId = crypto.randomUUID();
      const asked: string[] = [];
      const deps = (link: Rpc): EngineDeps => ({ db: link, adapters: { builtin: { kind: "builtin", async send(env) {
        asked.push(env.turnId as string);
        return { kind: "final", text: "Done." };
      } } } });
      let card = "";
      if (kind === "yes") {
        const a = { room: room.id, reason: "send", payload: { from: "human", to: "reed", verb: "instruct", text: "Water it" } };
        card = ((await real("room", { op: "approval_add", a })).approval as { id: string }).id;
      }
      const go = (link: Rpc) => kind === "yes" ? decideApproval(person, { id: card, decision: "approved" }, deps(link))
        : postMessage(person, { room: room.id, sender: { kind: "human", handle: "human" }, body: "@reed hello", requestId, verb: kind === "card" ? "instruct" : "chat" }, deps(link));
      let n = 0, over = false, hit = "";
      const first = await go(async (name, args) => {
        const mine = over ? 0 : ++n;
        const lose = mine >= at && mine < at + burst;
        if (lose) hit ||= String(args.op) + ((args.a as object) && "start" in (args.a as object) ? " start" : "");
        if (lose && !arrives) throw Error("not arrived");
        const out = await real(name, args);
        if (lose) throw Error("reply lost");
        return out;
      }).then((out) => (out.ok ? "ok" : out.error), (error: Error) => error.message);
      over = true;
      if (!hit) return false;
      tried++;
      const label = `${kind}, write ${at} (${hit}), ${arrives ? "reply lost" : "not arrived"} x${burst}: first ${first}`;
      // The same again until it is settled, as a person or the screen does.
      let last = "";
      for (let again = 0; again < 4 && last !== "ok" && last !== "already_decided"; again++)
        last = await go(real).then((out) => (out.ok ? "ok" : out.error), (error: Error) => error.message);
      assert(last === "ok" || last === "already_decided", label + ", then " + last);
      if (kind === "card") {
        const cards = await db`select 1 from room_approvals a join room_messages m on m.id=a.message_id where m.request_id=${requestId}`;
        assert.deepEqual([cards.length, asked.length], [1, 0], label);
        await db`update room_approvals set status='declined' where room_id=${room.id} and status='pending'`;
      } else if (asked.length === 0) {
        // Never in silence: this send said in the room that its agent could not start.
        const [{ n: notes }] = await db`select count(*)::int as n from room_messages where room_id=${room.id} and body='@reed could not start. You can ask again.'`;
        assert.deepEqual([kind, notes], ["send", ++told], label);
      } else assert.equal(asked.length, 1, label + ", asked " + asked.length);
      if (kind !== "yes") {
        const rows = await db`select 1 from room_messages where room_id=${room.id} and request_id=${requestId}`;
        assert.equal(rows.length, 1, label + ", messages " + rows.length);
      } else {
        await until(async () => (await db`select 1 from room_approvals where id=${card} and status='approved' and (turn_id is null or turn_asked)`).length === 1);
      }
      console.log("OK", label + ", then " + last);
      return true;
    };
    for (const kind of ["send", "card", "yes"] as const)
      for (const arrives of [true, false])
        for (const burst of [1, 2, Infinity])
          for (let at = 1; await one(kind, at, arrives, burst); at++);
    assert(tried > 50);
    // A yes is saved and its server dies before it asks the agent. The send comes again, then the yes. The send keeps
    // to its own turn, and the yes still asks once: for a card of the rule table, and for an agent that asked.
    for (const needs of ["rule", "agent"] as const) {
      await db`update room_approvals set status='declined' where room_id=${room.id} and status='pending'`;
      const asked: string[] = [];
      const requestId = crypto.randomUUID();
      const deps = (link: Rpc): EngineDeps => ({ db: link, adapters: { builtin: { kind: "builtin", async send(env) {
        asked.push(env.text);
        return needs === "agent" && asked.length === 1
          ? { kind: "needs_you", text: "Go on?", approval: { reason: "send", message: "Go on?" } }
          : { kind: "final", text: "Done." };
      } } } });
      const send = () => postMessage(person, { room: room.id, sender: { kind: "human", handle: "human" }, body: "@reed prepare",
        requestId, verb: needs === "rule" ? "instruct" : "chat" }, deps(real));
      assert((await send()).ok);
      const cards = () => db`select id,status from room_approvals where room_id=${room.id} and status='pending'`;
      const [{ id }] = await cards();
      const dead = new Promise<never>(() => {});
      const saved = Promise.withResolvers<void>();
      void decideApproval(person, { id, decision: "approved" }, deps(async (name, args) => {
        if (args.op === "heartbeat") saved.resolve();
        return args.op === "heartbeat" ? dead : real(name, args);
      }));
      await saved.promise;
      assert((await send()).ok);
      assert.equal((await cards()).length, 0, "a replayed send made a card");
      assert.equal(asked.length, needs === "agent" ? 1 : 0, "a replayed send used the turn of a yes");
      assert((await decideApproval(person, { id, decision: "approved" }, deps(real))).ok);
      assert((await send()).ok);
      assert.deepEqual(asked, needs === "agent" ? ["@reed prepare", "Approved by you. Go on?"] : ["@reed prepare"]);
      assert.equal((await cards()).length, 0);
      console.log("OK a send and a yes keep their own turns,", needs);
    }
    // Two requests for one send overlap, and neither knows how its start went. Nobody may say "ok" before the agent is
    // known to be asked or the room says something. Whoever comes next asks it, once.
    for (const owner of ["retry", "first", "elsewhere, silent", "elsewhere, asks"] as const) {
      const asked: string[] = [];
      const requestId = crypto.randomUUID();
      const send = (link: Rpc) => postMessage(person, { room: room.id, sender: { kind: "human", handle: "human" }, body: "@reed race", requestId },
        { db: link, adapters: { builtin: { kind: "builtin", async send(env) {
          asked.push(env.turnId as string);
          return { kind: "final", text: "Done." };
        } } } }).then((out) => (out.ok ? "ok" : out.error), (error: Error) => error.message);
      const is = (args: Record<string, unknown>, what: "start" | "notice") => {
        const a = args.a as Record<string, unknown>;
        return what === "start" ? a.start === true : args.op === "post" && a.status === "failed";
      };
      // Takes the turn, but both replies are lost, and its notice does not arrive.
      const takes: Rpc = async (name, args) => {
        if (is(args, "notice")) throw Error("not arrived");
        const out = await real(name, args);
        if (is(args, "start")) throw Error("reply lost");
        return out;
      };
      // No start arrives. Its notice does, and the database refuses it because the other one has the turn.
      let refused = 0;
      const cannot: Rpc = async (name, args) => {
        if (is(args, "start")) throw Error("not arrived");
        const out = await real(name, args);
        if (is(args, "notice") && out.error === "stopped") refused++;
        return out;
      };
      const foreign = { room: room.id, handle: "reed", turn_id: "", worker: crypto.randomUUID() };
      let other = "", first = "";
      if (owner === "first")
        first = await send(async (name, args) => {
          if (is(args, "notice")) other ||= await send(cannot);
          return takes(name, args);
        });
      else
        first = await send(async (name, args) => {
          if (!is(args, "start")) return cannot(name, args);
          if (owner === "retry") other ||= await send(takes);
          else if (!foreign.turn_id) {
            foreign.turn_id = (args.a as { turn_id: string }).turn_id;
            await real(name, { op: "heartbeat", a: { ...foreign, start: true } });
            if (owner === "elsewhere, asks") await real(name, { op: "heartbeat", a: foreign });
          }
          return owner === "retry" ? cannot(name, args) : real(name, args);
        });
      const mine = async () => (await db`select m.sender_kind,m.body from room_messages m where m.room_id=${room.id}
        and m.created_at >= (select created_at from room_messages where request_id=${requestId}) order by m.created_at,m.id`).map((m) => m.sender_kind);
      const label = `overlap, the turn is with ${owner}: first "${first}", other "${other}"`;
      assert.deepEqual([await mine(), asked.length], [["human"], 0], label);
      if (owner === "elsewhere, asks") assert.equal(first, "ok", label);
      else assert(first !== "ok" && other !== "ok", label);
      if (owner === "retry" || owner === "first") {
        assert(refused > 0, label);
        assert.equal(await send(real), "ok", label);
        assert.equal(await send(real), "ok", label);
        assert.deepEqual([await mine(), asked.length], [["human", "agent"], 1], label);
      } else {
        // The other server answers after all. Then the send is done, and nobody asks again.
        assert((await real("room", { op: "post", a: { ...foreign, sender_kind: "agent", sender_handle: "reed", verb: "report", body: "Done." } })).message);
        assert.equal(await send(real), "ok", label);
        assert.equal(asked.length, 0, label);
      }
      console.log("OK", label);
    }
    // Everything the database can answer instead of a yes, read from its own functions, so that a new one is noticed here.
    const source = (await db`select string_agg(prosrc,'') as all from pg_proc where pronamespace='public'::regnamespace
      and proname in ('room','room_before_brief','room_before_once','room_yes')`)[0].all as string;
    const codes = [...new Set([...source.matchAll(/"error":"(\w+)"|'error','(\w+)'/g)].map((m) => m[1] ?? m[2]))].sort();
    const flags = [...new Set([...source.matchAll(/'ok',false,'(\w+)'/g)].map((m) => m[1]))].sort();
    assert.deepEqual(codes, ["again", "already_decided", "changed", "handle_taken", "no_agent", "no_room", "request_conflict", "stopped", "unknown_job", "unknown_message", "unknown_sender"]);
    assert.deepEqual(flags, ["approval", "archived", "conflict", "room"]);
    const refusals: (Record<string, unknown> | null)[] = [
      null, // an exception: no right, a bad value, or nothing found
      { ok: false }, {}, { ok: false, archived: true }, { ok: false, conflict: true, brief: null }, { ok: false, approval: null },
      { ok: false, room: null, agent: null, message: null, brief: null, approval: null }, { error: "not known yet" },
      ...codes.map((error) => ({ ok: false, error })),
    ];
    // One send or one yes in a room of its own, with something in the way of its writes, and then again without.
    const settled = ["asked", "answered", "notice", "stopped"];
    // Each has a person of its own, so that all of them can run side by side.
    const people: string[] = [];
    // One connection takes one question at a time.
    let line: Promise<unknown> = Promise.resolve();
    const ask = (text: TemplateStringsArray, ...values: unknown[]) => {
      const answer = line.then(() => db(text, ...values));
      line = answer.catch(() => undefined);
      return answer;
    };
    const meet = async (kind: "send" | "yes", label: string, way: (real: Rpc, room: string, who: string) => Rpc, after?: (real: Rpc, room: string, who: string) => Promise<void>) => {
      const who = crypto.randomUUID();
      people.push(who);
      await ask`insert into auth.users(id,email,email_verified) values (${who},${who + "@example.invalid"},true)`;
      await ask`update account_gate set approval_status='approved' where user_id=${who}`;
      const real: Rpc = async (_, { op, a }) =>
        (await ask`select room(${who},${op},${JSON.stringify(a)}::text::jsonb) as result`)[0].result;
      const place = ((await real("room", { op: "create", a: { title: "Refusals" } })).room as { id: string }).id;
      await real("room", { op: "add_agent", a: { room: place, handle: "reed", display_name: "Reed", kind: "builtin" } });
      const requestId = crypto.randomUUID();
      let calls = 0;
      const deps = (link: Rpc): EngineDeps => ({ db: link, adapters: { builtin: { kind: "builtin", async send() {
        calls++;
        return { kind: "final", text: "Done." };
      } } } });
      const payload = { from: "human", to: "reed", verb: "instruct", text: "Water it" };
      const id = kind === "yes" ? ((await real("room", { op: "approval_add", a: { room: place, reason: "send", payload } })).approval as { id: string }).id : "";
      const go = (link: Rpc) => (kind === "yes" ? decideApproval(who, { id, decision: "approved" }, deps(link))
        : postMessage(who, { room: place, sender: { kind: "human", handle: "human" }, body: "@reed hello", requestId }, deps(link)))
        .then((out) => (out.ok ? "ok" : out.error), (error: Error) => error.message);
      const ways = async () => Object.values(((await ask`select turns from room_messages where room_id=${place} and request_id=${requestId}`)[0]?.turns ?? {}) as object);
      const card = async () => (await ask`select status from room_approvals where id=${id}`)[0].status as string;
      const first = await go(way(real, place, who));
      const early = calls;
      // Ok is only said when the database itself says that this is done.
      if (first === "ok" && kind === "send") assert((await ways()).every((w) => settled.includes(w as string)), `${label}: false ok, ${await ways()}`);
      if (first === "ok" && kind === "yes") assert.equal(calls, 1, `${label}: a yes without a call`);
      if (first !== "ok" && kind === "yes" && !early) assert.notEqual(await card(), "declined", label);
      const before = kind === "yes" ? await card() : "";
      await after?.(real, place, who);
      let last = "";
      for (let again = 0; again < 4 && !["ok", "already_decided", "no_agent"].includes(last); again++) last = await go(real);
      assert(calls <= 1, `${label}: ${calls} calls`);
      return { first, last, early, calls, before, ways: kind === "send" ? await ways() : [], card: kind === "yes" ? await card() : "" };
    };
    const cases: Promise<void>[] = [];
    for (const kind of ["send", "yes"] as const)
      for (const refusal of refusals)
        // Instead of the first, second, … write, and of all after it until the request ends.
        for (let at = 1; at <= (kind === "send" ? 4 : 5); at++) {
          const label = `${kind}, write ${at} and all after it answer ${JSON.stringify(refusal)}`;
          cases.push(meet(kind, label, (link) => {
            let n = 0;
            return async (name, args) => {
              if (["get", "approval"].includes(args.op as string) || ++n < at) return link(name, args);
              if (!refusal) throw Error("refused");
              return refusal;
            };
          }).then((out) => assert(out.calls === 1 || (kind === "send" && (out.ways[0] === "notice" || out.ways[0] === "stopped")), label + JSON.stringify(out))));
        }
    await Promise.all(cases);
    console.log("OK", cases.length, "refused writes: no false ok, and never a second call");
    // The same from real events, at each moment of a start: also when the refusal that follows gets lost once.
    const events: Record<string, [(real: Rpc, room: string, who: string) => Promise<unknown>, ((real: Rpc, room: string, who: string) => Promise<void>)?]> = {
      archive: [(real, r) => real("room", { op: "archive", a: { id: r } }), async (real, r) => void await real("room", { op: "unarchive", a: { id: r } })],
      stop: [(real, r) => real("room", { op: "stop", a: { room: r } })],
      remove: [(real, r) => real("room", { op: "remove_agent", a: { room: r, handle: "reed" } })],
      expire: [(_, r) => ask`update room_agents set turns=(select jsonb_object_agg(k,clock_timestamp()-interval '1 second') from jsonb_object_keys(turns) k) where room_id=${r} and turns<>'{}'`],
      revoke: [(_, _r, who) => ask`update account_gate set approval_status='pending' where user_id=${who}`, async (_, _r, who) => void await ask`update account_gate set approval_status='approved' where user_id=${who}`],
    };
    const moments: Promise<string>[] = [];
    for (const kind of ["send", "yes"] as const)
      for (const [event, [happens, undo]] of Object.entries(events))
        for (const moment of ["before the start", "after the start"] as const)
          for (const lost of ["nothing", "one refusal", "every start"] as const) {
            const label = `${kind}, ${event} ${moment}, ${lost} lost`;
            // A start that never arrives has no moment after it.
            if (moment === "after the start" && lost === "every start") continue;
            let done = false, losses = 0;
            moments.push(meet(kind, label, (link, room, who) => async (name, args) => {
              const a = args.a as Record<string, unknown>;
              const beat = args.op === "heartbeat" && !a.release;
              if (beat && !done && moment === "before the start") { done = true; await happens(link, room, who); }
              if (beat && lost === "every start") throw Error("not arrived");
              const answer = await link(name, args);
              if (beat && !done) { done = true; await happens(link, room, who); return answer; }
              if (beat && done && lost === "one refusal" && !losses++) throw Error("reply lost");
              return answer;
            }, undo).then((out) => {
            assert.equal(out.early, 0, label + ": an agent was asked although its turn had ended");
            if (kind === "yes") {
              assert.notEqual(out.first, "ok", label);
              // Without the right, and in an archived room, the card comes back with the next look at the room.
              if (event !== "archive" && event !== "revoke") assert.equal(out.before, "pending", label + ": the card is gone");
              assert.equal(out.calls, event === "remove" ? 0 : 1, label + JSON.stringify(out));
            } else if (out.calls === 0) assert(["notice", "stopped"].includes(out.ways[0] as string), label + JSON.stringify(out));
            return `OK ${label}: first ${out.first}, then ${out.last}, calls ${out.calls}`;
            }));
          }
    for (const text of await Promise.all(moments)) console.log(text);
    // Stop comes after a yes is saved and before its agent is asked. Nobody is asked, the card waits, and that is the answer.
    {
      const payload = { from: "human", to: "reed", verb: "instruct", text: "Water it" };
      const card = (await real("room", { op: "approval_add", a: { room: room.id, reason: "send", payload } })).approval as { id: string };
      let calls = 0;
      const yes = (link: Rpc) => decideApproval(person, { id: card.id, decision: "approved" }, { db: link, adapters: { builtin: {
        kind: "builtin", async send() { calls++; return { kind: "final", text: "Done." }; } } } });
      const out = await yes(async (name, args) => {
        const done = await real(name, args);
        if ((args.a as Record<string, unknown>).start) await real("room", { op: "stop", a: { room: room.id } });
        return done;
      });
      assert.deepEqual([out, calls], [{ ok: false, error: "not_saved" }, 0]);
      assert.equal((await yes(real)).ok, true);
      assert.equal(calls, 1);
      console.log("OK Stop before the agent is asked leaves the card");
    }
    // The database has confirmed both answers of a start, and the last one is still on its way. Stop is pressed and saved
    // before it arrives: nobody is asked. Without Stop the same slow start asks once. Nothing stays listed as running.
    for (const kind of ["send", "yes"] as const)
      for (const stop of [true, false]) {
        const place = ((await real("room", { op: "create", a: { title: "Slow" } })).room as { id: string }).id;
        await real("room", { op: "add_agent", a: { room: place, handle: "reed", display_name: "Reed", kind: "builtin" } });
        let calls = 0, beats = 0, stopped = -1;
        const slow: Rpc = async (name, args) => {
          const answer = await real(name, args);
          if (args.op !== "heartbeat" || ++beats !== 2) return answer;
          assert.equal(answer.ok, true);
          assert.equal(runningIn(place), 1, "Stop cannot find a turn that is starting");
          if (stop) stopped = (await stopRoom(person, place, { db: real, adapters: {} })).stopped;
          await Bun.sleep(100);
          return answer;
        };
        const deps: EngineDeps = { db: slow, adapters: { builtin: { kind: "builtin", async send() { calls++; return { kind: "final", text: "Done." }; } } } };
        const payload = { from: "human", to: "reed", verb: "instruct", text: "Water it" };
        const out = kind === "send"
          ? await postMessage(person, { room: place, sender: { kind: "human", handle: "human" }, body: "@reed hello", requestId: crypto.randomUUID() }, deps)
          : await decideApproval(person, { id: ((await real("room", { op: "approval_add", a: { room: place, reason: "send", payload } })).approval as { id: string }).id, decision: "approved" }, deps);
        const label = `${kind}, slow confirmation, ${stop ? "Stop" : "no Stop"}`;
        assert.deepEqual([calls, stopped], stop ? [0, 1] : [1, -1], label);
        assert(out.ok && out.results[0].outcome === (stop ? "stopped" : "reply"), label);
        const said = (await db`select body from room_messages where room_id=${place} and sender_kind<>'human'`).map((m) => m.body);
        assert.deepEqual(said, [stop ? "Stopped." : "Done."], label);
        assert.equal(runningIn(place), 0, label);
        console.log("OK", label + ", calls", calls);
      }
    // The write that opens a turn is saved, its reply gets lost, and Stop ends the turn. It is not opened a second time.
    for (const kind of ["yes", "send without an id"] as const) {
      const place = ((await real("room", { op: "create", a: { title: "Once" } })).room as { id: string }).id;
      await real("room", { op: "add_agent", a: { room: place, handle: "reed", display_name: "Reed", kind: "builtin" } });
      let calls = 0;
      const adapters: EngineDeps["adapters"] = { builtin: { kind: "builtin", async send() { calls++; return { kind: "final", text: "Done." }; } } };
      const said = async () => (await db`select body from room_messages where room_id=${place} and sender_kind<>'human' order by created_at`).map((m) => m.body);
      const payload = { from: "human", to: "reed", verb: "instruct", text: "Water it" };
      const id = ((await real("room", { op: "approval_add", a: { room: place, reason: "send", payload } })).approval as { id: string }).id;
      for (const stop of [true, false]) {
        let writes = 0;
        calls = 0;
        const lossy: Rpc = async (name, args) => {
          const a = args.a as Record<string, unknown>;
          const answer = await real(name, args);
          if (!(args.op === "decide" || (args.op === "set_status" && a.status === "working"))) return answer;
          writes++;
          if (writes > 1) return answer;
          if (stop) await stopRoom(person, place, { db: real, adapters: {} });
          throw Error("reply lost");
        };
        const first = await (kind === "yes" ? decideApproval(person, { id, decision: "approved" }, { db: lossy, adapters })
          : postMessage(person, { room: place, sender: { kind: "human", handle: "human" }, body: "@reed hello" }, { db: lossy, adapters }))
          .then((out) => (out.ok ? "ok" : out.error), (error: Error) => error.message);
        const label = `${kind}, its first write lost, ${stop ? "then Stop" : "no Stop"}: ${first}`;
        assert.deepEqual([writes, calls, first], stop ? [1, 0, "reply lost"] : [1, 1, "ok"], label);
        if (kind === "yes") assert.equal((await db`select status from room_approvals where id=${id}`)[0].status, stop ? "pending" : "approved", label);
        console.log("OK", label);
      }
    }
    // The agent leaves between the look at the room and the send. The send is saved with a word about it, and is done.
    for (const left of ["one", "one of two"] as const) {
      const place = ((await real("room", { op: "create", a: { title: "Left" } })).room as { id: string }).id;
      await real("room", { op: "add_agent", a: { room: place, handle: "reed", display_name: "Reed", kind: "builtin" } });
      let calls = 0;
      const adapters: EngineDeps["adapters"] = { builtin: { kind: "builtin", async send() { calls++; return { kind: "final", text: "Done." }; } } };
      const said = async () => (await db`select body from room_messages where room_id=${place} and sender_kind<>'human' order by created_at`).map((m) => m.body);
      if (left === "one of two") await real("room", { op: "add_agent", a: { room: place, handle: "fern", display_name: "Fern", kind: "builtin" } });
      const requestId = crypto.randomUUID();
      const send = (link: Rpc) => postMessage(person, { room: place, sender: { kind: "human", handle: "human" }, body: left === "one" ? "@reed hello" : "@reed @fern hello", requestId }, { db: link, adapters })
        .then((out) => (out.ok ? "ok" : out.error), (error: Error) => error.message);
      let gone = false;
      const first = await send(async (name, args) => {
        if (args.op === "post" && !gone) { gone = true; await real("room", { op: "remove_agent", a: { room: place, handle: "reed" } }); }
        return real(name, args);
      });
      const label = `${left} left before the send: ${first}`;
      assert.deepEqual([first, await send(real), calls], ["ok", "ok", left === "one" ? 0 : 1], label);
      assert.deepEqual(await said(), ["@reed was removed before it answered.", ...(left === "one" ? [] : ["Done."])], label);
      console.log("OK", label);
    }
    // "Asked" is saved, both confirmations get lost, the release fails too, and the agent is never called. Then the turn
    // runs out. The yes stays used up, and one new card waits. Only a new yes to it asks the agent, once.
    for (const needs of ["rule", "hop", "agent"] as const)
      for (const between of ["nothing", "another server tries again"] as const) {
        const place = ((await real("room", { op: "create", a: { title: "Ran out" } })).room as { id: string }).id;
        await real("room", { op: "add_agent", a: { room: place, handle: "reed", display_name: "Reed", kind: "builtin" } });
        const asked: string[] = [];
        const adapters: EngineDeps["adapters"] = { builtin: { kind: "builtin", async send(env) { asked.push(env.text); return { kind: "final", text: "Done." }; } } };
        const payload = needs === "agent" ? { from: "reed", message: "Water it?" } : { from: "human", to: "reed", verb: "instruct", text: "Water it", complete: true };
        const first = (await real("room", { op: "approval_add", a: { room: place, reason: needs === "hop" ? "hop_limit" : "send", payload } })).approval as { id: string };
        const yes = (id: string, link: Rpc = real) => decideApproval(person, { id, decision: "approved" }, { db: link, adapters })
          .then((out) => (out.ok ? "ok" : out.error), (error: Error) => error.message);
        const label = `${needs}, asked is saved, both confirmations and the release are lost, then ${between}, then the turn runs out`;
        let confirmations = 0, releases = 0;
        assert.equal(await yes(first.id, async (name, args) => {
          const a = args.a as Record<string, unknown>;
          if (a.release) { releases++; throw Error("not arrived"); }
          const answer = await real(name, args);
          if (args.op === "heartbeat" && !a.start) { assert.equal(answer.ok, true); confirmations++; throw Error("reply lost"); }
          return answer;
        }), "reply lost", label);
        const [card] = await db`select status,turn_asked from room_approvals where id=${first.id}`;
        assert.deepEqual([confirmations, releases, asked.length, card], [2, 1, 0, { status: "approved", turn_asked: true }], label);
        // A server that did not start this turn cannot know whether the agent was called, so it does not call it.
        if (between !== "nothing") {
          const other = Bun.spawn([process.execPath, import.meta.path, path, person], { stdout: "pipe", stderr: "inherit" });
          workers.push(other);
          const port = new TextDecoder().decode((await other.stdout.getReader().read()).value).trim();
          const ask = async (url: string, data: object) => (await fetch(`http://127.0.0.1:${port}${url}`, { method: "POST",
            headers: { "content-type": "application/json", "x-tempo-session": "1" }, body: JSON.stringify(data) })).json() as Promise<{ error?: string; calls?: number }>;
          assert.equal((await ask("/api/rooms", { op: "decide", id: first.id, decision: "approved" })).error, "already_decided", label);
          assert.equal((await ask("/calls", {})).calls, 0, label);
          other.kill();
        }
        await db`update room_agents set turns=(select jsonb_object_agg(k,clock_timestamp()-interval '1 second') from jsonb_object_keys(turns) k) where room_id=${place}`;
        // Both ways to look give back the same one new card.
        const waits = async () => (await real("room", { op: "approvals", a: { room: place } })).approvals as { id: string; reason: string; payload: object }[];
        await real("room", { op: "get", a: { id: place } });
        const cards = await waits();
        assert.deepEqual(cards.map((c) => [c.id !== first.id, c.reason, c.payload]), [[true, needs === "hop" ? "hop_limit" : "send", payload]], label + ": nothing to say yes to");
        assert.equal(await yes(first.id), "already_decided", label);
        assert.equal(asked.length, 0, label + ": the used yes asked the agent");
        assert.equal(await yes(cards[0].id), "ok", label);
        assert.equal(await yes(cards[0].id), "already_decided", label);
        assert.deepEqual([asked, await waits()], [[needs === "agent" ? "Approved by you. Water it?" : "Water it"], []], label);
        console.log("OK", label);
      }
    // An asked turn has run out. What the person does then comes first: no card for Stop, for an agent that is gone, or in
    // an archived room. Once that room is open again, its card comes, if its agent is still there.
    for (const does of ["Stop", "removes the agent", "archives", "archives, opens it and removes the agent"] as const)
      for (const by of ["to", "from"] as const) {
        const place = ((await real("room", { op: "create", a: { title: "Ran out, then" } })).room as { id: string }).id;
        const agent = ((await real("room", { op: "add_agent", a: { room: place, handle: "reed", display_name: "Reed", kind: "builtin" } })).agent as { id: string }).id;
        const { id } = (await real("room", { op: "approval_add", a: { room: place, reason: "send", payload: { [by]: "reed", text: "Water it" } } })).approval as { id: string };
        const turn = { room: place, handle: "reed", turn_id: crypto.randomUUID(), worker: "one" };
        await real("room", { op: "decide", a: { id, decision: "approved", turn: { agent_id: agent, turn_id: turn.turn_id } } });
        await real("room", { op: "heartbeat", a: { ...turn, start: true } });
        assert.equal((await real("room", { op: "heartbeat", a: turn })).ok, true);
        await db`update room_agents set turns=jsonb_build_object(${turn.turn_id}::text,clock_timestamp()-interval '1 second') where id=${agent}`;
        const label = `an asked turn has run out, then the person: ${does} (${by})`;
        const cards = async () => {
          await real("room", { op: "get", a: { id: place } });
          await real("room", { op: "approvals", a: {} });
          return (await db`select 1 from room_approvals where room_id=${place} and status='pending'`).length;
        };
        if (does === "Stop") assert.deepEqual(await stopRoom(person, place, { db: real, adapters: {} }), { stopped: 1 }, label);
        if (does.startsWith("archives")) await real("room", { op: "archive", a: { id: place } });
        if (does === "removes the agent") assert.equal((await real("room", { op: "remove_agent", a: { room: place, handle: "reed" } })).ok, true);
        assert.equal(await cards(), 0, label + ": a card that nobody can use");
        assert.equal(await cards(), 0, label);
        assert.equal((await db`select status from room_approvals where id=${id}`)[0].status, "approved", label);
        if (does.startsWith("archives")) {
          await real("room", { op: "unarchive", a: { id: place } });
          if (does !== "archives") assert.equal((await real("room", { op: "remove_agent", a: { room: place, handle: "reed" } })).ok, true);
          assert.equal(await cards(), does === "archives" ? 1 : 0, label + ", then opens the room again");
          assert.equal(await cards(), does === "archives" ? 1 : 0, label);
        }
        console.log("OK", label);
      }
    // The list of cards and the person's Stop or removal meet at a turn that has run out. Whoever comes first ends it, and
    // the other one finds nothing to end: either one new card and "did not answer", or the person's own end and no card.
    for (const first of ["list", "person"] as const)
      for (const does of ["Stop", "removal"] as const) {
        const place = ((await real("room", { op: "create", a: { title: "Both orders" } })).room as { id: string }).id;
        const agent = ((await real("room", { op: "add_agent", a: { room: place, handle: "reed", display_name: "Reed", kind: "builtin" } })).agent as { id: string }).id;
        const { id } = (await real("room", { op: "approval_add", a: { room: place, reason: "send", payload: { to: "reed", text: "Water it" } } })).approval as { id: string };
        const turn = { room: place, handle: "reed", turn_id: crypto.randomUUID(), worker: "one" };
        await real("room", { op: "decide", a: { id, decision: "approved", turn: { agent_id: agent, turn_id: turn.turn_id } } });
        await real("room", { op: "heartbeat", a: { ...turn, start: true } });
        assert.equal((await real("room", { op: "heartbeat", a: turn })).ok, true);
        await db`update room_agents set turns=jsonb_build_object(${turn.turn_id}::text,clock_timestamp()-interval '1 second') where id=${agent}`;
        const label = `an asked turn has run out, ${first === "list" ? `the list is read, then ${does}` : `${does}, then the list is read`}`;
        const list = () => real("room", { op: "approvals", a: {} });
        if (first === "list") await list();
        if (does === "Stop")
          assert.deepEqual(await stopRoom(person, place, { db: real, adapters: {} }, "reed", [turn.turn_id]), { stopped: first === "list" ? 0 : 1 }, label);
        else assert.equal((await real("room", { op: "remove_agent", a: { room: place, handle: "reed" } })).ok, true, label);
        await list();
        await real("room", { op: "get", a: { id: place } });
        await list();
        const said = (await db`select body from room_messages where room_id=${place}`).map((m) => m.body);
        const cards = (await db`select 1 from room_approvals where room_id=${place} and status='pending'`).length;
        assert.deepEqual([said, cards], first === "list" ? [["@reed did not answer. You can ask again."], 1]
          : [[does === "Stop" ? "Stopped @reed." : "@reed was removed before it answered."], 0], label);
        assert.deepEqual({ ...(await db`select turns,owners from room_agents where id=${agent}`)[0] }, { turns: {}, owners: {} }, label);
        console.log("OK", label);
      }
    // Stop is pressed for a turn that has ended by now. The one that began since goes on.
    {
      const place = ((await real("room", { op: "create", a: { title: "Shown" } })).room as { id: string }).id;
      await real("room", { op: "add_agent", a: { room: place, handle: "reed", display_name: "Reed", kind: "builtin" } });
      let calls = 0;
      const adapters: EngineDeps["adapters"] = { builtin: { kind: "builtin", async send() { calls++; return { kind: "final", text: "Done." }; } } };
      const said = async () => (await db`select body from room_messages where room_id=${place} and sender_kind<>'human' order by created_at`).map((m) => m.body);
      void adapters;
      const agent = ((await real("room", { op: "get", a: { room: place } })).agents as { id: string }[])[0].id;
      const [seen, since] = [crypto.randomUUID(), crypto.randomUUID()];
      const begin = (turn_id: string) => real("room", { op: "set_status", a: { room: place, handle: "reed", agent_id: agent, status: "working", turn_id } });
      await begin(since);
      const deps = { db: real, adapters: {} };
      assert.deepEqual(await stopRoom(person, place, deps, "reed", [seen]), { stopped: 0 });
      assert.deepEqual(await said(), []);
      await begin(seen);
      assert.deepEqual(await stopRoom(person, place, deps, "reed", [seen]), { stopped: 1 });
      const [{ turns, status }] = await db`select turns,status from room_agents where id=${agent}`;
      assert.deepEqual([Object.keys(turns), status, await said()], [[since], "working", ["Stopped @reed."]]);
      assert.deepEqual(await stopRoom(person, place, deps, "reed"), { stopped: 1 });
      console.log("OK Stop ends only the turn that was on the screen", calls);
    }
    await db`reset role`;
    await db`delete from auth.users where id=${person}`;
    for (const who of people) await db`delete from auth.users where id=${who}`;
    await db`set role project_admin`;
    assert.equal((await db`select 1 from room_agents where user_id=${person}`).length, 0);
  };
  // The database reads the task blocks of a page exactly as the editor does.
  const pages = async () => {
    let seed = 88;
    const pick = <T>(from: readonly T[]): T => {
      seed = (seed * 48271) % 2147483647;
      return from[seed % from.length];
    };
    const ids = ["blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z6", "blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z7", "blk_91K5F3Z8Q2C9P4Q6R8T0V2X4Z7"];
    const block = () => {
      const data: Record<string, unknown> = { status: "later", title: "Read", order: 1, inelastic: false };
      const change = pick<[string, unknown] | null>([...Array(25).fill(null), ["title", "📚 ספר"], ["title", ""], ["title", "😀".repeat(250)],
        ["title", "😀".repeat(251)], ["title", 1], ["durationMin", 1440], ["durationMin", 0], ["durationMin", 1.5], ["order", -1], ["order", 1e20],
        ["order", "1"], ["status", "next"], ["inelastic", null], ["reason", null], ["reason", "Why"], ["extra", 1], ["doneAt", null],
        ["scheduledAt", "2027-01-02T10:00:00Z"], ["scheduledAt", "2027-02-29T10:00:00Z"], ["scheduledAt", "2028-02-29T10:00:00.5+02:00"],
        ["scheduledAt", "2027-01-02T10:00Z"], ["scheduledAt", "2027-01-02"]]);
      if (change) data[change[0]] = change[1];
      const whole = { type: pick(["task", "task", "task", "template"]), id: pick(ids), v: pick([1, 1, 1, 1, 1, 1, 1, 2]), data, ...pick([{}, {}, {}, {}, {}, {}, {}, { more: 1 }]) };
      return pick([...Array(8).fill(JSON.stringify(whole)), ...Array(8).fill(JSON.stringify(whole, null, 1)), "{", "null", "[1]"]);
    };
    const line = ["Text 📚", "", "~~~~", "~~~", "~~~ note", "````", "```", "```js", "``` a`b", "  ```json tempo", "```json tempo x", "<!--", "-->", "<pre>",
      "</pre>", "<?a", "?>", "<!A", ">", "<![CDATA[", "]]>", "<script>x</script>", "<STYLE", "</style>", "    ~~~", "See " + ids[0]] as const;
    let found = 0;
    for (let round = 0; round < 1500; round++) {
      const end = pick(["\n", "\n", "\n", "\r\n", "\r"]);
      let body = "";
      for (let part = 0; part < 5; part++)
        body += pick([0, 0, 0, 0, 1]) ? pick(line) + end
          : "```json tempo" + pick(["", "", " "]) + end + block() + pick([end, end, end + end]) + pick(["```", "```", "```", "```", "```", "``` ", "````"]) + pick([end, end, end, end, end, end, ""]);
      let at = 0, place = 1;
      const wanted = parseTempoBlocks(body).flatMap((part) => {
        if (part.kind !== "valid" || part.block.type !== "task") return [];
        place += Array.from(body.slice(at, part.start)).length;
        at = part.start;
        return [{ block_id: part.block.id, start_pos: place, source: part.source }];
      });
      const read = await db`select block_id,start_pos,source from live_task_blocks(${body})`;
      assert.deepEqual([...read].map((row) => ({ ...row })), wanted, JSON.stringify(body));
      found += wanted.length;
    }
    console.log("Database and editor agree on 1500 pages with", found, "live task blocks");
    assert(found > 500);
  };
  // Two connections at once: a page and its task, and a breakdown in two tabs.
  const tabs = async () => {
    const [one, two] = [connect(path), connect(path)];
    try {
      for (const link of [one, two]) await link`set role project_admin`;
      const blocked = (pid: number) => until(async () => (await db`select 1 from pg_locks where pid=${pid} and not granted`).length > 0);
      const pidOf = async (link: typeof db) => (await link`select pg_backend_pid() as pid`)[0].pid as number;
      const second = await pidOf(two);
      // A task is renamed and holds its note, and an assistant takes the last block out of it. Both are saved.
      const h = "f".repeat(64);
      await db`select connect_tokens(${u},'create',${JSON.stringify({ name: "Tabs", prefix: "tmcp_abc", hash: h })}::text::jsonb)`;
      const block = { type: "task", id: "blk_01K5F3Z8Q2C9P4Q6R8T0V2X4D1", v: 1, data: { status: "later", title: "Old", order: 1, inelastic: false } };
      const source = "```json tempo\n" + JSON.stringify(block) + "\n```\n";
      const mcp = async (link: typeof db, op: string, a: object) => (await link`select connect_mcp(${h},${op},${JSON.stringify(a)}::text::jsonb) as r`)[0].r;
      const note = (await mcp(db, "note_create", { title: "Two", body: source, links: [{ id: block.id, source, start: 1, block }] })).note.id as string;
      const [link] = await db`select task_id from page_tasks where note_id=${note}`;
      let update: Promise<{ note?: object }> | undefined;
      await one.begin(async (tx) => {
        // As the trigger of a task does: the task, then its note. The links come last.
        await tx`select 1 from tasks where id=${link.task_id} for update`;
        await tx`select 1 from notes where id=${note} for update`;
        update = mcp(two, "note_update", { noteId: note, body: "Empty", links: [] });
        update.catch(() => undefined);
        await blocked(second);
        await tx`update tasks set title='New' where id=${link.task_id}`;
      });
      assert((await update)?.note, "the note was not saved");
      const [after] = await db`select t.title,n.body,p.start_pos from page_tasks p join tasks t on t.id=p.task_id join notes n on n.id=p.note_id where p.note_id=${note}`;
      assert.deepEqual({ ...after }, { title: "New", body: "Empty", start_pos: 0 });
      console.log("OK a task is renamed while its last block leaves the note");

      const [{ id: task }] = await db`insert into tasks(user_id,title,status,priority,created_at,updated_at) values(${u},'Measure','todo','medium',1,1) returning id`;
      const step = (text: string) => ({ from: { area: "capture", id: task }, items: [{ kind: "task", title: "Measure", confidence: 0.7, why: "Steps",
        payload: { taskId: task, title: "Measure", checklist: [{ id: crypto.randomUUID(), text, completed: false }] } }] });
      const replace = async (link: typeof db, a: object, who = u) => (await link`select capture_breakdown(${who},'propose',${JSON.stringify(a)}::text::jsonb) as r`)[0].r;
      const decide = async (link: typeof db, op: string, id: string) => (await link`select flow_proposal(${u},${op},${JSON.stringify({ id })}::text::jsonb) as r`)[0].r;
      const states = async () => (await db`select status from flow_proposals where user_id=${u} and from_id=${task} order by created_at,id`).map((p) => p.status);
      const old = (await replace(db, step("First"))).proposals[0].id as string;
      // A card that cannot be saved changes nothing. Neither does another person, or a call for another area.
      assert.equal((await replace(db, { ...step("Bad"), items: [{ kind: "task" }] })).error, "validation");
      assert.equal((await replace(db, { ...step("Bad"), from: { area: "coach", id: task } })).error, "validation");
      const stranger = crypto.randomUUID();
      await db`reset role`;
      await db`insert into auth.users(id,email,email_verified) values (${stranger},'tabs@example.invalid',true)`;
      await db`set role project_admin`;
      await replace(db, step("Theirs"), stranger);
      assert.deepEqual(await states(), ["pending"]);
      // The new card is being saved. An accept of the old one waits, and is refused. Then the new one counts, once.
      let late: Promise<{ error?: string }> | undefined;
      let fresh = "";
      await one.begin(async (tx) => {
        fresh = (await replace(tx as unknown as typeof db, step("Second"))).proposals[0].id;
        late = decide(two, "accept", old);
        late.catch(() => undefined);
        await blocked(second);
      });
      assert.equal((await late)?.error, "stale");
      assert.equal((await decide(two, "accept", fresh)).proposal.status, "accepted");
      assert.equal((await decide(two, "accept", old)).error, "stale", "the same steps twice");
      assert.deepEqual(await states(), ["rejected", "accepted"]);
      assert.deepEqual((await db`select checklist from tasks where id=${task}`)[0].checklist.map((s: { text: string }) => s.text), ["Second"]);
      // Two new answers at once leave one card.
      for (let round = 0; round < 10; round++) await Promise.all([one, two].map((link) => replace(link, step("Round " + round))));
      assert.equal((await states()).filter((s) => s === "pending").length, 1);
      assert.equal((await db`select 1 from flow_proposals where user_id=${stranger} and status='pending'`).length, 1);
      assert.equal((await db`select has_function_privilege('authenticated','public.capture_breakdown(uuid,text,jsonb)','execute') as may`)[0].may, false);
      await db`reset role`;
      await db`delete from auth.users where id=${stranger}`;
      await db`set role project_admin`;
      console.log("OK a new breakdown takes the place of the old one in one step");
    } finally {
      await Promise.all([one.close(), two.close()]);
    }
  };
  const migration = "insforge/migrations/20261227130000_rooms-once.sql";
  const briefMigration = "insforge/migrations/20261231211600_room-brief.sql";
  try {
    await sql("scripts/insforge-local/stub.sql");
    await db`set role project_admin`;
    for (const file of readdirSync("insforge/migrations").filter((s) => s.endsWith(".sql")).sort())
      await sql("insforge/migrations/" + file);
    await db`insert into auth.users(id,email,email_verified) values (${u},'river@example.invalid',true)`;
    await db`update account_gate set approval_status='approved' where user_id=${u}`;
    await replies();
    await pages();
    await tabs();
    const [left, right] = await Promise.all([start(), start()]);
    const room = (await left.room({ op: "create", title: "Two servers", answer_rule: "all" })).room.id;
    const add = (handle: string) => left.room({ op: "add_agent", room, handle, display_name: handle, kind: "builtin" });
    await add("coach");
    // A reload sends the second question from a different worker.
    const review = (await left.room({ op: "create", title: "Overlap", answer_rule: "all" })).room.id;
    const coach = { room: review, handle: "coach" };
    await left.room({ op: "add_agent", ...coach, display_name: "Coach", kind: "builtin" });
    const ask = (body: string) => ({ op: "post", room: review, requestId: crypto.randomUUID(), body });
    const read = () => right.room({ op: "get", room: review });
    const check = async (body: string) => (await read()).messages.filter((m: any) => m.body === body).length;
    const failures: string[] = [];
    const verify = (ok: boolean, label: string) => {
      console.log(ok ? "OK" : "FAIL", label);
      if (!ok) failures.push(label);
    };
    const earlier = left.room(ask("hold first"));
    await until(async () => (await left.call("/")).calls === 1);
    await read();
    await right.room(ask("second"));
    verify((await read()).agents[0].status === "working", "still working on first");
    await left.call("/answer");
    await earlier;
    verify(await check("Reply hold first") === 1 && await check("Reply second") === 1, "both questions answered");

    // Real approval and decision, fake external action. Stop cannot unsend mail.
    const rpc: Rpc = async (_, { op, a }) =>
      (await db`select room(${u},${op},${JSON.stringify(a)}::text::jsonb) as result`)[0].result;
    for (const stop of [false, true]) {
      const job = { id: crypto.randomUUID(), task: "Mail", path: "tools.mail.send", result: null, version: 1, task_title: "Send mail" };
      const [{ id }] = await db`insert into room_approvals(user_id,room_id,reason,payload,connect_job_id)
        values (${u},${review},'send','{"from":"coach"}',${job.id}) returning id`;
      const result = stop ? "Mail sent to Dana" : "Mail sent to Lee";
      await right.call("/hold");
      let question: Promise<unknown> | undefined;
      const approve = () => decideApproval(u, { id, decision: "approved" }, {
        db: rpc, adapters: {}, jobs: {
          needsYou: async () => [job], decline: async () => false, declined: async () => false,
          async run() {
            if (stop) assert.equal((await left.room({ op: "stop", ...coach })).stopped, 1);
            question = right.room(ask("hold another"));
            await until(async () => (await right.call("/")).calls === 1);
            return { state: "done", result };
          },
        },
      });
      assert.equal((await approve()).ok, true);
      assert.equal((await approve()).ok, false);
      verify(await check(result) === 1 && (await read()).agents[0].status === "working", result + " once, other turn working");
      await right.call("/answer");
      await question;
    }
    // Two rounds end together, each on its own connection: one card. Two yeses at once: one change.
    const garden = (await left.room({ op: "create", title: "Garden" })).room.id;
    const second = connect(path);
    try {
      await second`set role project_admin`;
      const on = (link: typeof db): Rpc => async (_, { op, a }) =>
        (await link`select room(${u},${op},${JSON.stringify(a)}::text::jsonb) as result`)[0].result;
      const chat = async () => ({ text: JSON.stringify({ purpose: "Plan the garden", questions_add: ["Who waters it?"] }) }) as never;
      for (let round = 0; round < 10; round++)
        await Promise.all([db, second].map((link) =>
          autoPatchBrief(u, garden, [{ from: "human", text: "We plan a garden." }], { db: on(link), chat })));
      // The second server asks while the first has not finished its card yet. It has to wait and look again.
      const herbs = (await left.room({ op: "create", title: "Herbs" })).room.id;
      const put = JSON.stringify({ room: herbs, reason: "plan", seen: [], version: 1, payload: { briefSuggestion: { purpose: "Grow herbs" } } });
      const add = async (link: typeof db) => (await link`select room(${u},'approval_add',${put}::text::jsonb) as result`)[0].result;
      const placed = Promise.withResolvers<void>();
      const early = second.begin(async (tx) => {
        const out = await add(tx as unknown as typeof db);
        placed.resolve();
        await Bun.sleep(300);
        return out;
      });
      await placed.promise;
      const late = await add(db);
      verify(!!(await early).approval && late.error === "again", "a card in the making is waited for");
      const cards = await db`select id,status from room_approvals where room_id=${garden}`;
      verify(cards.length === 1, `one card after ten double rounds, ${cards.length} found`);
      const id = cards[0].id;
      const say = (link: typeof db) => decideApproval(u, { id, decision: "approved" }, { db: on(link), adapters: {} });
      await left.room({ op: "archive", id: garden });
      assert.deepEqual(await say(db), { ok: false, error: "no_room" });
      await left.room({ op: "unarchive", id: garden });
      const answers = await Promise.all([say(db), say(second)]);
      const [saved] = await db`select purpose,open_questions,version from room_briefs where room_id=${garden}`;
      verify(answers.filter((x) => x.ok).length === 1 && saved.version === 2 && saved.purpose === "Plan the garden" &&
        saved.open_questions.length === 1, "one of two yeses at once is saved, with the change");
      // Only the accepted field is written. The rest of a yes that was saved in part waits on, on both servers.
      const said = (patch: object) => async () => ({ text: JSON.stringify(patch) }) as never;
      const round = (patch: object, link = db) =>
        autoPatchBrief(u, garden, [{ from: "human", text: "We plan a garden." }], { db: on(link), chat: said(patch) });
      await db`update room_briefs set purpose=${"North\nSouth"},open_questions='[{"text":"us","by":"auto"}]' where room_id=${garden}`;
      await db`insert into room_approvals(user_id,room_id,reason) select ${u},${garden},'send' from generate_series(1,100)`;
      await round({ questions_add: ["Water?"] });
      await round({ decisions_add: ["🌱".repeat(140), "🌱 ".repeat(90), "a" + "🌱".repeat(139), ...Array.from({ length: 6 }, (_, i) => i + "🌱".repeat(139))] }, second);
      await round({ questions_add: ["Water?"] });
      const open = await db`select id,payload from room_approvals where room_id=${garden} and status='pending' and payload ? 'briefSuggestion' order by created_at`;
      verify(open.length === 2 && !/[\ud800-\udbff]$/.test(open[1].payload.text), `two different cards behind a hundred others, ${open.length} found`);
      const word = (link: typeof db, edit?: object) =>
        decideApproval(u, { id: open[0].id, decision: "approved", edit }, { db: on(link), adapters: {} });
      const parts = await Promise.all([db, second].map((link) => word(link, { open_questions: ["Water?", "US"] })));
      const [half] = await db`select purpose,open_questions from room_briefs where room_id=${garden}`;
      const [waits] = await db`select status,payload from room_approvals where id=${open[0].id}`;
      verify(parts.filter((x) => x.ok).length === 1 && half.purpose === "North\nSouth" && half.open_questions.length === 2 &&
        waits.status === "pending" && waits.payload.briefSuggestion.questions_add.join() === "US", "a part is saved once, the rest waits, line breaks stay");
      // The other server still shows the first card. Neither its yes nor its no counts, though the clash is gone.
      await db`update room_briefs set open_questions='[]' where room_id=${garden}`;
      const older = await Promise.all((["approved", "declined"] as const).map((decision, i) =>
        decideApproval(u, { id: open[0].id, decision, revision: 1 }, { db: on(i ? second : db), adapters: {} })));
      const [still] = await db`select a.status,b.open_questions from room_approvals a join room_briefs b on b.room_id=a.room_id where a.id=${open[0].id}`;
      const now = await decideApproval(u, { id: open[0].id, decision: "approved", revision: 2 }, { db: on(second), adapters: {} });
      verify(older.every((x) => !x.ok && x.error === "changed") && still.status === "pending" && still.open_questions.length === 0 && now.ok,
        "a yes or a no to an older version of the card does not count");
      await db`update room_approvals set status='declined' where room_id=${garden} and status='pending'`;
    } finally {
      await second.close();
    }
    await left.call("/hold");
    const removed = left.room(ask("hold removal"));
    await until(async () => (await left.call("/")).calls === 1);
    await right.room({ op: "remove_agent", ...coach });
    verify(await check("@coach was removed before it answered.") === 1, "notice before a heartbeat can abort the reply");
    await left.call("/answer");
    await removed;
    verify(await check("@coach was removed before it answered.") === 1 && !await check("Reply hold removal"), "removal notice");

    await Promise.all([left.call("/hold"), right.call("/hold")]);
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
    assert((await living.call("/")).renewals >= 4);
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
    const seen = () => db`select id,status,payload from room_approvals where user_id=${u} order by created_at,id`;
    const waiting = await seen(), briefs = await db`select * from room_briefs where user_id=${u} order by room_id`;
    assert(waiting.length > 0 && briefs.length > 0);
    // Twice there and back, with rows. The third undo makes way for the older one.
    for (const again of [true, true, false]) {
      await sql("insforge/undo/room_brief.sql");
      assert.deepEqual(await seen(), waiting);
      assert.deepEqual(await db`select * from room_briefs where user_id=${u} order by room_id`, briefs);
      if (!again) break;
      await sql(briefMigration);
      await sql("insforge/tests/room-brief.sql");
      assert.deepEqual(await seen(), waiting);
    }
    console.log("Brief step verified twice there and back,", waiting.length, "cards and", briefs.length, "briefs unchanged");
    await sql("insforge/undo/rooms_once.sql");
    const [{ restored }] = await db`select pg_get_functiondef('public.room(uuid,text,jsonb)'::regprocedure) as restored`;
    assert.equal(restored, def.replace("public.room_before_once(", "public.room("));
    assert.deepEqual(await messages(), before);
    await sql(migration);
    await sql(briefMigration);
    assert.deepEqual(await messages(), before);
    await sql("insforge/tests/rooms-once.sql");
    console.log("SQL, Updates, migration / undo / migration and existing messages verified");

    // Exercise the agent lock and room FK in flow_rooms against concurrent room writes.
    const peer = connect(path);
    try {
      await peer`set deadlock_timeout='30ms'`;
      await peer`set role project_admin`;
      const g = (await living.room({ op: "add_agent", ...coach, display_name: "Coach", kind: "builtin" })).agent;
      await db`update room_agents set apps='[{"path":"tools.paper.append","read":true,"write":true}]' where id=${g.id}`;
      const turn = crypto.randomUUID();
      const deadline = Date.now() + 10000;
      let deadlocks = 0, changes = 0;
      const hammer = async (action: () => Promise<unknown>) => {
        do {
          try { await action(); }
          catch (error) {
            if ((error as { errno?: string }).errno !== "40P01") throw error;
            deadlocks++;
          }
        } while (Date.now() < deadline);
      };
      await Promise.all([
        hammer(async () => {
          const [{ id }] = await peer`insert into room_messages(user_id,room_id,sender_kind,body)
            values (${u},${review},'human','Seeds') returning id`;
          const [{ change }] = await peer`select flow_rooms(${u},'_request',jsonb_build_object(
            'roomId',${review}::text,'handle','coach','version',${g.version}::bigint,'messageId',${id}::text,
            'reviewed','[{"path":"tools.paper.append","read":false,"field":"line"}]'::jsonb,
            'path','tools.paper.append','value','Seeds'))->'change' as change`;
          assert(change);
          changes++;
        }),
        hammer(() => db`select room(${u},'set_status',jsonb_build_object('room',${review}::text,
          'handle','coach','status','working','turn_id',${turn}::text))`),
      ]);
      verify(changes > 0 && !deadlocks, `${changes} app changes, ${deadlocks} deadlocks in 10s`);
    } finally {
      await peer.close();
    }
    assert.deepEqual(failures, []);
  } finally {
    for (const proc of workers) {
      if (proc.exitCode === null && !proc.signalCode) proc.kill();
      await proc.exited;
    }
    await db.close();
    run("pg_ctl", "-D", root, "-m", "fast", "-w", "stop");
  }
}
