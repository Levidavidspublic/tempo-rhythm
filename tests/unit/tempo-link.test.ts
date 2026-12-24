// The private test link (scripts/tempo-link.ts): routing on one port, the test inbox and the AI limit.
// No Postgres, app build or network here. `bun scripts/tempo-link.ts --check` covers those.
// The last group uses a real browser, for what a private forwarder does to the page's own calls.
import { type Browser, chromium } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { aiEnv, DAILY_USD, FAKE_MODEL, hasRealModel, KEY_NAME, proveBudget, REAL_MODEL } from "../../scripts/link/ai";
import { addressOf, pendingMigrations } from "../../scripts/link/database";
import { type FrontOptions, isInsforgeCall, makeFront, openDoor, toSameOrigin } from "../../scripts/link/front";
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
  return { inbox, handler, port: server.port, get: (path: string, init?: RequestInit) => handler(new Request(ORIGIN + path, init)) };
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
    expect(text).toEndWith('a({url:(location.origin)});b((location.origin))');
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

describe("behind a private forwarder", () => {
  const DOOR = "test_door=open";
  const user = { id: "00000000-0000-4000-8000-00000000000a", email: four[0]!, emailVerified: true };
  const token = `e30.${Buffer.from(JSON.stringify({ sub: user.id, exp: 4_000_000_000 })).toString("base64url")}.test`;
  const html = (body: string) => new Response(`<!doctype html><html lang="en"><body>${body}</body></html>`, { headers: { "content-type": "text/html" } });
  const js = (text: string) => new Response(text, { headers: { "content-type": "text/javascript" } });
  let browser: Browser;
  let bundle: string;

  beforeAll(async () => {
    // The app's own signed-in screens and the real InsForge SDK, with the private address in them as the build has it.
    const page = `
      import { createRoot } from "react-dom/client";
      import { LiveFlow } from "./components/flow/Auth";
      import { LocaleProvider } from "./components/providers/LocaleProvider";
      import { ThemeProvider } from "./components/providers/ThemeProvider";
      createRoot(document.getElementById("root")).render(
        <ThemeProvider><LocaleProvider><LiveFlow path="/today" /></LocaleProvider></ThemeProvider>
      );`;
    const env = {
      NODE_ENV: "production",
      NEXT_PUBLIC_DATA_BACKEND: "insforge",
      NEXT_PUBLIC_INSFORGE_URL: ADDRESS,
      NEXT_PUBLIC_INSFORGE_ANON_KEY: "local-test",
    };
    // In its own process: inside the test runner Bun's bundler sometimes cannot find files that are there.
    const child = Bun.spawn(
      [
        process.execPath,
        "-e",
        `const built = await Bun.build({
          entrypoints: [process.cwd() + "/link-today.tsx"],
          target: "browser",
          define: { "process.env": ${JSON.stringify(JSON.stringify(env))} },
          loader: { ".css": "text" },
          plugins: [{ name: "link-today", setup(build) {
            build.onResolve({ filter: /link-today\\.tsx$/ }, ({ path }) => ({ path, namespace: "test" }));
            build.onLoad({ filter: /.*/, namespace: "test" }, () => ({ loader: "tsx", resolveDir: process.cwd(), contents: ${JSON.stringify(page)} }));
          } }],
        });
        await Bun.write(Bun.stdout, await built.outputs[0].text());`,
      ],
      { cwd: join(tree, "apps/web"), env: { PATH: process.env.PATH, HOME: process.env.HOME }, stdout: "pipe", stderr: "pipe" }
    );
    const [text, problem, code] = await Promise.all([child.stdout.text(), child.stderr.text(), child.exited]);
    if (code !== 0) throw Error(problem);
    bundle = text;
    browser = await chromium.launch({
      executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync),
      args: ["--no-sandbox"],
      timeout: 30_000,
    });
  }, 60_000);
  afterAll(() => browser?.close(), 15_000);

  /** Like the private address: every request needs the forwarder's own cookie, or it gets 404. */
  function forwarder(handler: (req: Request) => Response | Promise<Response>) {
    const refused: string[] = [];
    const door = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(req) {
        if (req.headers.get("cookie")?.split("; ").includes(DOOR)) return handler(req);
        refused.push(`${req.method} ${new URL(req.url).pathname}`);
        return new Response("Not found", { status: 404 });
      },
    });
    servers.push(door);
    return { origin: `http://127.0.0.1:${door.port}`, refused };
  }
  async function visit(origin: string) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    context.setDefaultTimeout(15_000);
    const [name, value] = DOOR.split("=") as [string, string];
    await context.addCookies([{ name, value, url: origin }]);
    // Nothing leaves this machine.
    await context.route("**/*", (route) => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
    return context;
  }

  test("sign-in with the inbox code ends on Today", async () => {
    const inbox = makeInbox(four);
    const app = async (req: Request) => {
      const { pathname } = new URL(req.url);
      if (pathname === "/_next/static/chunks/today.js") return js(bundle);
      if (pathname === "/today") return html('<div id="root"></div><script type="module" src="/_next/static/chunks/today.js"></script>');
      // The app's server does these two. The browser never sends them to InsForge.
      if (pathname === "/sign-in" && req.method === "POST") {
        const form = new URLSearchParams(await req.text());
        const email = form.get("email")!;
        if (!form.has("code")) {
          inbox.request(email);
          return html(`<form method="post"><input type="hidden" name="email" value="${email}"><input name="code"><button>Verify code</button></form>`);
        }
        if (!inbox.use(email, form.get("code"))) return new Response("wrong code", { status: 401 });
        return new Response(null, { status: 303, headers: { location: "/today", "set-cookie": `insforge_access_token=${token}; Path=/` } });
      }
      if (pathname === "/sign-in") return html('<form method="post"><input name="email"><button>Request code</button></form>');
      if (pathname === "/api/auth/insforge/refresh")
        return req.headers.get("cookie")?.includes(token) ? Response.json({ user }) : Response.json({ user: null }, { status: 401 });
      return new Response(null, { status: 404 });
    };
    const asked = new Set<string>();
    const insforge = async (req: Request, url: URL) => {
      if (req.headers.get("authorization") !== `Bearer ${token}`) return Response.json({}, { status: 401 });
      const name = url.pathname.split("/").at(-1)!;
      asked.add(name);
      if (name === "current") return Response.json({ user });
      if (name === "has_complimentary_premium") return Response.json(false);
      if (name === "account_gate")
        return Response.json([{ user_id: user.id, approval_status: "approved", role: "user", user_type: "free", email: user.email, is_active: true, deleted_at: null }]);
      if (name === "profiles") return Response.json([{ user_id: user.id, name: "Test", full_name: null, onboarded_at: 1 }]);
      return Response.json([]);
    };
    const { origin, refused } = forwarder(front(app, { inbox, insforge }).handler);
    const context = await visit(origin);
    try {
      const page = await context.newPage();
      await page.goto(`${origin}/sign-in`);
      await page.locator("[name=email]").fill(user.email);
      await page.getByRole("button", { name: "Request code" }).click();
      const mail = await context.newPage();
      await mail.goto(`${origin}/__inbox?key=${KEY}`);
      const code = await mail.locator("li").filter({ hasText: user.email }).locator("strong").innerText();
      await page.locator("[name=code]").fill(code);
      await page.getByRole("button", { name: "Verify code" }).click();
      const today = page.locator(".tf[data-screen=today]");
      const closed = page.getByText("We couldn’t verify access.");
      await today.or(closed).first().waitFor();
      expect({ closed: await closed.count(), today: await today.count(), refused }).toEqual({ closed: 0, today: 1, refused: [] });
      expect(new URL(page.url()).pathname).toBe("/today");
      expect([...asked]).toEqual(expect.arrayContaining(["current", "account_gate", "profiles", "has_complimentary_premium"]));
    } finally {
      await context.close();
    }
  }, 60_000);

  test("only the page's own InsForge calls get its cookies, also when the script loads twice", async () => {
    const chunk = "/_next/static/chunks/sdk.js";
    const app = (req: Request) => (new URL(req.url).pathname === chunk ? js(`globalThis.sdk = "${ADDRESS}"`) : html("page"));
    const { origin } = forwarder(front(app).handler);
    const context = await visit(origin);
    try {
      const page = await context.newPage();
      await page.goto(origin);
      const other = "http://other.invalid";
      const data = "/api/database/records/tasks";
      const session = "/api/auth/sessions/current";
      const calls: { url: string; init?: RequestInit; request?: boolean }[] = [
        { url: origin + data, init: { credentials: "omit" } },
        { url: data, init: { method: "post", credentials: "omit", body: "{}" } },
        { url: origin + session, init: { credentials: "omit", redirect: "error" } },
        { url: origin + data, init: { method: "PATCH", credentials: "omit", body: "{}" }, request: true },
        // From here on nothing may change.
        { url: origin + session, init: { method: "DELETE", credentials: "omit" } },
        { url: origin + "/api/chat", init: { method: "POST", credentials: "omit" } },
        { url: origin + "/api/database", init: { credentials: "omit" } },
        { url: origin + "/api/database/../chat", init: { credentials: "omit" } },
        { url: other + data, init: { credentials: "omit" } },
        { url: other + session, init: { credentials: "omit" }, request: true },
        { url: origin + data, init: { credentials: "include" } },
        { url: origin + data, init: { credentials: "same-origin" } },
        { url: origin + data },
        { url: "http://[bad", init: { credentials: "omit" } },
      ];
      const seen = await page.evaluate(
        async ({ calls, chunk }) => {
          const log: unknown[][] = [];
          window.fetch = (async (...args: unknown[]) => void log.push(args)) as unknown as typeof fetch;
          const load = async () => {
            const script = document.createElement("script");
            script.src = chunk;
            const done = new Promise((resolve) => (script.onload = resolve));
            document.head.append(script);
            await done;
            script.remove();
            return window.fetch;
          };
          const once = (await load()) === (await load());
          const out = [];
          for (const { url, init, request } of calls) {
            log.length = 0;
            const args: [RequestInfo, RequestInit?] = request ? [new Request(url, init)] : init ? [url, init] : [url];
            await window.fetch(...args);
            const [input, sent] = log[0] as [RequestInfo, RequestInit?];
            const { credentials, ...rest } = sent ?? {};
            const { credentials: before, ...given } = (request ? {} : init) ?? {};
            out.push({
              credentials: credentials ?? (input instanceof Request ? input.credentials : null),
              // The very same arguments, or the same ones with only the credentials changed.
              untouched: log.length === 1 && log[0]!.length === args.length && log[0]!.every((arg, i) => arg === args[i]),
              rest: input === args[0] && JSON.stringify(rest) === JSON.stringify(given),
            });
          }
          return { once, out, origin: Reflect.get(window, "sdk") as string };
        },
        { calls, chunk }
      );
      expect([seen.once, seen.origin]).toEqual([true, origin]);
      expect(seen.out).toEqual(
        calls.map(({ init }, i) => ({ credentials: i < 4 ? "same-origin" : (init?.credentials ?? null), untouched: i >= 4, rest: true }))
      );
      // The browser's rule and the front's rule agree on every one of these calls.
      for (const [i, { url, init }] of calls.slice(0, 8).entries())
        expect(isInsforgeCall((init?.method ?? "GET").toUpperCase(), new URL(url, origin).pathname)).toBe(i < 4);
    } finally {
      await context.close();
    }
  }, 30_000);

  test("a file without the InsForge address is served as it is", async () => {
    const text = "console.log(1)";
    expect(await (await front(() => js(text)).get("/_next/static/chunks/b.js")).text()).toBe(text);
  });
});
