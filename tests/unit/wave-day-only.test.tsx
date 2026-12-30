import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// A task that was given only a day keeps that day, without an hour, in every time zone.
// The database side is in insforge/tests/tasks-due-day.sql and .sh.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newTaskBlock, tempoFence } from "../../apps/web/lib/editor/markdown-model";
import { SQL } from "bun";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { callFlow, operations, type Undo } from "../../apps/web/lib/insforge/flow/operations";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { dateWords, dayLists, taskDay, weekGroups } from "../../apps/web/lib/projects/board";
import { memoryStore, saveTask } from "../../apps/web/lib/projects/store";
import { type Day, openTasks, planMessages } from "../../apps/web/lib/self/plan";
import { sameCaptureThing } from "../../apps/web/lib/server/ops/flow/capture";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";
import { today } from "../../apps/web/lib/server/ops/flow/today";
import { words } from "../../apps/web/lib/time/words";
import { planRow, writable } from "../../packages/utils/src/tempo-schemas";

const berlin = calendar("Europe/Berlin");
const readers = ["Asia/Jerusalem", "America/Los_Angeles", "UTC", "Europe/Berlin", "Pacific/Kiritimati"];
const hour = /\d{1,2}:\d{2}|\b[AP]M\b/i;
const ID = "10000000-0000-4000-8000-000000000001";
/** What a screen in Berlin saves for a day. Written by hand, so the old code can run these tests too. */
const saved = (day: string) => ({ dueAt: berlin.startOfDay(day), dueOn: day });

describe("saved in Berlin with only a day", () => {
  // Berlin and Jerusalem change on 25 October 2026, Los Angeles on 1 November, Berlin again on 28 March 2027.
  for (const day of ["2026-10-24", "2026-10-25", "2026-10-26", "2026-11-01", "2026-11-02", "2026-12-29", "2027-03-28"])
    test(`${day} is that day, without an hour, in every zone`, () => {
      for (const zone of readers) {
        const cal = calendar(zone);
        const task = { doOn: null, ...saved(day) };
        const on = (today: string) => dateWords({ ...task, today, cal, compact: "list" });
        expect(on(day), zone).toBe("by today");
        expect(on(shift(day, -1)), zone).toBe("by tomorrow");
        expect(on(shift(day, 1)), zone).toBe("by yesterday");
        expect(on(shift(day, -20)), zone).not.toMatch(hour);
        expect(taskDay(task, day, cal), zone).toEqual({ day, bucket: "today" });
        expect(taskDay(task, shift(day, 1), cal).bucket, zone).toBe("left");
        expect(taskDay(task, shift(day, -1), cal).bucket, zone).toBe("future");
        expect(dayLists([task], day, cal).current, zone).toHaveLength(1);
        expect(weekGroups([{ id: "a", ...task }], day, 1, cal), zone).toEqual(
          weekGroups([{ id: "a", ...task }], day, 1, berlin)
        );
        // Calendar's list of tasks without a place.
        expect(words(zone, cal.startOfDay(day)).due(task.dueAt, task.dueOn), zone).toBe("by today");
      }
    });
});

describe("rows without a stored day read as before", () => {
  const read = (zone: string, dueAt: number, dueOn?: null) => {
    const cal = calendar(zone);
    return dateWords({ dueAt, dueOn, today: "2026-12-27", cal, compact: "list" }).replace(/\s/g, " ");
  };
  test("an old day from Berlin and an old hour stay exactly as they were shown", () => {
    const day = berlin.at("2026-12-29"), timed = berlin.at("2026-12-29", "15:00");
    for (const none of [undefined, null] as const) {
      expect(read("Europe/Berlin", day, none)).toBe("by Tuesday");
      expect(read("Asia/Jerusalem", day, none)).toMatch(/^by Tuesday 0?1:00/);
      expect(read("America/Los_Angeles", day, none)).toMatch(/^by tomorrow (3:00|15:00)/);
      expect(read("Europe/Berlin", timed, none)).toMatch(/^by Tuesday (3:00|15:00)/);
    }
  });
  test("an hour chosen on purpose that is midnight somewhere else still shows", () => {
    // 4 PM on Sunday in Los Angeles is midnight in UTC.
    expect(read("America/Los_Angeles", Date.parse("2026-12-28T00:00:00Z"), null)).toMatch(/^by today (4:00|16:00)/);
    expect(read("Asia/Jerusalem", Date.parse("2026-12-28T00:00:00Z"), null)).toMatch(/^by tomorrow 0?2:00/);
  });
});

