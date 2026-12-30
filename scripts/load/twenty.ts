import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism, totalmem } from "node:os";
import { resolve } from "node:path";
import type { SQL } from "bun";
import type { Browser, Route } from "@playwright/test";

const web = "http://127.0.0.1:4187";
const sdk = "https://127.0.0.1:4188";
export function local(origin: string) {
  if (origin !== web && origin !== sdk) throw Error("Only fixed local origins allowed");
  return origin;
}

// Also loaded by Node before Next. Only the in-process SDK stand-in may receive fetches.
const marker = process.env.TWENTY_BRIDGE;
if (marker && typeof Bun === "undefined") {
  const send = globalThis.fetch;
  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      local(url.origin);
      if (url.origin !== sdk) throw Error("Unexpected upstream");
      const headers = new Headers(req.headers);
      headers.set("x-local", marker);
      return send("http://127.0.0.1:4188" + url.pathname + url.search, {
        method: req.method,
        headers,
        body: req.body ? await req.text() : undefined,
        redirect: "error",
      });
    },
    { preconnect: send.preconnect },
  );
}

export function stats(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (q: number) => Math.round(sorted[Math.ceil(q * sorted.length) - 1] * 10) / 10;
  return { n: sorted.length, p50: at(0.5), p95: at(0.95) };
}
function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}
const config = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_DATA_BACKEND: "insforge",
  NEXT_PUBLIC_INSFORGE_URL: sdk,
  NEXT_PUBLIC_INSFORGE_ANON_KEY: "local",
  TEMPO_SURFACE: "self-host",
  AI_PROVIDER: "fake",
  NEXT_PUBLIC_CONTACT_EMAIL: "desk@example.invalid",
};
function command(cmd: string[], env: NodeJS.ProcessEnv, cwd = ".") {
  const result = Bun.spawnSync(cmd, {
    env,
    cwd,
    stdout: "inherit",
    stderr: "inherit",
  });
  check(result.success, "Failed " + cmd[0]);
}

async function main() {
  local(process.argv[2] ?? web);
  if (process.env.NEXT_PUBLIC_INSFORGE_URL) local(process.env.NEXT_PUBLIC_INSFORGE_URL);
  if (process.env.PLAYWRIGHT_BASE_URL) local(process.env.PLAYWRIGHT_BASE_URL);
  for (const name of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) {
    check(process.env[name] === undefined, "Proxy variable refused: " + name);
  }
  check(process.argv.length === 2 && Bun.version === "1.3.9", "Use Bun 1.3.9 without arguments");
  for (const dir of [".", "apps/web"])
    for (const suffix of ["", ".local", ".production", ".production.local"])
      check(!existsSync(dir + "/.env" + suffix), "Use a clean checkout without env files");
  const bin = process.env.PG_BIN;
  check(bin && existsSync(bin + "/psql"), "Set PG_BIN to PostgreSQL 17 bin");
  const cgroup = (name: string) => {
    const path = "/sys/fs/cgroup/" + name;
    return existsSync(path) ? readFileSync(path, "utf8").trim() : null;
  };
  console.log(
    JSON.stringify({
      parallelism: availableParallelism(),
      memoryBytes: totalmem(),
      cpuMax: cgroup("cpu.max"),
      memoryMax: cgroup("memory.max"),
    }),
  );
  command(["bun", "run", "build"], config, "apps/web");
  const tmp = mkdtempSync("/tmp/twenty-");
  const cluster = tmp + "/work/captain/run";
  mkdirSync(cluster, { recursive: true });
  mkdirSync(tmp + "/empty");
  const env = {
    ...config,
    HOME: tmp,
    PG_BIN: bin,
    PGPORT: "55432",
    LD_LIBRARY_PATH: bin + "/../lib",
  };
  const ctl = [bin + "/pg_ctl", "-D", cluster + "/data", "-w"];
  let started = false;
  try {
    command(
      [
        bin + "/initdb",
        "-D",
        cluster + "/data",
        "-U",
        "postgres",
        "--auth-host=reject",
        "--auth-local=trust",
        "--locale=C",
        "-E",
        "UTF8",
      ],
      env,
    );
    command(
      [...ctl, "-l", tmp + "/log", "-o", "-k " + cluster + " -p 55432 -c listen_addresses=''", "start"],
      env,
    );
    started = true;
    command(["bash", "scripts/insforge-local/run.sh", "", tmp + "/empty", cluster], env);
    const pool = () =>
      new Bun.SQL({
        adapter: "postgres",
        path: cluster + "/.s.PGSQL.55432",
        username: "postgres",
        database: "tempo_test",
        max: 24,
      });
    // Don't multiplex SDK transactions with the server's RPC calls.
    const db = pool(),
      client = pool();
    try {
      const [where] = await db`select current_database() as db,current_setting('data_directory') as dir`;
      check(where.db === "tempo_test" && where.dir === cluster + "/data", "unexpected database");
      await measure(db, client);
    } finally {
      await Promise.all([db.close(), client.close()]);
    }
  } finally {
    if (started) command([...ctl, "stop"], env);
    rmSync(tmp, { recursive: true });
  }
}

