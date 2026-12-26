// Tests of the updates area. Its wave 3 branch adds to this file.
import { expect, test } from "bun:test";
import { updatesReplies } from "../../apps/web/lib/ai/fakes/updates";
import { updates } from "../../apps/web/lib/server/ops/flow/updates";

test("updates sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await updates({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_updates", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(updatesReplies)) expect(key).toStartWith("tool:updates-");
});

import { afterAll, beforeAll, describe, spyOn } from "bun:test";
import { SQL } from "bun";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement, type ReactNode } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { AgentMap, AgentRows, listed, opens, Said, together } from "../../apps/web/components/flow/AgentMap";
import { withChosen } from "../../apps/web/components/flow/Jobs";
import { Context, Empty, type View } from "../../apps/web/components/flow/ui";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import * as operations from "../../apps/web/lib/insforge/flow/operations";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { updatesTick } from "../../apps/web/lib/server/ops/flow/updates";

/** Bun's built-in HTMLRewriter: it matches CSS selectors against the rendered markup. */
// biome-ignore lint/correctness/noUndeclaredVariables: a Bun global (bun-types), unknown to Biome.
const Rewriter = HTMLRewriter;

/** Text inside an element with the hidden attribute, and text that is not. */
function splitHidden(html: string) {
  let hiddenDepth = 0;
  let visible = "";
  let hidden = "";
  new Rewriter()
    .on("*", {
      element(el) {
        if (!el.hasAttribute("hidden")) return;
        hiddenDepth++;
        el.onEndTag(() => {
          hiddenDepth--;
        });
      },
      text(chunk) {
        if (hiddenDepth) hidden += chunk.text;
        else visible += chunk.text;
      },
    })
    .transform(html);
  return { visible, hidden };
}
import type { AgentNow, Update } from "../../apps/web/lib/updates/types";
import { everyWords, since, when } from "../../apps/web/lib/updates/words";

const SERVER = "00000000-0000-0000-0000-000000000000";
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const START = 1800000000000;
const minute = 60_000;

describe("the server", () => {
  const ask = async (body: unknown, who: string | null = A) => {
    const calls: unknown[] = [];
    const request = new NextRequest("https://beta.example.invalid/api/flow/updates", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify(body),
    });
    const response = await flowRoute(request, updates, async (_, args) => (calls.push(args), {}), async () => who);
    return { status: response.status, data: await response.json(), calls };
  };
  test("takes the owner from the session, never from the input", async () => {
    const { calls } = await ask({ op: "list", u: B, userId: B });
    expect(calls).toEqual([{ u: A, op: "list", a: { u: B, userId: B } }]);
    expect(await ask({ op: "list" }, null)).toMatchObject({ status: 403, calls: [] });
  });
  test("a browser cannot run the scheduler's work", async () => {
    for (const op of ["_tick", "_", "_anything"])
      expect(await ask({ op, now: START })).toEqual({ status: 400, data: { error: "validation" }, calls: [] });
  });
  test("the tick hands over its own moment, as the server and not as a person", async () => {
    const calls: unknown[] = [];
    await updatesTick(START, async (name, args) => (calls.push([name, args]), { made: 1, failed: 0 }));
    expect(calls).toEqual([["flow_updates", { u: SERVER, op: "_tick", a: { now: START } }]]);
  });
  test("the tick says so when one person's updates failed", async () => {
    await expect(updatesTick(START, async () => ({ made: 3, failed: 1 }))).rejects.toMatchObject({ code: "unavailable" });
    await expect(updatesTick(START, async () => ({ error: "validation" }))).rejects.toMatchObject({ code: "validation" });
  });
  test("no model is asked and no browser message is sent", () => {
    const code = readFileSync(join(import.meta.dir, "../../apps/web/lib/server/ops/flow/updates.ts"), "utf8");
    const imports = [...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual(["../../../insforge/flow/contract", "../connect", "./proposals"]);
    expect(updatesReplies).toEqual({});
  });
});