describe("saving", () => {
  const jerusalem = calendar("Asia/Jerusalem");
  test("a form with only a day saves the day, and an untouched field saves nothing", () => {
    expect(berlin.onlyDay("2026-12-29")).toEqual(saved("2026-12-29"));
    expect(jerusalem.dueChange(saved("2026-12-29"), "2026-12-29")).toEqual({});
    expect(jerusalem.dueChange(saved("2026-12-29"), "2026-12-30")).toEqual({ dueAt: jerusalem.at("2026-12-30"), dueOn: "2026-12-30" });
    expect(jerusalem.dueChange(saved("2026-12-29"), "")).toEqual({ dueAt: null, dueOn: null });
    expect(jerusalem.dueChange({}, "")).toEqual({});
    // An old hour survives a change of the title.
    expect(berlin.dueChange({ dueAt: berlin.at("2026-12-29", "15:00") }, "2026-12-29")).toEqual({});
  });
  test("a day that midnight skips can be saved", () => {
    // Beirut goes from 00:00 to 01:00 on 28 March 2027.
    const cal = calendar("Asia/Beirut");
    const { dueAt } = cal.onlyDay("2027-03-28");
    expect(cal.date(dueAt)).toBe("2027-03-28");
    expect(cal.date(dueAt - 1)).toBe("2027-03-27");
  });
  test("a day becomes an hour and a day again, also when the writer does not name the day", async () => {
    const { client, account } = practice();
    const uid = account.user.id;
    const now = async () => (await client.list(uid, "tasks"))[0];
    await client.create(uid, "tasks", { id: ID, title: "Rent", status: "todo", priority: "medium", ...saved("2026-12-29") });
    await client.update(uid, "tasks", ID, { title: "Pay the rent" });
    expect(await now()).toMatchObject(saved("2026-12-29"));
    const timed = berlin.at("2026-12-29", "15:00");
    await client.update(uid, "tasks", ID, { dueAt: timed });
    expect(await now()).toMatchObject({ dueAt: timed, dueOn: null });
    await client.update(uid, "tasks", ID, saved("2026-12-29"));
    await client.update(uid, "tasks", ID, { dueAt: saved("2026-12-29").dueAt });
    // The same moment, given on purpose, is a moment. In Jerusalem it has an hour.
    expect(dateWords({ ...(await now()), today: "2026-12-27", cal: calendar("Asia/Jerusalem"), compact: "list" })).toMatch(/1:00/);
    await client.update(uid, "tasks", ID, saved("2026-12-30"));
    expect(await now()).toMatchObject(saved("2026-12-30"));
    await client.update(uid, "tasks", ID, { dueAt: null });
    expect(await now()).toMatchObject({ dueAt: null, dueOn: null });
  });
  test("the project dates keep the same rule", async () => {
    memoryStore.reset();
    memoryStore.task(ID, { userId: "a", updatedAt: 1, ...saved("2026-12-29") });
    const live = memoryStore.live("a");
    expect(await saveTask(live, ID, 1, { doOn: "2026-12-28" })).toMatchObject(saved("2026-12-29"));
    expect(await saveTask(live, ID, 2, { dueAt: berlin.at("2026-12-29", "15:00") })).toMatchObject({ dueOn: null });
    memoryStore.reset();
  });
  test("Undo brings the task back with its day", async () => {
    const { client, account } = practice();
    const uid = account.user.id;
    const undo: Undo[] = [];
    const act = operations(client, uid, (item) => undo.push(item));
    await client.create(uid, "tasks", { id: ID, title: "Rent", status: "todo", priority: "medium", ...saved("2026-12-29") });
    const row = async () => (await client.list(uid, "tasks"))[0];
    await act.remove("tasks", ID);
    expect(await row()).toBeUndefined();
    await undo.pop()?.restore();
    expect(await row()).toMatchObject(saved("2026-12-29"));
    await act.tick(await row());
    await undo.pop()?.restore();
    expect(await row()).toMatchObject({ status: "todo", ...saved("2026-12-29") });
  });
  test("a plan from Coach or Capture carries the day, and older calls still pass", async () => {
    const { client, account } = practice();
    await client.addPlan(account.user.id, [{ id: ID, title: "Rent", ...saved("2026-12-29") }]);
    expect((await client.list(account.user.id, "tasks"))[0]).toMatchObject(saved("2026-12-29"));
    expect(planRow.safeParse({ id: ID, title: "Rent", ...saved("2026-12-29") }).success).toBe(true);
    expect(planRow.safeParse({ id: ID, title: "Rent", dueAt: 1 }).success).toBe(true);
    expect(planRow.safeParse({ id: ID, title: "Rent", dueAt: 1, dueOn: "tomorrow" }).success).toBe(false);
    expect(writable.tasks.partial().safeParse({ dueAt: null, dueOn: null }).success).toBe(true);
  });
  test("a page hands the day to the database and refuses one that is no day", async () => {
    const seen: Record<string, unknown>[] = [];
    const db = async (_: string, args: Record<string, unknown>) => (seen.push(args.a as Record<string, unknown>), { saved: true });
    const input = { noteId: ID, title: "Page", before: "", body: "", ...saved("2026-12-29") };
    await pages({ u: "a", op: "save_tasks", input, db });
    expect(seen[0]).toMatchObject(saved("2026-12-29"));
    const { dueOn: _, ...older } = input;
    await pages({ u: "a", op: "save_tasks", input: older, db });
    expect(seen[1]).not.toHaveProperty("dueOn");
    for (const dueOn of ["2026-02-30", "soon", 5])
      await expect(pages({ u: "a", op: "save_tasks", input: { ...input, dueOn }, db })).rejects.toMatchObject({ code: "validation" });
  });
  test("a card finds the same task, with a stored day and with an old row", () => {
    const card = { title: "Order seeds", ...saved("2026-12-29") };
    const same = (task: Record<string, unknown>) => sameCaptureThing("Order seeds", "Order seeds", card, task, berlin);
    expect(same({ dueAt: calendar("UTC").at("2026-12-29"), dueOn: "2026-12-29" })).toBe(true);
    expect(same({ dueAt: berlin.at("2026-12-29"), dueOn: null })).toBe(true);
    expect(same(saved("2026-12-30"))).toBe(false);
    expect(same({ dueAt: berlin.at("2026-12-29", "15:00"), dueOn: null })).toBe(false);
  });
});

