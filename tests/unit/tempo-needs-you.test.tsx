// Contract P15: Needs-you cards and inbox. The fake `room` below follows
// insforge/migrations/20261221080000_tempo-rooms.sql (decide changes a pending card once);
// the fake jobs follow PR #2331 connect_jobs (claim needs the stored version).
// AI: the fake adapter only. No model, no network.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { ApprovalCard, cardTitle, cardWhere } from "../../apps/web/components/rooms/ApprovalCard";
import { NeedsYouView } from "../../apps/web/components/rooms/NeedsYou";
import { RoomViewBody } from "../../apps/web/components/rooms/RoomView";
import { MESSAGES, type MessageKey } from "../../apps/web/lib/i18n";
import {
  itemFromApproval,
  itemFromJob,
  mergeNeedsYou,
  type NeedsYouItem,
  type NeedsYouJob,
  toolWords,
} from "../../apps/web/lib/rooms/needs-you";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import { fakeAdapter } from "../../apps/web/lib/server/ops/room-adapters/fake";
import {
  decideApproval,
  decideJob,
  type EngineDeps,
  type JobsPort,
  liveJobs,
  needsYouList,
  postMessage,
  type RoomRule,
  roomsOp,
} from "../../apps/web/lib/server/ops/rooms";
import type { RoomAgent } from "../../apps/web/lib/server/ops/rooms-db";
import { createElement, type ReactElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const U = "00000000-0000-4000-8000-0000000000aa";
const ROOM = "00000000-0000-4000-8000-000000000001";
const TASK = "00000000-0000-4000-8000-000000000071";
const JOB = "00000000-0000-4000-8000-000000000081";
const JOB2 = "00000000-0000-4000-8000-000000000082";

type Row = Record<string, unknown>;
const human = { kind: "human" as const, handle: "human" };

function world(opts: { handles?: string[]; max_hops?: number; rules?: RoomRule[] } = {}) {
  let n = 100;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  let clock = 0;
  const at = () => new Date(Date.UTC(2026, 11, 21, 6, 0, clock++)).toISOString();
  const room = {
    id: ROOM,
    title: "Launch week",
    answer_rule: "conductor",
    max_hops: opts.max_hops ?? 6,
    archived_at: null,
  };
  const agents: RoomAgent[] = (opts.handles ?? ["conductor", "coach", "writer"]).map((h) => ({
    id: id(),
    room_id: ROOM,
    handle: h,
    display_name: h,
    kind: "builtin",
    connection_ref: null,
    model_label: null,
    status: "idle",
    timeout_s: 120,
  }));
  const messages: Row[] = [];
  const approvals: Row[] = [];
  const decides: string[] = [];
  const db = async (name: string, args: Input): Promise<Input> => {
    expect(name).toBe("room");
    expect(args.u).toBe(U);
    const a = args.a as Row;
    // The room RPC now commits the turn status with the answer or approval.
    if (a.turn_id && (args.op === "post" || args.op === "approval_add")) {
      const agent = agents.find((g) => g.handle === a.handle);
      if (agent) agent.status = (a.status ?? "idle") as RoomAgent["status"];
      if (agent?.owners) delete agent.owners[a.turn_id as string];
      if (agent?.turns) delete agent.turns[a.turn_id as string];
      for (const ap of approvals) if (ap.turn_id === a.turn_id) ap.turn_id = null;
    }
    switch (args.op) {
      case "get":
        return { room, agents, rules: opts.rules ?? [], brief: null, messages: [...messages] };
      case "list":
        return {
          rooms: [
            {
              id: ROOM,
              title: room.title,
              agents: agents.length,
              pending: approvals.filter((x) => x.status === "pending").length,
            },
          ],
        };
      case "post": {
        const m = {
          id: id(),
          room_id: ROOM,
          sender_kind: a.sender_kind,
          sender_handle: a.sender_handle ?? null,
          verb: a.verb ?? "chat",
          body: a.body,
          mentions: a.mentions ?? [],
          hop: a.hop ?? 0,
          task_id: a.task_id ?? null,
          artifact: null,
          created_at: at(),
        };
        messages.push(m);
        return { message: m };
      }
      case "set_status": {
        const g = agents.find((x) => x.handle === a.handle);
        if (g) g.status = a.status as RoomAgent["status"];
        return { ok: !!g, agent: g ?? null };
      }
      case "approval_add": {
        const ap = {
          id: id(),
          room_id: ROOM,
          message_id: a.message_id ?? null,
          connect_job_id: a.connect_job_id ?? null,
          reason: a.reason,
          payload: a.payload ?? {},
          status: "pending",
          created_at: at(),
        };
        approvals.push(ap);
        return { approval: ap };
      }
      case "heartbeat": {
        const agent = agents.find((g) => g.handle === a.handle);
        const id = a.turn_id as string;
        if (!agent?.owners || !agent.turns || !(id in agent.turns)) return { ok: !a.start && !a.release };
        const owner = agent.owners[id];
        const card = approvals.find((x) => x.turn_id === id);
        if (a.start) {
          if (owner?.by && owner.by !== a.from && (owner.by !== a.worker || owner.asked)) return { ok: false };
          agent.owners[id] = { by: a.worker as string };
          if (card) card.turn_asked = false;
        } else if (a.release) {
          if (owner?.asked || (owner?.by && owner.by !== a.worker)) return { ok: false };
          delete agent.owners[id];
          delete agent.turns[id];
          agent.status = a.release as RoomAgent["status"];
          if (card) Object.assign(card, { status: "pending", turn_id: null });
        } else {
          if (owner?.by !== a.worker) return { ok: false };
          agent.owners[id] = { by: a.worker as string, asked: true };
          if (card) card.turn_asked = true;
        }
        return { ok: true };
      }
      case "approval": return { approval: structuredClone(approvals.find(x => x.id === a.id) ?? null) };
      case "approvals":
        return {
          approvals: approvals.filter(
            (x) => x.status === "pending" && (a.room == null || x.room_id === a.room)
          ),
        };
      case "decide": {
        decides.push(a.id as string);
        // Like the SQL: only a pending card changes, once.
        // With a turn, the yes and the agent's turn are one step, and the same turn may ask again.
        const turn = a.turn as Row | undefined;
        const mine = turn && approvals.find((x) => x.id === a.id && x.status === "approved" && x.turn_id === turn.turn_id);
        if (mine) return { ok: true, approval: { ...mine } };
        const ap = approvals.find((x) => x.id === a.id && x.status === "pending");
        if (!ap) return turn ? { ok: false, error: "already_decided" } : { ok: false, approval: null };
        if (turn) {
          const agent = agents.find((g) => g.id === turn.agent_id);
          if (!agent) return { ok: false, error: "no_agent" };
          const id = turn.turn_id as string;
          Object.assign(agent, { status: "working", turns: { ...agent.turns, [id]: null }, owners: { ...agent.owners, [id]: null } });
          ap.turn_id = id;
        }
        ap.status = a.decision;
        return { ok: true, approval: { ...ap } };
      }
      default:
        return { ok: true };
    }
  };
  return { db, room, agents, messages, approvals, decides, at };
}

/** connect_jobs in "needs you": claim needs the stored version, like PR #2331. */
function fakeJobs(
  rows: NeedsYouJob[],
  result: { state: string; result: string } = { state: "done", result: "Issue opened." }
) {
  const runs: string[] = [];
  const declines: string[] = [];
  const port: JobsPort = {
    async needsYou() {
      return rows.map((r) => ({ ...r }));
    },
    async run(_u, job) {
      const row = rows.find((r) => r.id === job.id && r.version === job.version);
      if (!row) return null;
      runs.push(job.id);
      rows.splice(rows.indexOf(row), 1);
      return result;
    },
    async decline(_u, job) {
      const row = rows.find((r) => r.id === job.id && r.version === job.version);
      if (!row) return false;
      declines.push(job.id);
      rows.splice(rows.indexOf(row), 1);
      return true;
    },
    declined: async (_u, id) => declines.includes(id),
  };
  return { port, runs, declines, rows };
}

const job = (id: string, extra: Partial<NeedsYouJob> = {}): NeedsYouJob => ({
  id,
  task: TASK,
  task_title: "Pay the rent",
  path: "tools.github.issues.create",
  result: null,
  version: 2,
  created_at: "2026-12-21T05:00:00.000Z",
  ...extra,
});

const html = (el: ReactElement) => renderToStaticMarkup(createElement(LocaleProvider, null, el));
const count = (s: string, part: string) => s.split(part).length - 1;
const en = MESSAGES.en as Record<string, string>;
const t = (k: MessageKey) => en[k] ?? k;

async function cardFor(
  w: ReturnType<typeof world>,
  deps: EngineDeps,
  body = "@coach send the email to Dana"
) {
  const out = await postMessage(U, { room: ROOM, sender: human, verb: "instruct", body }, deps);
  expect(out.ok && out.results[0]?.outcome).toBe("approval");
  return w.approvals[w.approvals.length - 1].id as string;
}

describe("P15 approve and decline", () => {
  test("approve runs the waiting fake adapter call exactly once", async () => {
    const w = world();
    const fake = fakeAdapter({ replies: { coach: "Sent." } });
    const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
    const id = await cardFor(w, deps);
    expect(fake.calls.length).toBe(0);
    const out = await decideApproval(U, { id, decision: "approved" }, deps);
    expect(out.ok).toBe(true);
    expect(fake.calls.length).toBe(1);
    expect(fake.calls[0].env.to).toBe("coach");
    expect(fake.calls[0].env.verb).toBe("instruct");
    expect(fake.calls[0].env.text).toBe("@coach send the email to Dana");
    expect(w.messages.some((m) => m.sender_handle === "coach" && m.body === "Sent.")).toBe(true);
    // A second tap, or a second tab, changes nothing and calls nothing.
    const again = await decideApproval(U, { id, decision: "approved" }, deps);
    expect(again).toEqual({ ok: false, error: "already_decided" });
    expect(fake.calls.length).toBe(1);
  });

  test("two approvals at the same moment still make one call", async () => {
    const w = world();
    const fake = fakeAdapter({ replies: { coach: "Sent." }, delayMs: 20 });
    const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
    const id = await cardFor(w, deps);
    const both = await Promise.all([
      decideApproval(U, { id, decision: "approved" }, deps),
      decideApproval(U, { id, decision: "approved" }, deps),
    ]);
    expect(both.filter((r) => r.ok).length).toBe(1);
    expect(fake.calls.length).toBe(1);
  });

  test('decline makes no call and tells the agent "declined by you"', async () => {
    const w = world();
    const fake = fakeAdapter();
    const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
    const id = await cardFor(w, deps);
    const out = await decideApproval(U, { id, decision: "declined" }, deps);
    expect(out).toMatchObject({ ok: true, decision: "declined", results: [] });
    expect(fake.calls.length).toBe(0);
    const last = w.messages[w.messages.length - 1];
    expect(last).toMatchObject({ sender_kind: "system", body: "@coach: declined by you." });
    expect(w.approvals[0].status).toBe("declined");
    // Approving after a decline does nothing.
    expect((await decideApproval(U, { id, decision: "approved" }, deps)).ok).toBe(false);
    expect(fake.calls.length).toBe(0);
  });

  test("a hop-limit card, once approved, lets the agent go on past the limit", async () => {
    const w = world({ max_hops: 1 });
    const fake = fakeAdapter({
      replies: { coach: "@writer your turn", writer: "@coach back to you" },
    });
    const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
    await postMessage(U, { room: ROOM, sender: human, body: "@coach start" }, deps);
    const card = w.approvals.find((a) => a.reason === "hop_limit");
    expect(card).toBeDefined();
    const before = fake.calls.length;
    const out = await decideApproval(U, { id: card?.id as string, decision: "approved" }, deps);
    expect(out.ok).toBe(true);
    // The waiting agent ran once; its own reply hit the limit again (a new card), so nothing loops.
    expect(fake.calls.length).toBe(before + 1);
    expect(
      w.approvals.filter((a) => a.reason === "hop_limit" && a.status === "pending").length
    ).toBe(1);
  });

  test('an agent that asked (needs you, no job) hears "Approved by you" and goes on', async () => {
    const w = world();
    let n = 0;
    const fake = fakeAdapter();
    const asker = {
      ...fake,
      async send(env: Parameters<typeof fake.send>[0], ctx: Parameters<typeof fake.send>[1]) {
        n++;
        if (n === 1)
          return {
            kind: "needs_you" as const,
            text: "Post the summary?",
            approval: { reason: "post", message: "Post the summary?" },
          };
        return fake.send(env, ctx);
      },
    };
    const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => asker };
    await postMessage(U, { room: ROOM, sender: human, body: "@coach sum up" }, deps);
    const card = w.approvals[0];
    expect(card).toMatchObject({ reason: "post" });
    expect(w.agents.find((a) => a.handle === "coach")?.status).toBe("waiting");
    const out = await decideApproval(U, { id: card.id as string, decision: "approved" }, deps);
    expect(out.ok).toBe(true);
    expect(fake.calls.length).toBe(1);
    expect(fake.calls[0].env.text).toBe("Approved by you. Post the summary?");
    expect(w.agents.find((a) => a.handle === "coach")?.status).toBe("idle");
  });

  test("an Executor card runs its job once with the yes, then posts the result", async () => {
    const w = world();
    const jobs = fakeJobs([job(JOB)]);
    const deps: EngineDeps = { db: w.db, adapters: {}, jobs: jobs.port };
    const msg = await w.db("room", {
      u: U,
      op: "post",
      a: { room: ROOM, sender_kind: "human", body: "@coach file it" },
    });
    await w.db("room", {
      u: U,
      op: "approval_add",
      a: {
        room: ROOM,
        message_id: (msg.message as Row).id,
        reason: "send",
        payload: { from: "coach", message: "Run tools.github.issues.create on this task?" },
        connect_job_id: JOB,
      },
    });
    const id = w.approvals[0].id as string;
    const out = await decideApproval(U, { id, decision: "approved" }, deps);
    expect(out).toMatchObject({ ok: true, job: { state: "done" } });
    expect(jobs.runs).toEqual([JOB]);
    expect(w.messages.some((m) => m.sender_handle === "coach" && m.body === "Issue opened.")).toBe(
      true
    );
    expect((await decideApproval(U, { id, decision: "approved" }, deps)).ok).toBe(false);
    expect(jobs.runs).toEqual([JOB]);
  });

  test("declining an Executor card declines its job and runs nothing", async () => {
    const w = world();
    const jobs = fakeJobs([job(JOB)]);
    const deps: EngineDeps = { db: w.db, adapters: {}, jobs: jobs.port };
    await w.db("room", {
      u: U,
      op: "approval_add",
      a: {
        room: ROOM,
        reason: "send",
        payload: { from: "coach", message: "Run it?" },
        connect_job_id: JOB,
      },
    });
    await decideApproval(U, { id: w.approvals[0].id as string, decision: "declined" }, deps);
    expect(jobs.runs).toEqual([]);
    expect(jobs.declines).toEqual([JOB]);
    expect(w.messages[w.messages.length - 1].body).toBe("@coach: declined by you.");
  });
});

