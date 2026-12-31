import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const root = process.cwd();
const pgBin = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
const port = "55441";

function hasDatabase() {
  try {
    execFileSync(join(pgBin, "psql"), ["--version"], { stdio: "ignore" });
    execFileSync(join(pgBin, "initdb"), ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function worker(answer: (body: string) => unknown) {
  const source = readFileSync(join(root, "apps/web/public/sw.js"), "utf8");
  const on: Record<string, (event: unknown) => void> = {};
  const log = { shown: [] as [string, Record<string, unknown>][], opened: [] as string[] };
  const self = {
    addEventListener: (name: string, run: (event: unknown) => void) => (on[name] = run),
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => log.shown.push([title, options]),
      pushManager: { getSubscription: async () => null },
    },
    clients: {
      matchAll: async () => [],
      openWindow: async (path: string) => log.opened.push(path),
      claim: async () => {},
    },
    skipWaiting() {},
    location: { origin: "https://tempo.example.invalid" },
  };
  const send = async (_to: string, init?: RequestInit) => {
    const out = answer(String(init?.body ?? ""));
    if (out === "offline") throw new Error("offline");
    if (out && typeof out === "object" && "status" in (out as object)) {
      const reply = out as { status: number; body: unknown };
      return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify(out), { headers: { "content-type": "application/json" } });
  };
  new Function("self", "fetch", "setTimeout", source)(self, send, (run: () => void) => setTimeout(run, 20));
  const fire = async (name: string, event: object) => {
    const work: unknown[] = [];
    let response: Promise<Response> | undefined;
    on[name]({ ...event, waitUntil: (p: unknown) => work.push(p), respondWith: (p: Promise<Response>) => (response = p) });
    await Promise.all(work);
    return response;
  };
  return { log, fire };
}

test("late reminders, a task tap, and a gone task", async () => {
  test.setTimeout(60_000);
  test.skip(!hasDatabase(), "no database: PostgreSQL 16 is not installed, so the real SQL functions cannot run");

  const dir = mkdtempSync(join(tmpdir(), "tempo-j18b-"));
  const env = { ...process.env, PGHOST: dir, PGPORT: port, PGUSER: "postgres", PGDATABASE: "postgres", LC_ALL: "C" };
  const sql = (args: string[], input?: string) =>
    execFileSync(join(pgBin, "psql"), ["-X", "-qAt", "-v", "ON_ERROR_STOP=1", ...args], {
      env,
      encoding: "utf8",
      input,
    }).trim();
  try {
    execFileSync(join(pgBin, "initdb"), ["-U", "postgres", "-A", "trust", "-E", "UTF8", "-D", join(dir, "data")], { stdio: "ignore" });
    execFileSync(join(pgBin, "pg_ctl"), ["-D", join(dir, "data"), "-o", `-h '' -k ${dir} -p ${port}`, "-l", join(dir, "server.log"), "-w", "start"], {
      stdio: "ignore",
    });
    sql(["-1", "-f", join(root, "scripts/insforge-local/stub.sql")]);
    for (const file of readdirSync(join(root, "insforge/migrations")).sort()) {
      sql(["-1", "-c", "set role project_admin", "-f", join(root, "insforge/migrations", file)]);
    }

    const setup = `
      insert into auth.users(id,email,email_verified) values
        ('00000000-0000-4000-8000-0000000000a1','a@example.invalid',true),
        ('00000000-0000-4000-8000-0000000000b2','b@example.invalid',true);
      update public.account_gate set approval_status='approved' where user_id in
        ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b2');
      insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values
        ('00000000-0000-4000-8000-0000000000a1',1,1,1),
        ('00000000-0000-4000-8000-0000000000b2',1,1,1)
        on conflict(user_id) do update set onboarded_at=1;
      insert into public.user_preferences(user_id,time_zone,in_app_notifications) values
        ('00000000-0000-4000-8000-0000000000a1','UTC',true);
    `;
    sql(["-c", setup]);
    const due = sql(["-c", "select public.reach_ms((current_date+1+time '15:00') at time zone 'UTC')"]);
    const ids: string[] = [];
    for (const title of ["Paper", "Ink", "Clay"]) {
      ids.push(sql(["-c", `insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
        values('00000000-0000-4000-8000-0000000000a1','${title}','todo','high',1,1) returning id`]));
    }
    ids.forEach((id, i) => {
      sql(["-c", `select public.flow_reach('00000000-0000-4000-8000-0000000000a1','remind',
        jsonb_build_object('taskId','${id}','dueAt',${due}+${i * 60000}))`]);
    });
    const lateAt = String(Number(due) + 120000 + 3600001);
    const first = sql(["-c", `select public.flow_reach('00000000-0000-0000-0000-000000000000','tick',
      jsonb_build_object('now',${lateAt}))`]);
    const second = sql(["-c", `select public.flow_reach('00000000-0000-0000-0000-000000000000','tick',
      jsonb_build_object('now',${lateAt}))`]);
    const sent = JSON.parse(first).sent as { body: string; waited?: number; taskId?: string }[];
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe("3 reminders waited");
    expect(sent[0].waited).toBe(3);
    expect(sent[0].taskId).toBeUndefined();
    expect(JSON.parse(second).sent).toEqual([]);
    expect(sql(["-c", `select count(*) from public.coach_outreach
      where user_id='00000000-0000-4000-8000-0000000000a1' and state='sent'`])).toBe("3");

    const live = worker(() => ({ here: true }));
    await live.fire("push", { data: { json: () => ({ id: "m-late", body: "Tempo has a message for you", waited: 3 }) } });
    expect(live.log.shown[0][1]).toMatchObject({ body: "3 reminders waited", data: { list: true } });
    expect(JSON.stringify(live.log.shown)).not.toContain("Paper");
    await live.fire("notificationclick", { notification: { close() {}, data: { list: true } } });
    expect(live.log.opened).toEqual(["/tasks"]);

    const one = worker(() => ({ here: true }));
    await one.fire("push", { data: { json: () => ({ id: "m-one", taskId: ids[0] }) } });
    expect(one.log.shown[0][1].data).toEqual({ id: ids[0] });
    expect(JSON.stringify(one.log.shown[0][1])).not.toMatch(/Paper|Ink|Clay/);
    await one.fire("notificationclick", { notification: { close() {}, data: { id: ids[0] } } });
    expect(one.log.opened).toEqual([`/tasks#task-${ids[0]}`]);

    sql(["-c", `update public.tasks set deleted_at=1 where id='${ids[0]}'`]);
    expect(sql(["-c", `select public.flow_reach('00000000-0000-4000-8000-0000000000a1','here',
      jsonb_build_object('taskId','${ids[0]}'))`])).toContain('"here": false');
    expect(sql(["-c", `select public.flow_reach('00000000-0000-4000-8000-0000000000b2','here',
      jsonb_build_object('taskId','${ids[1]}'))`])).toContain('"here": false');
    const gone = worker(() => ({ here: false }));
    await gone.fire("notificationclick", { notification: { close() {}, data: { id: ids[0] } } });
    expect(gone.log.opened).toEqual(["/reminder-gone"]);
    const page = await gone.fire("fetch", {
      request: { mode: "navigate", method: "GET", url: "https://tempo.example.invalid/reminder-gone" },
    });
    const html = await page!.text();
    expect(html).toContain("This reminder is no longer here");
    expect(html).not.toContain("Paper");

    const signedOut = worker(() => ({ status: 403, body: { error: "session" } }));
    await signedOut.fire("notificationclick", { notification: { close() {}, data: { id: ids[1] } } });
    expect(signedOut.log.opened).toEqual(["/reminder-wait"]);
    const offline = worker(() => "offline");
    await offline.fire("notificationclick", { notification: { close() {}, data: { id: ids[1] } } });
    expect(offline.log.opened).toEqual(["/reminder-wait"]);
    const wait = await offline.fire("fetch", {
      request: { mode: "navigate", method: "GET", url: "https://tempo.example.invalid/reminder-wait" },
    });
    expect(await wait!.text()).toContain("This reminder can't be opened right now");
  } finally {
    try {
      execFileSync(join(pgBin, "pg_ctl"), ["-D", join(dir, "data"), "-m", "fast", "-w", "stop"], { stdio: "ignore" });
    } catch {
      // The cluster may not have started.
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