type Person = {
  id: string;
  email: string;
  token: string;
  cookie: string;
  title: string;
  task: string;
};
function person(i: number): Person {
  const id = crypto.randomUUID();
  const token =
    "local." +
    Buffer.from(JSON.stringify({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString(
      "base64url",
    ) +
    ".local";
  return {
    id,
    email: "visitor" + i + "@example.invalid",
    token,
    cookie: "insforge_access_token=" + token,
    title: "Draft " + id,
    task: crypto.randomUUID(),
  };
}
const bridge = crypto.randomUUID();
const cron = crypto.randomUUID();
// Track work through response consumption, including calls started inside other calls.
export class Calls {
  private pending = new Map<symbol, string>();
  private idle = new Set<() => void>();

  async track<T>(name: string, work: () => Promise<T>) {
    const id = Symbol();
    this.pending.set(id, name);
    try {
      return await work();
    } finally {
      this.pending.delete(id);
      if (!this.pending.size) for (const resolve of this.idle) resolve();
    }
  }

  async drain(timeoutMs = 60000) {
    if (!this.pending.size) return;
    await new Promise<void>((resolve, reject) => {
      const done = () => {
        clearTimeout(timer);
        this.idle.delete(done);
        resolve();
      };
      const timer = setTimeout(() => {
        this.idle.delete(done);
        reject(
          Error(
            `TWENTY_DRAIN_TIMEOUT: ${this.pending.size} unfinished calls (${[...new Set(this.pending.values())].join(", ")})`,
          ),
        );
      }, timeoutMs);
      this.idle.add(done);
    });
  }
}

// Playwright's route handler is only called for the first URL of a redirect chain.
// Never give Chromium a redirect response or let the request client follow one.
export async function webRequest(route: Route) {
  check(new URL(route.request().url()).origin === web, "unexpected web origin");
  const request = route.request();
  const headers = new Headers(await request.allHeaders());
  headers.set("accept-encoding", "identity");
  const response = await fetch(request.url(), {
    method: request.method(),
    headers,
    body: request.postData(),
    redirect: "manual",
  });
  if (response.status >= 300 && response.status < 400 && response.headers.has("location")) {
    await response.body?.cancel();
    await route.abort("blockedbyclient");
    throw Error("Browser redirect refused");
  }
  const outgoing = new Headers(response.headers);
  for (const key of ["connection", "transfer-encoding", "content-length", "content-encoding"])
    outgoing.delete(key);
  await route.fulfill({
    status: response.status,
    headers: Object.fromEntries(outgoing),
    body: Buffer.from(await response.arrayBuffer()),
  });
}

export class Wave {
  calls = new Calls();
  times: Record<string, number[]> = {};
  mail = new Map<string, string>();
  sessions = new Map<string, Person>();
  sent: string[] = [];
  audit: Record<string, number> = {};
  errors = 0;
  foreign = 0;
  people: Person[];
  owner = person(0);
  db: SQL;
  client: SQL;
  constructor(db: SQL, client: SQL, n: number) {
    this.client = client;
    this.db = db;
    this.people = Array.from({ length: n }, (_, i) => person(i + 1));
    this.sessions.set(this.owner.token, this.owner);
  }
  record(name: string, ms: number) {
    this.times[name] ??= [];
    this.times[name].push(ms);
  }
  async time<T>(name: string, f: () => Promise<T>) {
    const start = performance.now();
    try {
      return await f();
    } finally {
      this.record(name, performance.now() - start);
    }
  }
  inspect(p: Person, data: unknown) {
    const text = JSON.stringify(data);
    if (this.people.some((q) => q !== p && (text.includes(q.id) || text.includes(q.task)))) {
      this.foreign++;
      throw Error("mixed rows");
    }
  }
  async rows(p: Person, table: string, columns: string, write = false) {
    check(
      /^[a-z_]+$/.test(table) && /^[a-z_][a-z_0-9]*(,[a-z_][a-z_0-9]*)*$/.test(columns),
      "unexpected fields " + table,
    );
    const result = await this.client.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: p.id, role: "authenticated" })},true)`;
      const now = Date.now();
      if (table === "has_complimentary_premium")
        return tx`select public.has_complimentary_premium() as present`;
      if (write && table === "notes")
        return tx`insert into notes(user_id,title,body,created_at,updated_at) values(${p.id},${p.title},'First outline',${now},${now}) returning id,user_id`;
      if (write && table === "tasks")
        return tx`insert into tasks(id,user_id,title,status,priority,due_at,created_at,updated_at) values(${p.task},${p.id},${p.title},'todo','medium',${now},${now},${now}) returning id,user_id`;
      // Deliberately omit owner filters so the SQL policies alone must isolate all rows.
      return tx.unsafe("select " + columns + " from public." + table);
    });
    for (const row of result)
      for (const key of Object.keys(row))
        if (/_at(_ms)?$/.test(key) && typeof row[key] === "string" && /^\d+$/.test(row[key]))
          row[key] = Number(row[key]);
    this.inspect(p, result);
    for (const row of result) if ("user_id" in row) check(row.user_id === p.id, "wrong owner");
    return result;
  }
  async upstream(url: URL, headers: Headers, body: string, server: boolean) {
    const path = url.pathname;
    const name = path.split("/").at(-1) ?? "";
    const b = JSON.parse(body || "{}");
    const db = this.db;
    if (server && path.startsWith("/api/database/rpc/")) {
      check(/^[a-z_]+$/.test(name), "bad function");
      if (name === "connect_needs_you")
        return (
          await db`select public.connect_needs_you(${b.u},${JSON.stringify(b.a ?? {})}::text::jsonb) as out`
        )[0].out;
      if (name === "first_words")
        return (await db`select public.first_words(${b.u},${b.op},${b.v}) as out`)[0].out;
      const args = b.u !== undefined ? [b.u, b.op, JSON.stringify(b.a)] : [b.op, JSON.stringify(b.a)];
      const params = args.length === 3 ? "$1::uuid,$2::text,$3::text::jsonb" : "$1::text,$2::text::jsonb";
      const [{ out }] = await db.unsafe("select public." + name + "(" + params + ") as out", args);
      if (name === "flow_reach" && b.op === "tick") {
        check(out.failed === 0, "reach failure");
        for (const item of out.sent) if (item.kind === "task") this.sent.push(item.id);
      }
      return out;
    }
    if (server && (path === "/api/auth/email/send-otp" || path === "/api/auth/sessions")) {
      const p = this.people.find((q) => q.email === b.email);
      check(p, "unknown email");
      if (name === "send-otp") {
        check(!this.mail.has(p.email), "duplicate mail");
        this.mail.set(p.email, String(100000 + Math.floor(Math.random() * 900000)));
        return { success: true };
      }
      check(b.otp && this.mail.get(p.email) === b.otp, "missing code");
      await db`insert into auth.users(id,email,email_verified) values(${p.id},${p.email},true)`;
      this.sessions.set(p.token, p);
      return {
        user: { id: p.id, email: p.email, emailVerified: true },
        accessToken: p.token,
        refreshToken: crypto.randomUUID(),
      };
    }
    const p = this.sessions.get(headers.get("authorization")?.slice(7) ?? "");
    check(p, "no session " + name);
    if (path === "/api/auth/sessions/current")
      return { user: { id: p.id, email: p.email, emailVerified: true } };
    if (name === "has_complimentary_premium") return (await this.rows(p, name, "present"))[0].present;
    check(path.startsWith("/api/database/records/"), "unknown call " + name);
    const rows = await this.rows(p, name, url.searchParams.get("select") ?? "");
    return headers.get("accept")?.includes("object+json") ? rows[0] : rows;
  }
  async action(p: Person, action: string, args: string[]) {
    const manifest = JSON.parse(
      readFileSync("apps/web/.next/server/server-reference-manifest.json", "utf8"),
    ).node;
    const key = Object.keys(manifest).find((k) => manifest[k].exportedName === action);
    check(key, "missing action");
    return this.time(action, async () => {
      const r = await fetch(web + "/sign-up", {
        method: "POST",
        headers: {
          "next-action": key,
          "content-type": "text/plain;charset=UTF-8",
          origin: web,
          accept: "text/x-component",
        },
        body: JSON.stringify(args),
        redirect: "error",
      });
      const text = await r.text();
      check(r.ok, "action " + r.status);
      const status = text.match(/"status":"([a-z-]+)"/)?.[1];
      if (status === "verified")
        p.cookie = r.headers
          .getSetCookie()
          .map((c) => c.split(";")[0])
          .join("; ");
      return status;
    });
  }
  async call(p: Person, area: string, op: string, input: Record<string, unknown> = {}) {
    return this.time(area + "." + op, async () => {
      const r = await fetch(web + "/api/flow/" + area, {
        method: "POST",
        headers: {
          "x-tempo-session": "1",
          "content-type": "application/json",
          cookie: p.cookie,
          origin: web,
          ...(area === "tick" ? { "x-tempo-cron-secret": cron } : {}),
        },
        body: JSON.stringify({ op, ...input }),
        redirect: "error",
      });
      check(r.ok, area + "." + op + " " + r.status);
      const out = await r.json();
      if (p !== this.owner) this.inspect(p, out);
      return out;
    });
  }
  async all(f: (p: Person) => Promise<void>) {
    const results = await Promise.allSettled(this.people.map(f));
    const failed = results.filter((r) => r.status === "rejected");
    this.errors += failed.length;
    if (failed.length) throw failed[0].reason;
  }
  async run(browser: Browser) {
    const db = this.db;
    await db`truncate auth.users,access_attempts,access_emails cascade`;
    await db`insert into auth.users(id,email,email_verified) values(${this.owner.id},${this.owner.email},true)`;
    await db`update account_gate set role='admin',approval_status='approved' where user_id=${this.owner.id}`;
    let limited = 0;
    await this.all(async (p) => {
      const state = await this.action(p, "requestInsforgeOtp", [p.email]);
      if (state === "limited") {
        limited++;
        return;
      }
      check(state === "requested" && this.mail.has(p.email), "request " + state);
    });
    if (this.people.length === 41) {
      check(limited === 1, "expected one refusal");
      this.audit = { limited };
      return;
    }
    check(!limited, "unexpected limit");
    await this.all(async (p) => {
      const state = await this.action(p, "verifyInsforgeOtp", [p.email, this.mail.get(p.email) ?? ""]);
      check(state === "verified" && p.cookie.includes(p.token), "verify " + state);
      check((await this.call(p, "access", "me")).state === "waiting", "not waiting");
    });
    await this.all(async (p) => {
      await this.call(this.owner, "access", "approve", { id: p.id });
      check((await this.call(p, "access", "me")).state === "in", "approval");
      await db`update profiles set onboarded_at=${Date.now()} where user_id=${p.id}`;
      const offset = new Date().getUTCHours() - 14;
      const zone = "Etc/GMT" + (offset >= 0 ? "+" : "") + offset;
      await this.call(p, "reach", "settings", { change: { timezone: zone } });
      for (const table of ["notes", "tasks"])
        await this.time("insert." + table, () => this.rows(p, table, "id", true));
    });
    const due = Date.now() + 6000;
    await this.all(async (p) => {
      check(
        (await this.call(p, "reach", "remind", { taskId: p.task, dueAt: due })).dueAt === due,
        "reminder",
      );
      const { VERSION } = await import("../../apps/web/lib/first-words");
      check(
        (
          await this.call(p, "coach", "accept_first_words", {
            owner: p.id,
            version: VERSION,
          })
        ).allowed,
        "notice",
      );
      const answer = await this.call(p, "coach", "stuck", {
        taskId: p.task,
        text: "How do I start writing the outline?",
      });
      check(answer.firstStep === "Open the right file.", "fake reply");
    });
    await Bun.sleep(Math.max(0, due - Date.now()));
    await this.call(this.owner, "tick", "first");
    const elapsed = Date.now() - due;
    const first = this.sent.length;
    const original = await db`select id,sent_at from coach_outreach where once_key like 'task:%'`;
    const sentAt = new Map<string, number>();
    for (const row of original) sentAt.set(row.id, Number(row.sent_at));
    await this.call(this.owner, "tick", "repeat");
    await this.checkRows(due, elapsed, first, sentAt);
    await this.today(browser);
    await this.calls.drain();
    await this.checkRows(due, elapsed, first, sentAt);
  }

  async checkRows(due: number, elapsed: number, first: number, sentAt: ReadonlyMap<string, number>) {
    const db = this.db;
    const rows =
      await db`select user_id,id,target_id,state,sent_at,due_at from coach_outreach where once_key like 'task:%'`;
    const notes = await db`select user_id,title from notes`;
    const tasks = await db`select user_id,title,id from tasks`;
    const ai = await db`select user_id,provider,cost_usd from ai_usage`;
    const totals = {
      notes: notes.length,
      tasks: tasks.length,
      reminders: rows.length,
      coach: ai.length,
    };
    const lateMs = Math.max(...rows.map((r: { sent_at: string }) => Number(r.sent_at) - due));
    this.audit = {
      ...totals,
      first,
      repeat: this.sent.length - first,
      lateMs,
      tickResponseMs: elapsed,
    };
    check(
      Object.values(totals).every((n) => n === this.people.length),
      "row totals",
    );
    check(lateMs >= 0 && lateMs <= elapsed, "tick time");
    for (const p of this.people) {
      for (const table of [tasks, notes])
        check(
          table.filter((r: { user_id: string; title: string }) => r.user_id === p.id && r.title === p.title)
            .length === 1,
          "wrong or missing row",
        );
      check(
        ai.filter(
          (r: { user_id: string; provider: string; cost_usd: string }) =>
            r.user_id === p.id && r.provider === "fake" && Number(r.cost_usd) === 0,
        ).length === 1,
        "fake ledger",
      );
    }
    await this.all(async (p) => {
      const inbox = await this.call(p, "reach", "inbox");
      const [row] = rows.filter((r: { user_id: string }) => r.user_id === p.id);
      check(
        row &&
          row.target_id === p.task &&
          row.state === "sent" &&
          Number(row.due_at) === due &&
          Number(row.sent_at) >= due &&
          Number(row.sent_at) === sentAt.get(row.id) &&
          this.sent.filter((id) => id === row.id).length === 1 &&
          inbox.items.some(
            (i: { id: string; sentAt: number }) => i.id === row.id && i.sentAt === sentAt.get(row.id),
          ),
        "sent",
      );
      for (const table of ["tasks", "notes"]) {
        const own = await this.rows(p, table, "id,user_id,title");
        check(own.length === 1 && own[0].title === p.title, "missing or doubled");
      }
    });
    check(
      rows.length === this.people.length && first === rows.length && first === this.sent.length,
      "tick count",
    );
  }
  async today(browser: Browser) {
    let closing = false;
    const contexts = await Promise.all(
      this.people.map(async (p) => {
        const ctx = await browser.newContext({
          serviceWorkers: "block",
          timezoneId: "UTC",
          viewport: { width: 390, height: 760 },
        });
        await ctx.addCookies(
          p.cookie.split("; ").map((pair) => {
            const [name, value] = pair.split("=");
            return {
              name,
              value,
              url: web,
              httpOnly: name !== "insforge_access_token",
            };
          }),
        );
        await ctx.route("**/*", async (route) => {
          if (closing) return route.abort();
          return this.calls.track(new URL(route.request().url()).pathname, async () => {
            const req = route.request();
            const url = new URL(req.url());

            try {
              if (url.origin === web) {
                await webRequest(route);
                return;
              }
              if (url.origin !== sdk) return route.abort();
              const result = await this.time("browser." + url.pathname, () =>
                this.upstream(url, new Headers(req.headers()), req.postData() ?? "", false),
              );
              this.inspect(p, result);
              await route.fulfill({
                json: result,
                headers: {
                  "access-control-allow-origin": web,
                  "access-control-allow-credentials": "true",
                },
              });
            } catch (e) {
              if (this.errors++ < 6) console.error(url.pathname, (e as Error).message);
              await route.abort().catch(() => {});
            }
          });
        });
        const page = await ctx.newPage();
        page.on("requestfinished", (request) => {
          const url = new URL(request.url());
          if (url.origin !== web || !(url.pathname.startsWith("/api/") || url.pathname === "/today")) return;
          const { responseEnd } = request.timing();
          if (responseEnd >= 0) this.record("page." + url.pathname, responseEnd);
        });
        page.on("response", (response) => {
          if (response.status() >= 400 && this.errors++ < 3)
            console.error("HTTP", response.status(), new URL(response.url()).pathname);
        });
        return { ctx, page, p };
      }),
    );
    try {
      const results = await Promise.allSettled(
        contexts.map(({ page, p }) =>
          this.time("Today", async () => {
            const response = await page.goto(web + "/today", {
              waitUntil: "commit",
              timeout: 90000,
            });
            check(response?.ok(), "Today HTTP " + response?.status());
            try {
              await page.getByText(p.title, { exact: true }).first().waitFor({ timeout: 240000 });
              this.inspect(p, await page.locator("body").innerText());
            } catch {
              throw Error("Today task unavailable");
            }
          }),
        ),
      );
      const failed = results.filter((r) => r.status === "rejected");
      this.errors += failed.length;
      if (failed.length) throw failed[0].reason;
    } finally {
      // Stop new work, then let outstanding requests finish while cookies and pages still exist.
      closing = true;
      try {
        await this.calls.drain();
      } finally {
        await Promise.all(contexts.map(({ ctx }) => ctx.close()));
      }
    }
  }
}

async function measure(db: SQL, client: SQL) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--disable-gpu"],
    executablePath: Bun.which("chromium") ?? undefined,
  });
  let wave = new Wave(db, client, 1);
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 4188,
    async fetch(req) {
      if (req.headers.get("x-local") !== bridge) return new Response(null, { status: 403 });
      const current = wave;
      const url = new URL(req.url);
      return current.calls.track(url.pathname, async () => {
        try {
          const body = await req.text();
          return Response.json(
            await current.time(url.pathname + "/" + (JSON.parse(body || "{}").op ?? ""), () =>
              current.upstream(url, req.headers, body, true),
            ),
          );
        } catch (e) {
          if (!current.errors++) console.error(url.pathname, (e as Error).message);
          return new Response(null, { status: 500 });
        }
      });
    },
  });
  const app = Bun.spawn(
    [
      "node",
      "--import",
      resolve("scripts/load/twenty.ts"),
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "4187",
    ],
    {
      cwd: "apps/web",
      env: {
        ...config,
        TWENTY_BRIDGE: bridge,
        TEMPO_CRON_SECRET: cron,
        INSFORGE_API_KEY: bridge,
      },
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  try {
    for (let tries = 0; tries < 60; tries++) {
      check(app.exitCode === null, "Next failed to start");
      await Bun.sleep(250);
      const ready = await fetch(web + "/sign-up", { redirect: "error" }).catch(() => null);
      if (ready?.ok) {
        await ready.text();
        break;
      }
      check(tries < 59, "Next readiness");
    }
    check(app.exitCode === null, "web start");
    for (const n of [1, 20, 20, 20, 40, 41]) {
      wave = new Wave(db, client, n);
      try {
        await wave.run(browser);
        await wave.calls.drain();
      } finally {
        console.log(
          JSON.stringify({
            n,
            mail: wave.mail.size,
            errors: wave.errors,
            foreign: wave.foreign,
            ...wave.audit,
            ms: Object.fromEntries(Object.entries(wave.times).map(([k, v]) => [k, stats(v)])),
          }),
        );
      }
      check(!wave.errors, "upstream errors");
    }
  } finally {
    app.kill();
    server.stop(true);
    await browser.close();
  }
}
if (typeof Bun !== "undefined" && import.meta.main) await main();