/** The lines of the tasks as "Plan my day with me" sends them to the model. */
function promptOf(day: Day) {
  const cal = calendar(day.plan.timezone);
  const sent = planMessages({
    day, tasks: openTasks(day, []), memories: [], skills: [], words: null, dial: "dial", text: "", retired: [],
    now: cal.startOfDay(day.plan.date) + 9 * 3600_000,
  });
  return sent.map((m) => m.content).join("\n").split("\n").filter((l) => /^\[T\d+\]/.test(l)).map((l) => l.replace(/^\[T\d+\] /, ""));
}

describe("the prompt of Plan my day with me", () => {
  // SQL gives dueDay. The date of a moment in the reader's zone is tested on Postgres below.
  const ask = (date: string, zone: string, task: object) =>
    promptOf({
      plan: { date, timezone: zone, mood: null, mode: "normal" }, events: [], blocks: [], load: { minutes: 0, limit: 240 },
      tasks: [{ id: ID, title: "Send draft", dueAt: null, timeEstimate: null, ...task }],
    })[0];
  test("a deadline is today, earlier or later in every zone, as a day and as a moment", () => {
    for (const zone of readers) for (const day of ["2026-10-25", "2026-11-01", "2026-12-29"])
      for (const due of [saved(day), { dueAt: calendar(zone).at(day, "15:30"), dueOn: null }]) {
        const task = { ...due, dueDay: day };
        expect(ask(day, zone, task), zone).toBe("Send draft, due today");
        expect(ask(shift(day, 1), zone, task), zone).toBe("Send draft, due earlier");
        expect(ask(shift(day, -1), zone, task), zone).toBe("Send draft, due later");
      }
  });
  test("no date says nothing", () => {
    expect(ask("2026-12-29", "UTC", { dueOn: null, dueDay: null })).toBe("Send draft");
  });
});

