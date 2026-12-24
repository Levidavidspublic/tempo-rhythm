// The private test link (scripts/tempo-link.ts): routing on one port, the test inbox and the AI limit.
// No Postgres, browser, build or network here. `bun scripts/tempo-link.ts --check` covers those.
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { aiEnv, DAILY_USD, FAKE_MODEL, hasRealModel, KEY_NAME, proveBudget, REAL_MODEL } from "../../scripts/link/ai";
import { addressOf, pendingMigrations } from "../../scripts/link/database";
import { type FrontOptions, makeFront, openDoor, toSameOrigin } from "../../scripts/link/front";
import { makeInbox, toSql } from "../../scripts/link/insforge";

const tree = resolve(import.meta.dir, "../..");
const ADDRESS = "https://127.0.0.1:47300";
const ORIGIN = "http://localhost:3200";
const KEY = "inbox-key-for-this-test";
const four = ["a", "b", "pending", "admin"].map((name) => addressOf(name, "test"));

const servers: { stop: (force: boolean) => unknown }[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

function front(app: (req: Request) => Response | Promise<Response>, more: Partial<FrontOptions> = {}) {
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app });
  servers.push(server);
  const inbox = more.inbox ?? makeInbox(four);
  const handler = makeFront({
    app: `http://127.0.0.1:${server.port}`,
    insforgeAddress: ADDRESS,
    insforge: async (_req, url) => Response.json({ path: url.pathname + url.search }),
    service: "server-only-key",
    inbox,
    inboxKey: KEY,
    ai: FAKE_MODEL,
    ...more,
  });
  return { inbox, port: server.port, get: (path: string, init?: RequestInit) => handler(new Request(ORIGIN + path, init)) };
}
const nothing = () => new Response("app");

describe("the test inbox", () => {
  test("refuses without the key, and with a wrong one", async () => {
    const { get, inbox } = front(nothing);
    inbox.request(four[0]);
    const code = inbox.list()[0]!.mail!.code;
    for (const path of ["/__inbox", "/__inbox?key=", "/__inbox?key=wrong", `/__inbox?key=${KEY}x`, `/__inbox?token=${KEY}`]) {
      const answer = await get(path);
      expect(answer.status).toBe(403);
      expect(await answer.text()).not.toContain(code);
    }
    const open = await get(`/__inbox?key=${KEY}`);
    expect(open.status).toBe(200);
    expect(open.headers.get("cache-control")).toBe("no-store");
    expect(await open.text()).toContain(code);
  });

  test("refuses a wrong key with as many characters but more bytes", async () => {
    const wrong = "é".repeat(KEY.length);
    expect(wrong).toHaveLength(KEY.length);
    expect((await front(nothing).get(`/__inbox?key=${encodeURIComponent(wrong)}`)).status).toBe(403);
  });

  test("keeps and shows nothing for an address outside the four accounts", async () => {
    const { get, inbox } = front(nothing);
    inbox.request("stranger@example.invalid");
    inbox.request({ email: four[0] });
    const page = await (await get(`/__inbox?key=${KEY}`)).text();
    expect(page).not.toContain("stranger");
    expect(page.match(/No code waiting/g)).toHaveLength(4);
    expect(inbox.use("stranger@example.invalid", "000000")).toBe(false);
  });

  test("a code works once, for ten minutes, and stops after five wrong tries", () => {
    let time = 0;
    const inbox = makeInbox(four, () => time);
    const email = four[0]!;
    const fresh = () => {
      inbox.request(email);
      return inbox.list()[0]!.mail!.code;
    };
    let code = fresh();
    expect(inbox.use(four[1]!, code)).toBe(false);
    expect(inbox.use(email, code)).toBe(true);
    expect(inbox.use(email, code)).toBe(false);
    code = fresh();
    time += 10 * 60_000;
    expect(inbox.use(email, code)).toBe(false);
    code = fresh();
    for (let i = 0; i < 5; i++) expect(inbox.use(email, "wrong")).toBe(false);
    expect(inbox.use(email, code)).toBe(false);
  });
});