describe("P15 Needs-you list", () => {
  test("an Executor `needs you` job shows in the inbox next to room cards", async () => {
    const w = world();
    const fake = fakeAdapter();
    const jobs = fakeJobs([job(JOB, { created_at: "2026-12-21T05:00:00.000Z" })]);
    const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake, jobs: jobs.port };
    await cardFor(w, deps);
    const out = await needsYouList(U, deps);
    expect(out.jobsError).toBe(false);
    expect(out.items.map((i) => i.kind)).toEqual(["job", "room"]);
    expect(out.items[0]).toMatchObject({
      id: JOB,
      from: "tools.github.issues.create",
      where: { title: "Pay the rent", href: null },
    });
    expect(out.items[1]).toMatchObject({
      reason: "instruct",
      to: "coach",
      where: { title: "Launch week", href: `/rooms/${ROOM}` },
    });
  });

  test("a job that already has a room card shows once, as the card", () => {
    const items = mergeNeedsYou(
      [
        {
          id: "a1",
          room_id: ROOM,
          reason: "send",
          connect_job_id: JOB,
          payload: { from: "coach", message: "Run it?" },
          created_at: "2026-12-21T06:00:00Z",
        },
      ],
      [job(JOB), job(JOB2, { created_at: "2026-12-21T07:00:00Z" })],
      { [ROOM]: "Launch week" }
    );
    expect(items.map((i) => `${i.kind}:${i.id}`)).toEqual(["room:a1", `job:${JOB2}`]);
  });

  test("jobs that fail to load leave the room cards and say so", async () => {
    const w = world();
    const jobs: JobsPort = {
      needsYou: async () => {
        throw new Error("down");
      },
      run: async () => null,
      decline: async () => false,
      declined: async () => false,
    };
    const out = await needsYouList(U, { db: w.db, jobs });
    expect(out).toEqual({ items: [], jobsError: true });
  });

  test("decide_job: approve runs once, decline runs nothing", async () => {
    const w = world();
    const jobs = fakeJobs([job(JOB), job(JOB2)]);
    const deps: EngineDeps = { db: w.db, adapters: {}, jobs: jobs.port };
    expect(await decideJob(U, { id: JOB, decision: "approved" }, deps)).toMatchObject({
      ok: true,
      job: { state: "done" },
    });
    expect(await decideJob(U, { id: JOB, decision: "approved" }, deps)).toEqual({
      ok: false,
      error: "already_decided",
    });
    expect(jobs.runs).toEqual([JOB]);
    expect(await decideJob(U, { id: JOB2, decision: "declined" }, deps)).toMatchObject({
      ok: true,
      decision: "declined",
    });
    expect(jobs.runs).toEqual([JOB]);
    expect(jobs.declines).toEqual([JOB2]);
  });

  test("decide_job: a failed attempt is never told as already decided", async () => {
    const w = world();
    const jobs = fakeJobs([job(JOB)]);
    const ask = (decision: "approved" | "declined", port: Partial<JobsPort>) =>
      decideJob(U, { id: JOB, decision }, { db: w.db, adapters: {}, jobs: { ...jobs.port, ...port } });
    const lost = async () => { throw Error("lost"); };
    for (const run of [lost, async () => null])
      expect(await ask("approved", { run })).toEqual({ ok: false, error: "not_saved" });
    for (const decline of [lost, async () => false])
      for (const declined of [lost, async () => false])
        expect(await ask("declined", { decline, declined })).toEqual({ ok: false, error: "not_saved" });
    // The no was saved and only its reply got lost: the job itself says so.
    expect(await ask("declined", { decline: lost, declined: async () => true })).toMatchObject({ ok: true, decision: "declined" });
    // Nothing was decided by all this, so the same card still works.
    expect(await ask("approved", {})).toMatchObject({ ok: true, job: { state: "done" } });
    expect(await ask("approved", {})).toEqual({ ok: false, error: "already_decided" });
    expect(jobs.runs).toEqual([JOB]);
  });

  test("decide_job on a job with a room card decides the card too", async () => {
    const w = world();
    const jobs = fakeJobs([job(JOB)]);
    const deps: EngineDeps = { db: w.db, adapters: {}, jobs: jobs.port };
    await w.db("room", {
      u: U,
      op: "approval_add",
      a: { room: ROOM, reason: "send", payload: { from: "coach" }, connect_job_id: JOB },
    });
    await decideJob(U, { id: JOB, decision: "approved" }, deps);
    expect(w.approvals[0].status).toBe("approved");
    expect(jobs.runs).toEqual([JOB]);
  });

  test("live jobs: list from connect_needs_you, yes goes through PR #2331 agents with the stored version", async () => {
    const calls: { name: string; args: Input }[] = [];
    const db = async (name: string, args: Input): Promise<Input> => {
      calls.push({ name, args });
      return { jobs: [job(JOB)] };
    };
    const agentCalls: Input[] = [];
    const live = liveJobs(db, async (_u, a) => {
      agentCalls.push(a);
      return { jobs: [{ id: JOB, state: "done", result: "ok", version: 4 }] };
    });
    const rows = await live.needsYou(U);
    expect(calls[0]).toEqual({ name: "connect_needs_you", args: { u: U, a: {} } });
    expect(rows[0].id).toBe(JOB);
    expect(await live.run(U, rows[0])).toEqual({ state: "done", result: "ok" });
    expect(agentCalls[0]).toEqual({ op: "run", task: TASK, id: JOB, version: 2, decision: "yes" });
    expect(await live.decline(U, rows[0])).toBe(true);
    expect(agentCalls[1]).toEqual({ op: "decline", task: TASK, id: JOB, version: 2 });
  });

  test("route ops: needs_you, decide, decide_job; bad ids and decisions are refused", async () => {
    const w = world();
    const jobs = fakeJobs([job(JOB)]);
    const deps: EngineDeps = { db: w.db, adapters: {}, jobs: jobs.port };
    const list = await roomsOp(U, { op: "needs_you" }, deps);
    expect((list.items as NeedsYouItem[]).length).toBe(1);
    await expect(
      roomsOp(U, { op: "decide", id: "nope", decision: "approved" }, deps)
    ).rejects.toThrow("bad_id");
    await expect(roomsOp(U, { op: "decide", id: JOB, decision: "maybe" }, deps)).rejects.toThrow(
      "bad_decision"
    );
    await expect(
      roomsOp(U, { op: "decide_job", id: JOB, decision: "approved", user_id: U }, deps)
    ).rejects.toThrow("owner_in_input");
    expect(
      await roomsOp(U, { op: "decide_job", id: JOB, decision: "approved" }, deps)
    ).toMatchObject({ ok: true });
  });
});

