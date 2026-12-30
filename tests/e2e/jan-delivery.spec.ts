import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test, type Page } from "@playwright/test";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { PUSH_LINE } from "../../apps/web/lib/reach/types";

// Start with the disposable socket from scripts/insforge-local/run.sh. Each case
// clones tempo_test because a real tick visits EVERY approved account.
test.describe.configure({ timeout: 12_000 });
test.use({ timezoneId: "UTC" });
const cal = calendar("UTC");
const tomorrow = shift(cal.date(), 1);
const due = cal.at(tomorrow, "14:00");
const minute = 60_000;
const title = "Cobalt kite";
const description = "Unroll the saffron ribbon";
const taskId = randomUUID();
const other = randomUUID();
const owner = randomUUID();
let database: string;

// Playwright runs in Node. Use the same Bun SQL socket as flow-insforge.ts,
// without starting an auth service. No hosted endpoint or credentials.
function bun(source: string, input: unknown = {}) {
  return execFileSync("bun", ["-e", source], {
    input: JSON.stringify(input), encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
  });
}

const connect = `
  import { SQL } from "bun";
  const { database, ...input } = await Bun.stdin.json();
  const db = new SQL({adapter:"postgres", username:"postgres", database,
    path: process.env.HOME + "/work/captain/pg-loop1-a/.s.PGSQL.55432"});
`;

function sql(statement: string, args: unknown[] = [], admin = false) {
  return JSON.parse(bun(connect + `
    console.log(JSON.stringify(await db.unsafe(input.statement,input.args)));
    await db.close();
  `, { database: admin ? "postgres" : database, statement, args }));
}

function reach(op: string, input: object = {}) {
  const [{ reply }] = sql("select flow_reach($1,$2,$3::text::jsonb) as reply", [owner, op, JSON.stringify(input)]);
  expect(reply).not.toHaveProperty("error");
  return reply;
}

test.beforeEach(() => {
  database = "jan_" + randomUUID().replaceAll("-", "");
  sql("create database " + database + " template tempo_test", [], true);
  sql("insert into auth.users(id,email,email_verified) values($1,'kite@example.invalid',true)", [owner]);
  sql("update account_gate set approval_status='approved' where user_id=$1", [owner]);
  sql("insert into profiles(user_id,onboarded_at,created_at,updated_at) values($1,1,1,1) on conflict(user_id) do update set onboarded_at=1", [owner]);
  sql(`insert into tasks(id,user_id,title,description,checklist,time_estimate,status,priority,created_at,updated_at)
       values($1,$2,$3,$4,jsonb_build_array(jsonb_build_object('id','step','text',$4::text,'completed',false)),
              2,'todo','high',1,1)`,
    [taskId, owner, title, description]);
  sql("insert into push_subscriptions(user_id,endpoint,keys,created_at) values($1,'https://fcm.googleapis.com/fixture','{}',1)", [owner]);
  expect(reach("settings", { change: { timezone: "UTC", browserOn: true, quietFrom: "22:00", quietTo: "07:00" } }).settings.browserOn).toBe(true);

});

test.afterEach(() => {
  sql("drop database if exists " + database, [], true);
});

function schedule(dueAt = due) {
  expect(reach("remind", { taskId, dueAt })).toEqual({ dueAt });
}

type Message = { id: string; body: string; taskPreview?: string };

// Real reachTick, SQL selection/claims and pushTo. Replace only web-push
// encryption and transport. Count requests, not inbox rows or notification tags.
function tick(now: number, overlap = false): Message[] {
  return JSON.parse(bun(connect + `
    import { mock } from "bun:test";
    const { now, overlap } = input;
    mock.module("web-push", () => ({
      generateRequestDetails: ({endpoint}, payload) => ({
        endpoint, method:"POST", headers:{}, body:Buffer.from(payload)
      })
    }));
    const {reachTick} = await import("./apps/web/lib/server/ops/flow/reach");
    const {pushTo} = await import("./apps/web/lib/reach/push");
    const requests = [];
    const send = async (_, init) => {
      requests.push(JSON.parse(new TextDecoder().decode(init.body)));
      return new Response(null,{status:201});
    };
    const push = (target,item) => pushTo(target,item,{},send);
    const rpc = async (db, name, args) => {
      const query = name === "coach_receipt"
        ? db.unsafe("select coach_receipt($1,$2) as reply",[args.kind,args.ref])
        : db.unsafe("select flow_reach($1,$2,$3::text::jsonb) as reply",[args.u,args.op,JSON.stringify(args.a)]);
      return (await query)[0].reply;
    };
    const connections = await Promise.all(Array.from({length:overlap ? 2 : 1}, () => db.reserve()));
    try {
      await Promise.all(connections.map(connection =>
        reachTick(now,(name,args) => rpc(connection,name,args),push)));
    } finally {
      for (const connection of connections) connection.release();
    }
    console.log(JSON.stringify(requests));
    await db.close();
  `, { database, now, overlap }));
}