describe("one port", () => {
  test("listens on 127.0.0.1 only, also when a setting asks for more", async () => {
    const before = process.env.TEMPO_LINK_HOST;
    process.env.TEMPO_LINK_HOST = "0.0.0.0";
    try {
      const door = openDoor(0, nothing);
      servers.push(door);
      expect(door.hostname).toBe("127.0.0.1");
      expect(await (await fetch(`http://127.0.0.1:${door.port}`)).text()).toBe("app");
      // A server on every address would answer on this one too.
      await expect(fetch(`http://127.0.0.2:${door.port}`)).rejects.toThrow();
    } finally {
      if (before === undefined) delete process.env.TEMPO_LINK_HOST;
      else process.env.TEMPO_LINK_HOST = before;
    }
  });

  test("the browser's files use the page's own origin instead of the private address", async () => {
    const { get } = front(() => new Response(`a({url:"${ADDRESS}"});b('${ADDRESS}')`, { headers: { "content-type": "application/javascript" } }));
    const text = await (await get("/_next/static/chunks/a.js")).text();
    expect(text).toBe('a({url:(location.origin)});b((location.origin))');
    const zipped = await get("/_next/static/chunks/a.js", { headers: { "accept-encoding": "gzip, br" } });
    expect(zipped.headers.get("content-encoding")).toBe("gzip");
    expect(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await zipped.arrayBuffer())))).toBe(text);
  });

  test("an address it cannot route is an error, not a silent call to another port", () => {
    expect(() => toSameOrigin(`fetch("${ADDRESS}/api")`, ADDRESS)).toThrow("cannot route");
  });

  test("only data calls reach InsForge from outside, and never with the server's key", async () => {
    const { get } = front(nothing);
    const data = await get("/api/database/records/tasks?select=id");
    expect(await data.json()).toEqual({ path: "/api/database/records/tasks?select=id" });
    expect(await (await get("/api/auth/sessions/current")).json()).toEqual({ path: "/api/auth/sessions/current" });
    // These are the app's to answer, never InsForge's.
    for (const path of ["/api/auth/sessions", "/api/auth/email/send-otp", "/api/auth/refresh", "/api/database/../auth/refresh"])
      expect(await (await get(path, { method: "POST" })).text()).toBe("app");
    const stolen = await get("/api/database/rpc/room", { method: "POST", headers: { authorization: "Bearer server-only-key" } });
    expect(stolen.status).toBe(403);
  });

  test("the bare link opens the app", async () => {
    const answer = await front(nothing).get("/");
    expect([answer.status, answer.headers.get("location")]).toEqual([307, "/today"]);
  });

  test("the app sees the address the person opened, and its redirects stay there", async () => {
    const seen: (string | null)[][] = [];
    const app = (req: Request) => {
      seen.push([req.headers.get("x-forwarded-host"), req.headers.get("x-forwarded-proto"), req.headers.get("origin")]);
      const headers = new Headers({ location: `http://localhost:${new URL(req.url).port}/sign-in?next=%2Ftoday` });
      headers.append("set-cookie", "one=1; Path=/; Secure");
      headers.append("set-cookie", "two=2; Path=/; Secure");
      return new Response(null, { status: 307, headers });
    };
    const { get } = front(app);
    const answer = await get("/today", { headers: { origin: ORIGIN } });
    expect(answer.status).toBe(307);
    expect(answer.headers.get("location")).toBe("/sign-in?next=%2Ftoday");
    expect(answer.headers.getSetCookie()).toEqual(["one=1; Path=/; Secure", "two=2; Path=/; Secure"]);
    await get("/today", { headers: { "x-forwarded-host": "link.example", "x-forwarded-proto": "https" } });
    await front(app, { origin: "https://named.example" }).get("/today");
    expect(seen).toEqual([
      ["localhost:3200", "http", ORIGIN],
      ["link.example", "http", null],
      ["named.example", "http", null],
    ]);
  });

  test("a posted body and an app that is down both get an answer", async () => {
    const { get } = front(async (req) => new Response(`${req.method} ${await req.text()}`));
    expect(await (await get("/api/chat", { method: "POST", body: "hello" })).text()).toBe("POST hello");
    const down = front(nothing);
    servers.at(-1)!.stop(true);
    expect((await down.get("/today")).status).toBe(502);
  });
});