describe("P15 cards on screen", () => {
  const roomItem = itemFromApproval(
    {
      id: "a1",
      room_id: ROOM,
      reason: "instruct",
      payload: { from: "human", to: "coach", verb: "instruct", text: "@coach send the email" },
      created_at: "2026-12-21T06:00:00Z",
    },
    "Launch week"
  );
  const jobItem = itemFromJob(job(JOB));

  test("a card asks in plain words and shows Approve and Decline", () => {
    const out = html(createElement(ApprovalCard, { item: roomItem, onDecide: () => undefined }));
    expect(out).toContain("Let @coach act on this?");
    expect(out).toContain("@coach send the email");
    expect(out).toContain('data-action="approve"');
    expect(out).toContain('data-action="decline"');
    // Tailwind includes disabled: variants even on enabled buttons.
    expect(count(out, 'data-slot="button"')).toBe(2);
    expect(count(out.replaceAll("disabled:", ""), "disabled")).toBe(0);
  });

  test("the buttons wait while the card's own request runs", () => {
    const out = html(
      createElement(ApprovalCard, { item: roomItem, busy: "approved", onDecide: () => undefined })
    );
    expect(count(out, 'disabled=""')).toBe(2);
    expect(out).toContain("Approving…");
    expect(out).toContain('aria-busy="true"');
  });

  test("after a decision the card says what happened, with no buttons", () => {
    const yes = html(
      createElement(ApprovalCard, {
        item: roomItem,
        outcome: "approved",
        onDecide: () => undefined,
      })
    );
    expect(yes).toContain("Approved.");
    expect(yes).not.toContain('data-action="approve"');
    const no = html(
      createElement(ApprovalCard, {
        item: roomItem,
        outcome: "declined",
        onDecide: () => undefined,
      })
    );
    expect(no).toContain("Declined. The agent was told.");
    const err = html(
      createElement(ApprovalCard, { item: roomItem, outcome: "error", onDecide: () => undefined })
    );
    expect(err).toContain('role="alert"');
    expect(err).toContain('data-action="approve"');
  });

  test("card titles for every reason", () => {
    const base = { ...roomItem };
    expect(cardTitle(t, { ...base, reason: "send", to: "writer" })).toBe("Send this to @writer?");
    expect(cardTitle(t, { ...base, reason: "send", from: "coach", to: null })).toBe(
      "@coach wants to send something"
    );
    expect(cardTitle(t, { ...base, reason: "buy", from: "coach", to: null })).toBe(
      "@coach wants to buy something"
    );
    expect(cardTitle(t, { ...base, reason: "post", from: null, to: null })).toBe(
      "An agent wants to post something"
    );
    expect(cardTitle(t, { ...base, reason: "delete", from: "coach", to: null })).toBe(
      "@coach wants to delete something"
    );
    expect(cardTitle(t, { ...base, reason: "hop_limit", hop: 7, to: "writer" })).toBe(
      "Agents passed this on 7 times. Let @writer go on?"
    );
    expect(cardTitle(t, { ...base, reason: "plan" })).toBe("A plan waits for your yes");
    expect(cardTitle(t, jobItem)).toBe("Run github issues create?");
    expect(cardWhere(t, jobItem)).toBe("Task: Pay the rent");
    expect(cardWhere(t, roomItem)).toBe("In Launch week");
    expect(toolWords("tools.google-calendar.events.listForDay")).toBe(
      "google calendar events list for day"
    );
  });

  test("the inbox lists room cards and Executor jobs, with where each one is", () => {
    const out = html(
      createElement(NeedsYouView, {
        items: [jobItem, roomItem],
        state: "ready",
        onDecide: () => undefined,
        onRetry: () => undefined,
      })
    );
    expect(count(out, 'data-component="ApprovalCard"')).toBe(2);
    expect(count(out, 'data-slot="card"')).toBe(1);
    expect(count(out, 'data-variant="default"')).toBe(1);
    expect(out).toContain('data-kind="job"');
    expect(out).toContain("Task: Pay the rent");
    expect(out).toContain(`href="/rooms/${ROOM}"`);
    expect(out).toContain("In Launch week");
  });

  test("the inbox: empty, loading, error and a jobs problem", () => {
    const props = { onDecide: () => undefined, onRetry: () => undefined };
    expect(html(createElement(NeedsYouView, { items: [], state: "ready", ...props }))).toContain(
      "Nothing needs you right now."
    );
    expect(html(createElement(NeedsYouView, { items: [], state: "loading", ...props }))).toContain(
      "Loading what needs you…"
    );
    const err = html(createElement(NeedsYouView, { items: [], state: "error", ...props }));
    expect(err).toContain('role="alert"');
    expect(err).toContain("Try again");
    expect(
      html(
        createElement(NeedsYouView, {
          items: [roomItem],
          state: "ready",
          jobsError: true,
          ...props,
        })
      )
    ).toContain("Executor jobs didn");
  });

  test("a room shows its cards under the agents", () => {
    const out = html(
      createElement(RoomViewBody, {
        room: { id: ROOM, title: "Launch week", purpose: null },
        agents: [],
        messages: [],
        onStop: () => undefined,
        onSend: () => true,
        approvals: [roomItem],
        onDecide: () => undefined,
      })
    );
    expect(out).toContain('data-component="RoomApprovals"');
    expect(out).toContain("Needs you in this room");
    expect(out).toContain("Let @coach act on this?");
    const none = html(
      createElement(RoomViewBody, {
        room: { id: ROOM, title: "x", purpose: null },
        agents: [],
        messages: [],
        onStop: () => undefined,
        onSend: () => true,
      })
    );
    expect(none).not.toContain("RoomApprovals");
  });

  test("every Needs-you key has English and Hebrew, and the nav has the inbox", () => {
    const he = MESSAGES.he as Record<string, string>;
    const keys = Object.keys(en).filter((k) => k.startsWith("needs.") || k === "nav.needsYou");
    expect(keys.length).toBeGreaterThan(25);
    for (const k of keys) {
      expect(en[k]?.length).toBeGreaterThan(0);
      expect(he[k]?.length).toBeGreaterThan(0);
    }
    const sidebar = readFileSync("apps/web/components/tempo/Sidebar.tsx", "utf8");
    expect(sidebar).toContain('href: "/needs-you"');
  });

  test("the migration is additive and its undo only removes the new function", () => {
    const sql = readFileSync("insforge/migrations/20261221090000_tempo-needs-you.sql", "utf8");
    const undo = readFileSync("insforge/undo/tempo_needs_you.sql", "utf8");
    const code = sql.replace(/--.*$/gm, "");
    expect(code).not.toMatch(/\b(drop|rename|alter\s+table|alter\s+column)\b/i);
    expect(code).toContain("create or replace function public.connect_needs_you(u uuid");
    expect(code).toContain("connect_allowed(u)");
    expect(code).toContain("state='needs you'");
    expect(code).toContain(
      "revoke execute on function public.connect_needs_you(uuid,jsonb) from public,anon,authenticated"
    );
    expect(undo.replace(/--.*$/gm, "").trim()).toBe(
      "drop function if exists public.connect_needs_you(uuid,jsonb);"
    );
  });
});