describe("the screen", () => {
  const cal = calendar("UTC");
  const draw = (node: ReactNode, view: Partial<View> = {}) =>
    renderToStaticMarkup(createElement(Context.Provider, { value: { cal, uid: A, ...view } as View }, node));
  const last: Update = {
    id: "1", who: { kind: "job", id: A, handle: null, name: "Tempo" }, kind: "working",
    body: "I am on step 2 of 3.", at: START + 15 * minute,
  };
  const job: AgentNow = { who: last.who, state: "working", doing: "Garden checklist", startedAt: START, since: null, last };
  const agent: AgentNow = {
    who: { kind: "room", id: B, handle: "scout", name: "Scout" }, state: "needs_yes", doing: "Trip", startedAt: null, since: START,
    last: { ...last, id: "2", kind: "needs_yes", body: "Scout needs your yes in “Trip”." },
  };
  test("says each state in words, what it does, since when, and its last sentence", () => {
    const html = draw(createElement(AgentRows, {
      agents: [agent, job, { ...agent, who: { ...agent.who, handle: "quiet" }, state: "resting", since: null, last: null }],
    }));
    for (const words of ["Tempo", "Garden checklist", "Working since", "I am on step 2 of 3.", "Open jobs",
      "Scout", "Trip", "Needs your yes", "Waiting since", "Open the room", "Resting"]) expect(html).toContain(words);
    expect(html).not.toContain("Resting since");
    expect(html).not.toMatch(/%|<progress|overdue|late/i);
    // Every row is a real button, so a keyboard opens it too.
    expect(html.match(/<button/g)).toHaveLength(3);
  });
  test("says a time the way a person does", () => {
    expect(when(START, cal, "2027-01-15")).toBe("today 08:00");
    expect(when(START, cal, "2027-01-16")).toBe("yesterday 08:00");
    expect(when(START, cal, "2027-02-01")).toBe("15 January 08:00");
    expect(when(START, cal, "2026-12-24")).toBe("15 January 2027 08:00");
    // No start is saved yet: it does not make one up.
    expect(since({ ...job, startedAt: null }, String)).toBe("Its first update comes in a minute");
  });
  test("waits and rests since the moment the state changed, or says that it only knows the last update", () => {
    for (const [state, words] of [["needs_yes", "Waiting since"], ["resting", "Resting since"]] as const) {
      const agent: AgentNow = { ...job, state, since: START - minute, last: { ...last, at: START } };
      expect(since(agent, String)).toBe(`${words} ${START - minute}`);
      expect(since({ ...agent, last: null }, String)).toBe(`${words} ${START - minute}`);
      expect(since({ ...agent, since: null }, String)).toBe(`Last update ${START}`);
      expect(since({ ...agent, since: null, last: null }, String)).toBeNull();
    }
  });
  test("a row opens its own job or its own room", () => {
    expect(opens(job.who)).toEqual(["jobs", A]);
    expect(opens(agent.who)).toEqual(["room", B]);
  });
  test("shows everything that is active, and older resting ones down to the last", () => {
    const many = (state: AgentNow["state"], n: number) =>
      Array.from({ length: n }, (_, i): AgentNow => ({ ...job, state, who: { ...job.who, id: `${state}${i}` } }));
    const all = [...many("needs_yes", 12), ...many("working", 13), ...many("resting", 23)];
    expect(listed(all, 10)).toEqual({ agents: all.slice(0, 35), more: true });
    expect(listed(all, 20)).toEqual({ agents: all.slice(0, 45), more: true });
    expect(listed(all, 30)).toEqual({ agents: all, more: false });
    expect(listed(all.slice(0, 35), 10).more).toBe(false);
  });
  test("Jobs finds the chosen job, also an older one, and knows when it is gone", async () => {
    const asked: string[] = [];
    const ask = (answer: () => Promise<{ id: string }>) => (id: string) => (asked.push(id), answer());
    const found = ask(async () => ({ id: "old" }));
    expect(await withChosen([{ id: "new" }], "", found)).toEqual({ jobs: [{ id: "new" }], gone: false });
    expect(await withChosen([{ id: "new" }], "new", found)).toEqual({ jobs: [{ id: "new" }], gone: false });
    expect(asked).toEqual([]);
    expect(await withChosen([{ id: "new" }], "old", found)).toEqual({ jobs: [{ id: "new" }, { id: "old" }], gone: false });
    const missing = ask(() => Promise.reject({ code: "missing" }));
    expect(await withChosen([{ id: "new" }], "old", missing)).toEqual({ jobs: [{ id: "new" }], gone: true });
    // No connection is not the same as gone.
    await expect(withChosen([], "old", ask(() => Promise.reject({ code: "unavailable" })))).rejects.toMatchObject({ code: "unavailable" });
  });
  test("shows saved text as text, never as markup", () => {
    const html = draw(createElement(Said, { updates: [{ ...last, body: "“<img src=x>” is stopped." }] }));
    expect(html).toContain("&lt;img src=x&gt;");
  });
  test("does not say that nobody works before it knows", () => {
    const html = draw(createElement(AgentMap));
    const { visible, hidden } = splitHidden(html);
    expect(visible).toContain("Looking for who is working…");
    expect(hidden).not.toContain("Looking for who is working…");
    // The whole hidden text is this one sentence, and nothing after it.
    expect(hidden.trim()).toMatch(/^No agents are working, and [^.]+\.$/);
    expect(visible).not.toMatch(/No agents are working, and [^.]+\./);
    expect(html.match(/No agents are working, and [^.]+\./g)).toHaveLength(1);
  });
  test("practice never calls the server", () => {
    const call = spyOn(operations, "callFlow");
    try {
      const html = draw(createElement(AgentMap), { mock: true });
      // The shared part with this one sentence, and not one element or word more.
      expect(html).toBe(draw(createElement(Empty, null, "Agents do not work in practice.")));
      expect(call).not.toHaveBeenCalled();
    } finally {
      call.mockRestore();
    }
  });
  test("a refresh keeps the older updates that someone reads, and never leaves a gap", () => {
    const list = (...ids: number[]) => ids.map((id) => ({ ...last, id: String(id) }));
    const ids = (x: { updates: Update[] }) => x.updates.map(({ id }) => Number(id));
    expect(ids(together(list(5, 4), list(4, 3, 2), true, 2))).toEqual([5, 4, 3, 2]);
    expect(together(list(5, 4), list(4, 3, 2), false, 2).more).toBe(false);
    expect(together(list(9, 8), list(4, 3, 2), false, 2)).toEqual({ updates: list(9, 8), more: true });
    expect(together(list(1), [], false, 2)).toEqual({ updates: list(1), more: false });
  });
  test("offers 15, 30, 60 and none", () => {
    expect(Object.keys(everyWords)).toEqual(["0", "15", "30", "60"]);
  });
});