describe("the database", () => {
  test("values are parameters and names are checked", () => {
    const url = (path: string) => new URL(path, "https://insforge.invalid");
    const { sql, params } = toSql(url("/api/database/records/tasks?select=id,title&title=eq.x'; drop table tasks"), "GET", {});
    expect(sql).toContain('where "title" = $1');
    expect(params).toEqual(["x'; drop table tasks"]);
    expect(() => toSql(url("/api/database/records/tasks?select=id;"), "GET", {})).toThrow();
    expect(() => toSql(url("/api/database/records/tasks?select=id"), "PATCH", { title: "all" })).toThrow();
    expect(() => toSql(url("/api/database/records/tasks?select=id&id=eq.1"), "DELETE", {})).toThrow();
  });

  test("a restart runs only the new migrations, and stops when an old one changed", () => {
    const files = [
      { name: "1.sql", hash: "a" },
      { name: "2.sql", hash: "b" },
    ];
    expect(pendingMigrations(files, new Map())).toEqual(files);
    expect(pendingMigrations(files, new Map([["1.sql", "a"]]))).toEqual([files[1]!]);
    expect(() => pendingMigrations(files, new Map([["1.sql", "old"]]))).toThrow("1.sql");
  });
});

describe("the model", () => {
  test("without the key it is the fake one, and the app is told its name", () => {
    for (const env of [{}, { [KEY_NAME]: "" }])
      expect(aiEnv(env)).toEqual({ AI_PROVIDER: "fake", TEMPO_DEFAULT_MODEL: "fake model" });
  });

  test("the key is not inspected: any text that is not empty counts, and goes on unchanged", () => {
    for (const value of ["  ", " invented\t"]) {
      expect(hasRealModel({ [KEY_NAME]: value })).toBe(true);
      expect(aiEnv({ [KEY_NAME]: value })[KEY_NAME]).toBe(value);
    }
  });

  test("git gets PATH and HOME, and no other name", () => {
    const bin = mkdtempSync(join(tmpdir(), "tempo-link-test-"));
    try {
      // A stand-in git that prints the names it was given, and no values.
      writeFileSync(join(bin, "git"), "#!/bin/sh\n/usr/bin/env | /usr/bin/cut -d= -f1\n");
      chmodSync(join(bin, "git"), 0o700);
      // A child process with an invented environment, so this test never touches the real one.
      const child = Bun.spawnSync(
        [
          process.execPath,
          "-e",
          `const { git } = await import(${JSON.stringify(join(tree, "scripts/link/git.ts"))});
          console.log(JSON.stringify({ own: Object.keys(process.env), git: git(".", "status").trim().split("\\n") }));`,
        ],
        { cwd: bin, env: { PATH: bin, HOME: bin, INVENTED_KEY: "invented", INVENTED_SETTING: "invented" } }
      );
      expect(child.exitCode).toBe(0);
      const names = JSON.parse(child.stdout.toString()) as { own: string[]; git: string[] };
      expect(names.own).toEqual(expect.arrayContaining(["INVENTED_KEY", "INVENTED_SETTING"]));
      expect(names.git).toEqual(expect.arrayContaining(["PATH", "HOME"]));
      // The shell adds these three by itself.
      expect(names.git.filter((name) => !["PATH", "HOME", "PWD", "SHLVL", "_"].includes(name))).toEqual([]);
    } finally {
      rmSync(bin, { recursive: true });
    }
  });

  test("with the key it is DeepSeek, at most five dollars a day", () => {
    expect(aiEnv({ [KEY_NAME]: "invented", TOGETHER_API_KEY: "other" })).toEqual({
      [KEY_NAME]: "invented",
      TEMPO_DEFAULT_MODEL: REAL_MODEL,
      TEMPO_AI_DAILY_BUDGET_USD: "5",
    });
  });

  test("the app's budget refuses at the limit, without the network", async () => {
    const network = spyOn(globalThis, "fetch");
    try {
      const { calls, spent } = await proveBudget(tree);
      expect(calls).toBeGreaterThan(0);
      expect(spent).toBeGreaterThan(DAILY_USD - 0.02);
      expect(spent).toBeLessThanOrEqual(DAILY_USD);
      expect(network).toHaveBeenCalledTimes(0);
    } finally {
      network.mockRestore();
    }
  });

  test("budget code that never refuses keeps the real model off", async () => {
    const other = mkdtempSync(join(tmpdir(), "tempo-link-test-"));
    try {
      mkdirSync(join(other, "apps/web/lib/ai"), { recursive: true });
      writeFileSync(
        join(other, "apps/web/lib/ai/budget.ts"),
        "export class BudgetError extends Error {}\nexport const chatWithBudget = (_: unknown, o: any) => o.deps.fetch();\n"
      );
      await expect(proveBudget(other)).rejects.toThrow("did not hold");
    } finally {
      rmSync(other, { recursive: true });
    }
  });
});