test("failed room reads leave the card pending for retry", async () => {
  const w = world();
  const fake = fakeAdapter();
  const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
  const id = await cardFor(w, deps);
  const input = { id, decision: "approved" as const };
  const broken: EngineDeps = { ...deps, db: (name, args) => args.op === "get" ? Promise.resolve({ room: null }) : w.db(name, args) };
  expect((await decideApproval(U, input, broken)).ok).toBe(false);
  expect(w.approvals[0].status).toBe("pending");
  expect((await decideApproval(U, input, deps)).ok).toBe(true);
  expect(fake.calls).toHaveLength(1);
});

test("approval outside the room window keeps the entire request", async () => {
  const w = world();
  const fake = fakeAdapter();
  const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
  const body = "@coach send the email to Dana " + "words ".repeat(400) + "tomorrow";
  const id = await cardFor(w, deps, body);
  w.messages.length = 0;
  expect((await decideApproval(U, { id, decision: "approved" }, deps)).ok).toBe(true);
  expect(fake.calls[0].env.text).toBe(body);
});

test("decline failures leave the card waiting", async () => {
  const w = world();
  const jobs = fakeJobs([job(JOB)]);
  await w.db("room", { u: U, op: "approval_add", a: { room: ROOM, reason: "send", payload: { from: "coach" }, connect_job_id: JOB } });
  const result = await decideApproval(U, { id: w.approvals[0].id as string, decision: "declined" },
    { db: w.db, adapters: {}, jobs: { ...jobs.port, decline: async () => false } });
  expect(result.ok).toBe(false);
  expect(w.approvals[0].status).toBe("pending");
});