// The rules one by one: insforge/tests/updates-wave3.sql. Here: more than one connection at the same time.
const pg = [process.env.PG_BIN, "/usr/lib/postgresql/16/bin", "/usr/lib/postgresql/17/bin"].find(
  (bin) => bin && existsSync(join(bin, "initdb"))
);
describe.skipIf(!pg)("ticks at the same moment, on a real Postgres", () => {
  const home = mkdtempSync(join(tmpdir(), "wave-updates-"));
  const port = Number(process.env.TEMPO_WALK_PG_PORT || 55570);
  const root = join(import.meta.dir, "../..");
  const command = (tool: string, ...args: string[]) => {
    const { success, stderr } = Bun.spawnSync([join(pg!, tool), ...args], { stdout: "ignore", stderr: "pipe" });
    if (!success) throw Error(`${tool}: ${stderr}`);
  };
  let db: SQL;
  const connect = (max: number) =>
    new SQL({ adapter: "postgres", path: `${home}/.s.PGSQL.${port}`, username: "postgres", database: "postgres", max });
  /** The way the server calls a function. `on` picks the connection. */
  const call = (on: SQL): Rpc => async (name, { u, op, a }) => {
    const [row] = await on.unsafe(`select public.${name}($1::uuid, $2, $3::text::jsonb) as answer`, [u, op, JSON.stringify(a)] as string[]);
    return row.answer;
  };
  const tick = async (at: number, on = db) =>
    (await call(on)("flow_updates", { u: SERVER, op: "_tick", a: { now: at } })).made as number;
  const saved = (who = A) => db`select kind, body, at::float8 as at from public.agent_updates where user_id = ${who} order by seq`;
  async function running(who: string, goal: string) {
    const step = { action: "actions", text: "Draft two small actions" };
    const { run } = (await call(db)("flow_jobs", { u: who, op: "start", a: { goal, plan: [step, step, step] } })) as { run: { id: string; version: number } };
    await call(db)("flow_jobs", { u: who, op: "approve", a: { id: run.id, version: run.version } });
    return run.id;
  }
  beforeAll(async () => {
    command("initdb", "-D", `${home}/data`, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
    command("pg_ctl", "-D", `${home}/data`, "-l", `${home}/log`, "-o", `-k '${home}' -h '' -p ${port} -c fsync=off`, "-w", "start");
    const setup = connect(1);
    await setup.unsafe(readFileSync(join(root, "scripts/insforge-local/stub.sql"), "utf8")).simple();
    await setup`set role project_admin`;
    for (const file of readdirSync(join(root, "insforge/migrations")).filter((f) => f.endsWith(".sql")).sort())
      await setup.unsafe(readFileSync(join(root, "insforge/migrations", file), "utf8")).simple();
    await setup`reset role`;
    for (const id of [A, B]) {
      await setup`insert into auth.users(id, email, email_verified) values (${id}, ${`${id}@example.invalid`}, true)`;
      await setup`update public.account_gate set approval_status = 'approved' where user_id = ${id}`;
    }
    await setup.close();
    db = connect(8);
  }, 60_000);
  afterAll(async () => {
    await db?.close();
    command("pg_ctl", "-D", `${home}/data`, "-m", "immediate", "stop");
    rmSync(home, { recursive: true });
  });

  test("eight ticks at once write each moment once, for both people", async () => {
    await running(A, "Garden checklist");
    await running(B, "Trip notes");
    const jobsAndRooms = () => db`select to_jsonb(j) as row from public.harness_runs j union all select to_jsonb(s) from public.harness_steps s
      union all select to_jsonb(g) from public.room_agents g union all select to_jsonb(r) from public.rooms r order by 1`;
    const before = [...(await jobsAndRooms())];
    expect(before).toHaveLength(8);
    for (const [round, kinds] of [
      [0, ["start"]],
      [15, ["start", "working"]],
      [30, ["start", "working", "working"]],
    ] as [number, string[]][]) {
      const made = await Promise.all(Array.from({ length: 8 }, () => tick(START + round * minute)));
      expect(made.reduce((sum, n) => sum + n)).toBe(2);
      for (const who of [A, B]) expect((await saved(who)).map((x: { kind: string }) => x.kind)).toEqual(kinds);
    }
    // B4: not one column of a job or a room changed.
    expect([...(await jobsAndRooms())]).toEqual(before);
    expect(await db`select id from public.coach_outreach`).toHaveLength(0);
  });

  test("a tick beside an unfinished tick writes nothing, and the jobs worker is not held up", async () => {
    const first = await db.reserve();
    try {
      await first`begin`;
      expect(await tick(START + 45 * minute, first)).toBe(2);
      // The first one has not committed yet.
      expect(await tick(START + 45 * minute)).toBe(0);
      const { work } = (await call(db)("flow_jobs", { u: SERVER, op: "_claim", a: { now: START } })) as { work: unknown[] };
      expect(work).toHaveLength(2);
      await first`commit`;
    } finally {
      first.release();
    }
    expect(await tick(START + 45 * minute)).toBe(0);
    expect((await saved()).filter((x: { at: number }) => x.at === START + 45 * minute)).toHaveLength(1);
  });

  test("a tick that breaks off leaves the moment for the next one", async () => {
    const at = START + 60 * minute;
    await db.begin(async (tx) => {
      expect(await tick(at, tx as unknown as SQL)).toBe(2);
      throw Error("the server went down");
    }).catch((error) => expect(error.message).toBe("the server went down"));
    expect(await tick(at + minute)).toBe(2);
    expect(await tick(at + 2 * minute)).toBe(0);
  });

  test("two different choices at once: one is saved, the other is told that it is stale", async () => {
    const settings = (a: Record<string, unknown>) => call(db)("flow_updates", { u: A, op: "settings", a });
    const { settings: seen } = (await settings({})) as { settings: { version: number } };
    const answers = await Promise.all([30, 60].map((everyMinutes) => settings({ change: { everyMinutes }, version: seen.version })));
    expect(answers.filter((x) => "error" in x)).toEqual([{ error: "stale" }]);
    const won = answers.find((x) => "settings" in x) as { settings: unknown };
    expect(await settings({})).toEqual(won);
    // The other person keeps 15.
    expect(await call(db)("flow_updates", { u: B, op: "settings", a: {} })).toEqual({ settings: { everyMinutes: 15, version: 1 } });
  });

  test("a signed-in person reads neither table directly", async () => {
    for (const table of ["agent_updates", "update_settings"])
      await expect(
        db.begin(async (tx) => {
          await tx`set local role authenticated`;
          await tx`select set_config('request.jwt.claim.sub', ${B}, true)`;
          return await tx.unsafe(`select * from public.${table}`);
        })
      ).rejects.toThrow(/permission denied/);
  });

  test("a reply before the first tick is reported once across concurrent ticks and a restart", async () => {
    const room = (op: string, a: Record<string, unknown>, u = A) => call(db)("room", { u, op, a });
    const { room: { id } } = await room("create", { title: "טיול" }) as { room: { id: string } };
    const scout = { room: id, handle: "scout" };
    await room("add_agent", { ...scout, display_name: "Scout", kind: "webhook" });
    await room("set_status", { ...scout, status: "working" });
    await room("post", { room: id, sender_kind: "agent", sender_handle: "scout", body: "מוכן" });
    await room("set_status", { ...scout, status: "idle" });
    const at = START + 63 * minute;
    await Promise.all([tick(at), tick(at)]);
    const reports = () => db`select user_id, kind, body from agent_updates where who_id=${id} order by seq`;
    const expected = [{ user_id: A, kind: "done", body: "Scout answered in “טיול”. It is resting now." }];
    expect([...(await reports())]).toEqual(expected);

    await db.close();
    command("pg_ctl", "-D", `${home}/data`, "-l", `${home}/log`, "-m", "fast", "-w", "restart");
    db = connect(8);
    await tick(at + minute);
    expect([...(await reports())]).toEqual(expected);
    expect(await room("get", scout, B)).toMatchObject({ ok: false, room: null });
    expect(await room("set_status", { ...scout, status: "working" }, B)).toMatchObject({ ok: false });
    expect([...(await db`select status from room_agents where room_id=${id}`)]).toEqual([{ status: "idle" }]);
  }, 30_000);
});