function delivered(messages: Message[], at = due) {
  const { items } = reach("inbox");
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ kind: "task", targetId: taskId, body: title + "\n" + description, sentAt: at });
  expect(messages.map(m => m.id)).toEqual([items[0].id]);
  return messages[0];
}

test("overlapping ticks and a retry send one request", async () => {
  schedule();
  expect(tick(due - 1)).toEqual([]);
  delivered(tick(due, true));
  expect(tick(due)).toEqual([]);
});

test("quiet time defers the job until the first permitted minute", async () => {
  const night = cal.at(tomorrow, "22:00");
  const morning = cal.at(shift(tomorrow, 1), "07:00");
  schedule(night);
  expect(tick(night)).toEqual([]);
  expect(tick(morning - minute)).toEqual([]);
  delivered(tick(morning), morning);
  expect(tick(morning)).toEqual([]);
});

test("a tick four hours late does not burst through old reminders", async () => {
  for (let i = 0; i < 3; i++) schedule(due + i * minute);
  expect(sql("select id from coach_outreach where target_id=$1 and state='waiting'", [taskId])).toHaveLength(3);
  const late = due + 240 * minute;
  expect(tick(late).length).toBeLessThanOrEqual(1);
  expect(tick(late)).toEqual([]);
});

for (const state of ["done", "deleted"]) {
  test(state + " suppresses an already scheduled task", async () => {
    schedule();
    const change = state === "done" ? "status='done'" : "deleted_at=1";
    expect(sql("update tasks set " + change + " where id=$1 returning id", [taskId])).toHaveLength(1);
    expect(tick(due)).toEqual([]);
    expect(reach("inbox").items).toEqual([]);
    expect(sql("select held from coach_outreach where target_id=$1", [taskId])).toEqual([{ held: true }]);
  });
}

// Run the shipped worker with no window clients. Only the browser's notification
// tray and openWindow are stand-ins. Never navigate to an external origin.
async function notify(message: Message) {
  const handlers = new Map<string, (event: object) => void>();
  const shown: { title: string; body: string; tag: string }[] = [];
  const opened: string[] = [];
  runInNewContext(readFileSync("apps/web/public/sw.js", "utf8"), {
    self: {
      addEventListener: (name: string, fn: (event: object) => void) => handlers.set(name, fn),
      clients: { matchAll: async () => [], openWindow: async (path: string) => opened.push(path) },
      registration: { showNotification: async (title: string, options: object) => shown.push({ title, ...options } as typeof shown[number]) },
    },
  });
  async function fire(name: string, event: object) {
    const pending: Promise<unknown>[] = [];
    handlers.get(name)!({ ...event, waitUntil: (work: Promise<unknown>) => pending.push(work) });
    await Promise.all(pending);
  }
  await fire("push", { data: { json: () => message } });
  expect(shown).toHaveLength(1);
  return {
    notification: shown[0],
    async tap() {
      await fire("notificationclick", { notification: { ...shown[0], close() {} } });
      expect(opened).toHaveLength(1);
      return opened[0];
    },
  };
}

test("without preview the request and visible notification keep the words private", async () => {
  schedule();
  const message = delivered(tick(due));
  expect(message).toEqual({ id: message.id, body: PUSH_LINE });
  expect((await notify(message)).notification).toMatchObject({ title: "Tempo", body: PUSH_LINE, tag: message.id });
});