test("a job that was declined before its card was saved settles the card on the next try", async () => {
  for (const far of [false, true]) {
    const w = world();
    const jobs = fakeJobs([job(JOB)]);
    const asked = await w.db("room", { u: U, op: "post", a: { room: ROOM, sender_kind: "human", body: "@coach file it", task_id: TASK } });
    await w.db("room", { u: U, op: "approval_add", a: {
      room: ROOM, reason: "send", payload: { from: "coach" }, connect_job_id: JOB,
      message_id: far ? null : (asked.message as Row).id,
    } });
    const input = { id: w.approvals[0].id as string, decision: "declined" as const };
    const down: EngineDeps = { db: async (name, args) => {
      if (args.op === "decide") throw new Error("down");
      return w.db(name, args);
    }, adapters: {}, jobs: jobs.port };
    await expect(decideApproval(U, input, down)).rejects.toThrow("down");
    expect(w.approvals[0].status).toBe("pending");
    expect(await decideApproval(U, input, { ...down, db: w.db })).toMatchObject({ ok: true, decision: "declined" });
    expect(w.approvals[0].status).toBe("declined");
    expect(jobs.declines).toEqual([JOB]);
    expect(w.messages.at(-1)?.body).toBe("@coach: declined by you.");
  }
});

test("a job list that cannot be read, or a job that ended in another way, never counts as declined", async () => {
  for (const broken of [
    { needsYou: async () => { throw new Error("down"); } },
    { needsYou: async () => [], declined: async () => { throw new Error("down"); } },
    { needsYou: async () => [], declined: async () => false },
    { declined: async () => false, decline: async () => { throw new Error("down"); } },
  ] satisfies Partial<JobsPort>[]) {
    const w = world();
    const jobs = fakeJobs([job(JOB)]);
    await w.db("room", { u: U, op: "approval_add", a: { room: ROOM, reason: "send", payload: { from: "coach" }, connect_job_id: JOB } });
    w.agents[1].status = "waiting";
    const input = { id: w.approvals[0].id as string, decision: "declined" as const };
    expect(await decideApproval(U, input, { db: w.db, adapters: {}, jobs: { ...jobs.port, ...broken } }))
      .toEqual({ ok: false, error: "no_jobs" });
    expect([w.approvals[0].status, w.agents[1].status, w.messages.length]).toEqual(["pending", "waiting", 0]);
  }
  // The job itself is read, by its id. A list of the newest ones can be too short.
  const asked: Input[] = [];
  const live = liveJobs(async (name, args) => {
    asked.push({ name, ...args });
    return { job: (args.a as Row).id === JOB ? { id: JOB, state: "declined" } : { id: JOB2, state: "done" } };
  });
  expect([await live.declined(U, JOB), await live.declined(U, JOB2)]).toEqual([true, false]);
  expect(asked[0]).toEqual({ name: "connect_needs_you", u: U, a: { id: JOB } });
});