const pg = [process.env.PG_BIN, "/usr/lib/postgresql/16/bin", "/usr/lib/postgresql/17/bin"].find((bin) => bin && existsSync(join(bin, "initdb")));
describe.skipIf(!pg)("each writer on a real local Postgres, read back on the screen and in the prompt", () => {
  const root = join(import.meta.dir, "../..");
  const home = mkdtempSync(join(tmpdir(), "wave-day-only-"));
  const port = Number(process.env.TEMPO_WALK_PG_PORT || 55719);
  const A = "20000000-0000-4000-8000-00000000000a", HASH = "e".repeat(64), DAY = "2026-12-29";
  const moment = berlin.at(DAY);
  const command = (tool: string, ...args: string[]) => {
    const { success, stderr } = Bun.spawnSync([join(pg as string, tool), ...args], { stdout: "ignore", stderr: "pipe" });
    if (!success) throw Error(`${tool}: ${stderr}`);
  };
  const connect = () => new SQL({ adapter: "postgres", path: `${home}/.s.PGSQL.${port}`, username: "postgres", database: "postgres", max: 1 });
  let db: SQL;
  beforeAll(async () => {
    command("initdb", "-D", `${home}/data`, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
    command("pg_ctl", "-D", `${home}/data`, "-l", `${home}/log`, "-o", `-k '${home}' -h '' -p ${port} -c fsync=off`, "-w", "start");
    db = connect();
    const file = (path: string) => db.unsafe(readFileSync(join(root, path), "utf8")).simple();
    await file("scripts/insforge-local/stub.sql");
    await db`set role project_admin`;
    for (const name of readdirSync(join(root, "insforge/migrations")).filter((f) => f.endsWith(".sql")).sort()) await file(`insforge/migrations/${name}`);
    await db`reset role`;
    await db`insert into auth.users(id,email,email_verified) values(${A},'a@example.invalid',true)`;
    await db`update public.account_gate set approval_status='approved',is_active=true where user_id=${A}`;
    await db`update public.profiles set onboarded_at=1 where user_id=${A}`;
    await db`insert into public.user_preferences(user_id,time_zone,created_at,updated_at) values(${A},'Europe/Berlin',1,1)`;
    await db`insert into public.mcp_tokens(user_id,name,token_hash,prefix,created_at,updated_at) values(${A},'Local',${HASH},'tmcp_eee',1,1)`;
    await db`select set_config('request.jwt.claim.sub',${A},false),set_config('request.jwt.claim.role','authenticated',false),
      set_config('request.jwt.claims',${JSON.stringify({ sub: A, role: "authenticated" })},false)`;
  }, 60_000);
  afterAll(async () => {
    await db?.close();
    command("pg_ctl", "-D", `${home}/data`, "-m", "immediate", "stop");
    rmSync(home, { recursive: true });
  });
  /** Saves as the person in Berlin, with the rights of a browser. */
  async function asPerson(run: () => Promise<unknown>) {
    await db`update public.user_preferences set time_zone='Europe/Berlin' where user_id=${A}`;
    await db`set role authenticated`;
    try {
      await run();
    } finally {
      await db`reset role`;
    }
  }
  /** What the person reads two days before in this zone, and what the model reads on that day. */
  async function read(title: string, zone: string) {
    await db`update public.user_preferences set time_zone=${zone} where user_id=${A}`;
    const [row] = await db`select due_at,due_on::text as due_on from public.tasks where user_id=${A} and title=${title} and deleted_at is null`;
    const cal = calendar(zone);
    const task = { dueAt: row.due_at === null ? null : Number(row.due_at), dueOn: row.due_on as string | null };
    const [{ out }] = await db`select public.flow_today(${A},'open_day',jsonb_build_object('date',${DAY}::text)) as out`;
    return {
      screen: dateWords({ ...task, today: shift(DAY, -2), cal, compact: "list" }).replace(/\s/g, " "),
      prompt: promptOf(out as Day).find((l) => l.startsWith(title)) ?? "not in the prompt",
    };
  }
  async function onlyDay(title: string) {
    for (const zone of readers) expect(await read(title, zone), zone).toEqual({ screen: "by Tuesday", prompt: `${title}, due today` });
  }
  async function inLosAngeles(title: string, screen: RegExp) {
    expect((await read(title, "America/Los_Angeles")).screen).toMatch(screen);
  }
  const add = async (title: string) => {
    const id = crypto.randomUUID();
    await asPerson(() => db`insert into public.tasks(id,user_id,title,status,priority,due_at,due_on,created_at,updated_at)
      values(${id},${A},${title},'todo','medium',${moment},${DAY},1,1)`);
    return id;
  };
  const linked = (id: string, fields: object) => asPerson(() => db`select public.flow_save_linked('tasks',${id},true,${JSON.stringify(fields)}::text::jsonb)`);
  const assistant = async (a: object) => {
    const [{ out }] = await db`select public.connect_mcp(${HASH},'task_update',${JSON.stringify(a)}::text::jsonb) as out`;
    return out.task as { dueOn: string | null; dueAtMs: number | null };
  };

  const writePage = (fields: Record<string, unknown>, op = "create_week", connection = db, owner: string = A) => pages({
    u: owner, op, input: fields,
    db: async (name, args) => {
      expect(name).toBe("flow_pages");
      const a = JSON.stringify(args.a);
      const [row] = args.attempt_id
        ? await connection`select public.flow_pages(${owner},${args.op},${a}::text::jsonb,${args.previous_body},${args.attempt_id}::uuid) as result`
        : args.week_start
        ? await connection`select public.flow_pages(${owner},${args.op},${a}::text::jsonb,${args.previous_body},${args.week_start}::date) as result`
        : await connection`select public.flow_pages(${owner},${args.op},${a}::text::jsonb,${args.previous_body}) as result`;
      return row.result;
    },
  });

  test("template attempts are owner-scoped and replay without updating the page", async () => {
    const attemptId = crypto.randomUUID();
    const input = { attemptId, title: "Retry", before: "", body: tempoFence(newTaskBlock("Retry task")), ...saved(DAY) };
    const other = connect();
    try {
      const first = await Promise.all([writePage(input, "from_template"), writePage(input, "from_template", other)]);
      for (const result of first) expect(result).toMatchObject({ noteId: attemptId });
    } finally {
      await other.close();
    }
    await writePage({ ...input, title: "Different", body: "Different" }, "from_template");
    const [page] = await db`select title,body from notes where id=${attemptId}`;
    expect(page).toMatchObject({ title: input.title, body: input.body });
    expect(await db`select id from tasks where user_id=${A} and title='Retry task'`).toHaveLength(1);
    const foreign = crypto.randomUUID();
    await db`insert into auth.users(id,email,email_verified) values(${foreign},'other@example.invalid',true)`;
    await expect(writePage(input, "from_template", db, foreign)).rejects.toMatchObject({ code: "missing" });
    expect(await db`select id from notes where user_id=${foreign} and title='Retry'`).toHaveLength(0);
    await expect(writePage({ ...input, attemptId: "bad" }, "from_template")).rejects.toMatchObject({ code: "validation" });
    const plain = { ...input, body: "Plain", attemptId: crypto.randomUUID() };
    for (let i = 0; i < 2; i++) expect(await writePage(plain, "from_template")).toMatchObject({ noteId: plain.attemptId });
    const { attemptId: _, ...legacy } = input;
    await writePage(legacy, "from_template");
    expect(await db`select id from tasks where user_id=${A} and title='Retry task'`).toHaveLength(2);
  });

  test("a failed second task rolls back the week and the first task", async () => {
    const task = { source: "x", start: 1, existing: false, block: newTaskBlock("Rolled back") };
    const bad = { ...task, block: { ...newTaskBlock("Invalid"), data: { scheduledAt: "invalid" } } };
    const args = { title: "Rollback", body: "x", ...saved(DAY), tasks: [task, bad] };
    await expect(Promise.resolve(db`select public.flow_pages(${A},'create_week',${JSON.stringify(args)}::text::jsonb,'','2026-12-21'::date)`))
      .rejects.toMatchObject({ errno: "22007" });
    expect(await db`select id from notes where user_id=${A} and date='2026-12-21'`).toHaveLength(0);
    expect(await db`select id from tasks where user_id=${A} and title='Rolled back'`).toHaveLength(0);
  });

  test("first weekly save, lost reply, another tab and repeat save", async () => {
    const date = "2026-12-28";
    const body = tempoFence(newTaskBlock("Weekly first"));
    const input = { date, title: date, before: "", body, ...saved(DAY) };
    const readTasks = () => db`select t.id,t.title,t.due_on::text as day from tasks t
      where t.user_id=${A} and t.title like 'Weekly %' order by t.title`;
    const interrupted = (commit: boolean) => callFlow("pages", "create_week", input, Object.assign(
      async () => {
        if (commit) await writePage(input);
        throw new TypeError("disconnected");
      }, { preconnect: fetch.preconnect }
    ));
    await expect(interrupted(false)).rejects.toMatchObject({ code: "unavailable" });
    expect(await readTasks()).toHaveLength(0);
    await expect(interrupted(true)).rejects.toMatchObject({ code: "unavailable" });
    const first = await readTasks();
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ title: "Weekly first", day: DAY });
    await writePage(input);
    expect(await readTasks()).toEqual(first);
    await writePage({ ...input, body: tempoFence(newTaskBlock("Weekly second")) });
    await writePage(input);
    const both = await readTasks();
    expect(both).toHaveLength(2);
    expect(both[0]).toEqual(first[0]);
    expect(both[1]).toMatchObject({ title: "Weekly second", day: DAY });
    const notes = await db`select id,body from notes where user_id=${A} and date=${date} and page_type='weekly'`;
    expect(notes).toHaveLength(1);
    for (const task of both) expect(notes[0].body).toContain(task.title);
    await writePage({ ...input, noteId: notes[0].id, body: notes[0].body, before: notes[0].body }, "save_tasks");
    expect(await readTasks()).toEqual(both);
  });

  test("two tabs creating the same week keep both tasks across retries", async () => {
    const other = connect();
    try {
      const race = { before: "", ...saved(DAY), date: "2027-01-04", title: "2027-01-04" };
      const left = { ...race, body: tempoFence(newTaskBlock("Parallel left")) };
      const right = { ...race, body: tempoFence(newTaskBlock("Parallel right")) };
      await Promise.all([writePage(left), writePage(right, "create_week", other)]);
      await Promise.all([writePage(right), writePage(left, "create_week", other)]);
      const linked = await db`select n.id,t.title from notes n join page_tasks p on p.note_id=n.id
        join tasks t on t.id=p.task_id where n.user_id=${A} and n.date=${race.date} order by t.title`;
      expect(linked.map(row => row.title)).toEqual(["Parallel left", "Parallel right"]);
      expect(linked[0].id).toBe(linked[1].id);
    } finally {
      await other.close();
    }
  });

  test("a day from the form, a plan, a card and a page", async () => {
    await add("Form");
    await asPerson(() => db`select public.flow_add_plan(${JSON.stringify([{ id: crypto.randomUUID(), title: "Plan", due_at: moment, due_on: DAY }])}::text::jsonb)`);
    await db`select public.flow_proposal_task(${A},'save',gen_random_uuid(),${JSON.stringify({ title: "Card", dueAt: moment, dueOn: DAY })}::text::jsonb)`;
    const [note] = await db`insert into public.notes(user_id,title,body,created_at,updated_at) values(${A},'Page','',1,1) returning id`;
    const task = (title: string, more = {}) => ({ source: "x", start: 1, existing: false, block: { id: title, data: { title, status: "todo", ...more } } });
    await db`select public.flow_pages(${A},'save_tasks',${JSON.stringify({
      noteId: note.id, title: "Page", body: "x", dueAt: moment, dueOn: DAY, tasks: [task("Written"), task("With an hour", { scheduledAt: new Date(moment).toISOString() })],
    })}::text::jsonb,'')`;
    for (const title of ["Form", "Plan", "Card", "Written"]) await onlyDay(title);
    // The same moment, but with an hour in the page.
    await inLosAngeles("With an hour", /^by tomorrow (3:00|15:00)/);
  }, 20_000);
  test("an assistant: a title keeps the day, a moment is a moment, also the same one", async () => {
    const taskId = await add("Assistant");
    expect(await assistant({ taskId, title: "Assistant two" })).toMatchObject({ dueOn: DAY, dueAtMs: null });
    await onlyDay("Assistant two");
    expect(await assistant({ taskId, dueAtMs: moment })).toMatchObject({ dueOn: null, dueAtMs: moment });
    await inLosAngeles("Assistant two", /^by tomorrow (3:00|15:00)/);
    // Planned for that day, it is in the prompt, and there its moment lies the day before.
    await db`update public.tasks set do_on=${DAY} where id=${taskId}`;
    expect((await read("Assistant two", "America/Los_Angeles")).prompt).toBe("Assistant two, due earlier");
  }, 20_000);
  test("a task with a project: the same rule, and the day wins over a moment of another hour", async () => {
    const id = await add("Linked");
    await linked(id, { title: "Linked two", project_id: null });
    await onlyDay("Linked two");
    await linked(id, { project_id: null, due_on: DAY, due_at: Date.parse("2026-12-29T09:37:00Z") });
    await onlyDay("Linked two");
    expect(Number((await db`select due_at from public.tasks where id=${id}`)[0].due_at)).toBe(moment);
    await linked(id, { project_id: null, due_at: moment });
    await inLosAngeles("Linked two", /^by tomorrow (3:00|15:00)/);
  }, 20_000);
  test("a direct write from the browser", async () => {
    const id = await add("Direct");
    await asPerson(() => db`update public.tasks set due_at=${moment + 1},due_on=${DAY} where id=${id}`);
    await onlyDay("Direct");
    expect(Number((await db`select due_at from public.tasks where id=${id}`)[0].due_at)).toBe(moment);
    await asPerson(() => db`update public.tasks set due_at=${moment} where id=${id}`);
    await inLosAngeles("Direct", /^by tomorrow (3:00|15:00)/);
    await asPerson(() => db`update public.tasks set due_on=${DAY} where id=${id}`);
    await onlyDay("Direct");
  }, 20_000);
  /** The two prompts of this day as the model gets them. SQL opens the day, at 18:00 UTC. Nothing leaves the machine. */
  async function bothPrompts(browserZone: string) {
    // What was asked goes to SQL as it is. Only the zone of the browser is added, as the route does.
    const open = async (a: object) =>
      (await db`select public.flow_today(${A},'open_day',${JSON.stringify({ ...a, browserZone })}::text::jsonb) as out`)[0].out;
    const day = (await open({ date: DAY })) as Day;
    // The blocks keep the clock of the saved plan.
    expect(day.plan.timezone).toBe("Europe/Berlin");
    const plan = promptOf(day).sort();
    const sent: { title: string; due: string | null; dueAt?: number }[][] = [];
    const env = { ...process.env }, [realFetch, realNow] = [globalThis.fetch, Date.now];
    Object.assign(process.env, { AI_PROVIDER: "deepinfra", DEEPINFRA_API_KEY: "not-a-key", TEMPO_DEFAULT_MODEL: "zai-org/GLM-4.6", NODE_ENV: "production" });
    Date.now = () => Date.parse(`${DAY}T18:00:00Z`);
    globalThis.fetch = (async (_: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(JSON.parse(String(init?.body)).messages.at(-1).content));
      return Response.json({ choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }) as typeof fetch;
    try {
      await today({
        u: A, op: "suggest_day", input: { date: DAY },
        db: async (name, call) => name === "answer_settings" && call.op === "list" ? { choices: {}, fresh: [] } : name !== "flow_today" ? { ok: true, hold: "h" } : call.op === "open_day" ? open(call.a as object) : { proposals: [] },
      });
    } finally {
      globalThis.fetch = realFetch;
      Date.now = realNow;
      for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
      Object.assign(process.env, env);
    }
    expect(sent).toHaveLength(1);
    const suggest = sent[0].map(({ title, due, dueAt }) => ({ title, due, dueAt })).sort((a, b) => a.title.localeCompare(b.title));
    return { plan, suggest };
  }
  test("both prompts take the reader's date from SQL, also in a zone that JavaScript does not know", async () => {
    // The plan of this day was made in Berlin. 23:30 UTC is still the 29th in Los Angeles and in Coyhaique, not in Berlin.
    const at = Date.parse(`${DAY}T23:30:00Z`);
    await db`update public.tasks set deleted_at=1 where user_id=${A} and deleted_at is null`;
    await db`insert into public.day_plans(user_id,local_date,timezone,status,created_at,updated_at) values(${A},${DAY}::date,'Europe/Berlin','draft',1,1)`;
    await add("Only a day");
    await db`insert into public.tasks(user_id,title,status,priority,due_at,created_at,updated_at) values(${A},'Send draft','todo','medium',${at},2,2)`;
    // Planned for this day, so they are in the prompt whatever their deadline is.
    for (const [title, days] of [["Before", -1], ["After", 1]] as const) {
      const id = await add(title);
      await db`update public.tasks set due_on=${shift(DAY, days)}::date,do_on=${DAY}::date where id=${id}`;
    }
    await db`insert into public.tasks(user_id,title,status,priority,do_on,created_at,updated_at) values(${A},'No date','todo','medium',${DAY}::date,3,3)`;
    // With an hour, on the next day for every reader here.
    const next = Date.parse(`${shift(DAY, 1)}T23:30:00Z`);
    await db`insert into public.tasks(user_id,title,status,priority,do_on,due_at,created_at,updated_at)
      values(${A},'Tomorrow','todo','medium',${DAY}::date,${next},4,4)`;
    const right = {
      plan: ["After, due later", "Before, due earlier", "No date", "Only a day, due today", "Send draft, due today", "Tomorrow, due later"],
      suggest: [
        { title: "After", due: "later", dueAt: undefined }, { title: "Before", due: "earlier", dueAt: undefined }, { title: "No date", due: null, dueAt: null },
        { title: "Only a day", due: "today", dueAt: undefined }, { title: "Send draft", due: "today", dueAt: at }, { title: "Tomorrow", due: "later", dueAt: next },
      ],
    };
    await db`update public.user_preferences set time_zone='America/Los_Angeles' where user_id=${A}`;
    expect(await bothPrompts("Europe/Berlin")).toEqual(right as never);
    // Without saved settings SQL takes the zone of the browser. No JavaScript knows "localtime".
    expect(() => calendar("localtime")).toThrow();
    await db`delete from public.user_preferences where user_id=${A}`;
    expect(await bothPrompts("America/Coyhaique")).toEqual(right as never);
    // Its own date depends on the machine, so only the stored day is compared.
    const local = await bothPrompts("localtime");
    expect(local.plan).toContain("Only a day, due today");
    expect(local.suggest).toContainEqual({ title: "Only a day", due: "today", dueAt: undefined });
  }, 20_000);
});