// Mount the same workspace as planner-forms.browser.ts. The session and two
// task rows are practice data. Reminder settings, inbox and answers use SQL.
let bundle: string;
async function open(page: Page, path: string) {
  bundle ??= bun(`
    const dir = process.cwd() + "/apps/web/components/flow";
    const result = await Bun.build({
      entrypoints:[dir + "/delivery.tsx"], target:"browser",minify:true,
      define:{"process.env.NODE_ENV":'"production"',"process.env":'{"NODE_ENV":"production"}'}, loader:{".css":"text"},
      plugins:[{name:"delivery",setup(b) {
        b.onResolve({filter:/delivery[.]tsx$/}, ({path}) => ({path,namespace:"fixture"}));
        b.onLoad({filter:/.*/,namespace:"fixture"}, async () => ({
          loader:"tsx", resolveDir:dir, contents:await Bun.stdin.json()
        }));
      }}]
    });
    if (!result.success) throw new AggregateError(result.logs);
    process.stdout.write(await result.outputs[0].text());
  `, `
    import {createRoot} from "react-dom/client";
    import {LocaleProvider} from "../providers/LocaleProvider";
    import {ThemeProvider} from "../providers/ThemeProvider";
    import {Workspace} from "./App";
    import {practice} from "../../lib/insforge/flow/practice";
    const {client,account} = practice();
    account.profile = {name:"Studio",onboardedAt:1};
    async function mount() {
      for (const task of window.deliveryRows) await client.create(account.user.id,"tasks",task);
      if ((await client.list(account.user.id,"tasks")).length !== 2) throw Error("Missing fixture rows");
      createRoot(document.body).render(<LocaleProvider><ThemeProvider>
        <Workspace session={{client,account,status:"approved"}} mock={false} path={location.pathname}
          exit={()=>{}} invalidate={()=>{}} />
      </ThemeProvider></LocaleProvider>);
    }
    mount();
  `);
  const tasks = [
    { id: other, title: "Another kite", status: "todo", priority: "high" },
    ...sql('select id,title,description,time_estimate as "timeEstimate",checklist,status,priority from tasks where id=$1', [taskId]),
  ];
  const origin = "http://127.0.0.1";
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (request.isNavigationRequest()) return route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" });
    if (url.pathname === "/api/flow/reach") {
      const { op, ...input } = request.postDataJSON();
      return route.fulfill({ json: reach(op, input) });
    }
    if (url.pathname === "/api/connect/agents") return route.fulfill({ json: { jobs: [], tools: [] } });
    if (url.pathname === "/api/flow/capture") return route.fulfill({ json: { proposals: [] } });
    return route.fulfill({ json: { items: [], allowed: true } });
  });
  const destination = new URL(path, origin);
  expect(destination.origin).toBe(origin);
  await page.goto(destination.href);
  await page.evaluate(deliveryRows => { Object.assign(window, { deliveryRows }); }, tasks);
  await page.addScriptTag({ content: bundle });
}

for (const width of [390, 1280]) {
  test.describe(String(width), () => {
    test.use({ viewport: { width, height: 844 } });

    test("save a two-minute task reminder and close the app before delivery", async ({ page }) => {
      await page.clock.setFixedTime(due - 2 * minute);
      await open(page, "/tasks");
      await page.getByRole("button", { name: title, exact: true }).click();
      await expect(page.getByRole("textbox", { name: "Description", exact: true })).toHaveValue(description);
      await expect(page.getByRole("spinbutton", { name: "Minutes", exact: true })).toHaveValue("2");
      await page.getByText("Remind me", { exact: true }).click();
      await page.getByLabel("Reminder time").fill("14:00");
      await page.getByRole("button", { name: "Save reminder" }).click();
      await expect(page.getByText(/Saved for .* at 14:00/)).toBeVisible();
      await page.close();
      expect(tick(due - 1)).toEqual([]);
      delivered(tick(due));
      expect(tick(due)).toEqual([]);
    });

    test("snooze moves the same reminder once", async ({ page }) => {
      schedule();
      const first = delivered(tick(due));
      await page.clock.setFixedTime(due);
      await open(page, "/notifications");
      const card = page.locator(".reach-card");
      await expect(card.locator(".reach-said")).toContainText(description);
      await card.getByRole("button", { name: "In an hour" }).click();
      const later = due + 60 * minute;
      await expect.poll(() => reach("inbox").items).toMatchObject([{ id: first.id, state: "snoozed", dueAt: later }]);
      await page.close();
      expect(tick(later - 1)).toEqual([]);
      expect(delivered(tick(later), later).id).toBe(first.id);
      expect(tick(later)).toEqual([]);
    });

    test("one tap opens the matching task details", async ({ page }) => {
      schedule();
      const tray = await notify(delivered(tick(due)));
      await page.clock.setFixedTime(due);
      await open(page, await tray.tap());
      const details = page.getByRole("dialog", { name: "Task details" });
      await expect(details).toBeVisible({ timeout: 3000 });
      await expect(details.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(title);
      await expect(page.getByRole("textbox", { name: "Description", exact: true })).toHaveValue(description);
    });
  });
}