test("a yes to a job waits when the job cannot be looked at, and runs it once afterwards", async () => {
  const w = world();
  const jobs = fakeJobs([job(JOB)]);
  await w.db("room", { u: U, op: "approval_add", a: { room: ROOM, reason: "send", payload: { from: "coach" }, connect_job_id: JOB } });
  const input = { id: w.approvals[0].id as string, decision: "approved" as const };
  const broken = { ...jobs.port, needsYou: async () => { throw new Error("down"); } };
  for (const port of [broken, undefined]) {
    expect(await decideApproval(U, input, { db: w.db, adapters: {}, jobs: port })).toEqual({ ok: false, error: "no_jobs" });
    expect([w.approvals[0].status, w.decides.length, jobs.runs.length, w.messages.length]).toEqual(["pending", 0, 0, 0]);
  }
  const order: string[] = [];
  const deps: EngineDeps = { adapters: {}, db: async (name, args) => (args.op === "decide" && order.push("yes"), w.db(name, args)), jobs: {
    ...jobs.port,
    needsYou: async (u) => (order.push("look"), jobs.port.needsYou(u)),
    run: async (u, one) => (order.push("run"), jobs.port.run(u, one)),
  } };
  expect(await decideApproval(U, input, deps)).toMatchObject({ ok: true, job: { state: "done" } });
  expect([order, jobs.runs]).toEqual([["look", "yes", "run"], [JOB]]);
});

test("a yes whose agent cannot start leaves the card waiting, and the next yes asks once", async () => {
  // Not arrived: the write never reached the database. Lost: it did, and only the answer is missing.
  for (const lost of [false, true])
    for (const failing of ["decide", "start"]) {
      const w = world();
      const fake = fakeAdapter();
      const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
      const input = { id: await cardFor(w, deps), decision: "approved" as const };
      const first = decideApproval(U, input, { ...deps, db: async (name, args) => {
        const hit = args.op === failing || (args.a as Row)[failing];
        const out = hit && !lost ? {} : await w.db(name, args);
        if (hit) throw new Error("down");
        return out;
      } });
      if (lost && failing === "decide") {
        // The yes is saved and its turn is still open: read back, it goes on at once, with this turn and one call.
        expect(await first).toMatchObject({ ok: true, results: [{ outcome: "reply" }] });
        expect(await decideApproval(U, input, deps)).toEqual({ ok: false, error: "already_decided" });
        expect([w.decides.length, fake.calls.length]).toEqual([1, 1]);
        continue;
      }
      await expect(first).rejects.toThrow("down");
      expect([w.approvals[0].status, fake.calls.length, w.agents[1].status]).toEqual(["pending", 0, "idle"]);
      expect(await decideApproval(U, input, deps)).toMatchObject({ ok: true, results: [{ outcome: "reply" }] });
      expect((await decideApproval(U, input, deps)).ok).toBe(false);
      expect(fake.calls).toHaveLength(1);
    }
});

test("a yes that nobody could take back goes on with its own turn", async () => {
  const w = world();
  const fake = fakeAdapter();
  const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
  const input = { id: await cardFor(w, deps), decision: "approved" as const };
  await expect(decideApproval(U, input, { ...deps, db: async (name, args) => {
    if (args.op === "heartbeat") throw new Error("down");
    return w.db(name, args);
  } })).rejects.toThrow("down");
  expect([w.approvals[0].status, fake.calls.length]).toEqual(["approved", 0]);
  const turn = w.approvals[0].turn_id;
  expect(turn).toBeString();
  const both = await Promise.all([decideApproval(U, input, deps), decideApproval(U, input, deps)]);
  expect(both.map((out) => out.ok).sort()).toEqual([false, true]);
  expect(fake.calls.map((c) => c.env.turnId)).toEqual([turn as string]);
});

test("a yes counts only when its agent can be asked, and a lost reply does not ask twice", async () => {
  const w = world();
  const fake = fakeAdapter();
  const deps: EngineDeps = { db: w.db, adapters: {}, adapterFor: () => fake };
  const input = { id: await cardFor(w, deps), decision: "approved" as const };
  // The agent left before the yes, or between the look at the room and the yes.
  const told = "@coach is not in this room any more. Nothing was sent.";
  const [coach] = w.agents.splice(1, 1);
  expect(await decideApproval(U, input, deps)).toEqual({ ok: false, error: "no_agent" });
  expect([w.decides.length, w.messages.at(-1)?.body]).toEqual([0, told]);
  w.agents.splice(1, 0, coach);
  expect(await decideApproval(U, input, { ...deps, db: async (name, args) => {
    if (args.op === "decide") w.agents.splice(1, 1);
    return w.db(name, args);
  } })).toEqual({ ok: false, error: "no_agent" });
  expect([w.approvals[0].status, fake.calls.length, w.messages.at(-1)?.body]).toEqual(["pending", 0, told]);
  w.agents.splice(1, 0, coach);
  // Two presses. The first is done before the answer to the second gets lost.
  let first: Promise<unknown> | undefined;
  const late = await decideApproval(U, input, { ...deps, db: async (name, args) => {
    if (args.op !== "decide") return w.db(name, args);
    await (first ??= decideApproval(U, input, deps));
    const out = await w.db(name, args);
    if (!w.decides.includes("lost")) {
      w.decides.push("lost");
      throw new Error("lost");
    }
    return out;
  } });
  expect(late).toEqual({ ok: false, error: "already_decided" });
  expect(fake.calls).toHaveLength(1);
});

test("a failed refresh or dashboard read offers retry instead of an empty inbox", () => {
  for (const issue of [{ refreshFailed: true }, { layoutsFailed: true }]) {
    const out = html(createElement(NeedsYouView, {
      state: "ready", items: [], onDecide() {}, onRetry() {}, ...issue,
    }));
    expect(out).toContain('role="alert"');
    expect(out).toContain("Try again");
    expect(out).not.toContain("Nothing needs you right now.");
  }
});
