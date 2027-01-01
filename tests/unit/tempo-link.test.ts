// The private test link (scripts/tempo-link.ts): routing on one port, the test inbox and the AI limit.
// No app build or network here. `bun scripts/tempo-link.ts --check` covers the real screens.
// "People who are new" runs the app's own server code on a throwaway Postgres 16 (PG_BIN says where it is).
// The last group uses a real browser, for what a private forwarder does to the page's own calls.
import type { Browser } from "@playwright/test";
import type { SQL } from "bun";
import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { aiEnv, DAILY_USD, FAKE_MODEL, hasRealModel, KEY_NAME, proveBudget, REAL_MODEL } from "../../scripts/link/ai";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { POST as accessPost } from "../../apps/web/app/sign-in/access/route";
import { signInAgentAccount } from "../../apps/web/lib/access/agent";
import { arrive, keepStatement } from "../../apps/web/lib/access/age";
import { ownAccount } from "../../apps/web/lib/access/gone";
import { makeInsforgeOtpActions } from "../../apps/web/lib/insforge/otp";
import { betaProxy } from "../../apps/web/proxy";
import { addressOf, migrate, pendingMigrations, seed, startPostgres, stopPostgres } from "../../scripts/link/database";
import { type FrontOptions, isInsforgeCall, makeFront, openDoor, toSameOrigin } from "../../scripts/link/front";
import { makeInbox, makeInsforge, toSql } from "../../scripts/link/insforge";
import { readState } from "../../scripts/link/state";
import { clearOldPipes, launchChrome } from "./launch-chrome";

const tree = resolve(import.meta.dir, "../..");
const ADDRESS = "https://127.0.0.1:47300";
const ORIGIN = "http://localhost:3200";
const KEY = "inbox-key-for-this-test";
const MAILBOX = "mailbox-secret-for-this-test";
const four = ["a", "b", "pending", "admin"].map((name) => addressOf(name, "test"));
const personalKey = (email: string, secret = MAILBOX) => new Bun.CryptoHasher("sha256", secret).update(email).digest("hex");
const personalPath = (email: string, key = personalKey(email)) => `/__inbox?email=${encodeURIComponent(email)}&key=${key}`;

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
    mailboxKey: MAILBOX,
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

  test("shows the code of any address that asked for one, and nothing for what is not an address", async () => {
    const { get, inbox } = front(nothing);
    const page = async () => (await get(`/__inbox?key=${KEY}`)).text();
    for (const wrong of [{ email: four[0] }, null, "", "no-address", "two words@example.invalid", `${"a".repeat(250)}@example.invalid`]) inbox.request(wrong);
    expect((await page()).match(/No code waiting/g)).toHaveLength(4);
    expect(inbox.list()).toHaveLength(4);
    inbox.request("Stranger@example.invalid");
    const { mail } = inbox.list().find(({ email }) => email === "stranger@example.invalid")!;
    expect(await page()).toContain(`<span>stranger@example.invalid</span><strong>${mail!.code}</strong>`);
    expect(inbox.use("stranger@example.invalid", mail!.code)).toBe(true);
    // Used up, so the line goes. The four test accounts keep theirs.
    expect(inbox.list().map(({ email }) => email)).toEqual(four);
  });

  test("an address is text on the page, never markup", async () => {
    const { get, inbox } = front(nothing);
    inbox.request("<img/src=x>@example.invalid");
    const page = await (await get(`/__inbox?key=${KEY}`)).text();
    expect(page).not.toContain("<img");
    expect(page).toContain("&lt;img/src=x&gt;@example.invalid");
  });

  test("a flood of addresses does not grow without end, and never pushes out a test account", () => {
    const inbox = makeInbox(four);
    inbox.request(four[0]);
    for (let i = 0; i < 1000; i++) inbox.request(`flood-${i}@example.invalid`);
    const list = inbox.list();
    expect(list.length).toBeLessThanOrEqual(204);
    expect(list[0]!.mail).not.toBeNull();
    expect(list.some(({ email }) => email === "flood-999@example.invalid")).toBe(true);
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

describe("a personal mailbox", () => {
  const alpha = "alpha@example.invalid";
  const beta = "beta@example.invalid";
  const refused = "This page needs its key.";
  const headers = (answer: Response) => ({
    store: answer.headers.get("cache-control"),
    referrer: answer.headers.get("referrer-policy"),
    robots: answer.headers.get("x-robots-tag") ?? answer.headers.get("robots"),
  });
  const closed = { store: "no-store", referrer: "no-referrer", robots: "noindex" };

  test("shows only the codes sent to that address, newest first, with the time, and refreshes itself", async () => {
    const { get, inbox } = front(nothing);
    inbox.request(alpha);
    inbox.request(beta);
    inbox.request(alpha);
    const mine = inbox.list().find(({ email }) => email === alpha)!.mail!;
    const theirs = inbox.list().find(({ email }) => email === beta)!.mail!;
    const answer = await get(personalPath(alpha));
    expect(answer.status).toBe(200);
    expect(headers(answer)).toEqual(closed);
    const page = await answer.text();
    expect(page).toContain(mine.code);
    expect(page).not.toContain(theirs.code);
    expect(page).not.toContain(beta);
    expect(page).toContain(alpha);
    expect(page).toMatch(/just now|min ago/);
    expect(page).toContain('http-equiv="refresh"');
    expect(page.indexOf(mine.code)).toBeGreaterThan(-1);
  });

  test("the key of one address never shows another, and every refusal is the same plain page", async () => {
    const { get, inbox } = front(nothing);
    inbox.request(alpha);
    inbox.request(beta);
    const keyA = personalKey(alpha);
    const pageA = await (await get(personalPath(alpha))).text();
    expect(pageA).toContain(inbox.list().find(({ email }) => email === alpha)!.mail!.code);
    const attacks = [
      personalPath(beta, keyA),
      personalPath(alpha, keyA.slice(0, -1)),
      `/__inbox?email=${alpha}&key=`,
      personalPath(alpha.toUpperCase(), keyA),
      `/__inbox?email=${alpha}&email=${beta}&key=${keyA}`,
      `/__inbox?email=${encodeURIComponent(`${alpha},${beta}`)}&key=${keyA}`,
      personalPath("alpha+tag@example.invalid", keyA),
      `/__inbox?email=${encodeURIComponent(alpha + " ")}&key=${keyA}`,
    ];
    const bodies: string[] = [];
    for (const path of attacks) {
      const answer = await get(path);
      expect(answer.status).toBe(403);
      expect(headers(answer)).toEqual(closed);
      const text = await answer.text();
      expect(text).toBe(refused);
      expect(text).not.toContain(alpha);
      expect(text).not.toContain(beta);
      expect(text.toLowerCase()).not.toMatch(/known|unknown|exist/);
      bodies.push(text);
    }
    expect(new Set(bodies).size).toBe(1);
    const unknown = await get(personalPath("nobody@example.invalid", personalKey(alpha)));
    expect(unknown.status).toBe(403);
    expect(await unknown.text()).toBe(refused);
  });

  test("the admin's full mailbox keeps its own key, and neither key makes the other", async () => {
    const { get, inbox } = front(nothing);
    inbox.request(alpha);
    inbox.request(beta);
    const full = await get(`/__inbox?key=${KEY}`);
    expect(full.status).toBe(200);
    const page = await full.text();
    expect(page).toContain(alpha);
    expect(page).toContain(beta);
    expect((await get(`/__inbox?key=${personalKey(alpha)}`)).status).toBe(403);
    expect((await get(personalPath(alpha, KEY))).status).toBe(403);
    expect(personalKey(alpha)).not.toBe(KEY);
    expect(personalKey(alpha, KEY)).not.toBe(personalKey(alpha));
    expect(personalKey(alpha)).not.toBe(personalKey(beta));
  });

  test("the full mailbox form needs the full key and answers only the personal link, even with no account yet", async () => {
    const { get } = front(nothing);
    const fresh = "fresh-tester@example.invalid";
    const asked = await get(`/__inbox?key=${KEY}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `email=${encodeURIComponent(fresh)}`,
    });
    expect(asked.status).toBe(200);
    const link = (await asked.text()).trim();
    expect(link).toBe(`${ORIGIN}${personalPath(fresh)}`);
    expect(link).not.toContain(KEY);
    const opened = await get(link.slice(ORIGIN.length));
    expect(opened.status).toBe(200);
    expect(await opened.text()).toContain(fresh);
    const html = await (await get(`/__inbox?key=${KEY}&make=1`)).text();
    expect(html).toContain("<form");
    expect(html).toContain('name="email"');
    for (const path of [`/__inbox`, `/__inbox?key=wrong`, personalPath(fresh)]) {
      const denied = await get(path, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `email=${encodeURIComponent(fresh)}`,
      });
      expect(denied.status).toBe(403);
      expect(await denied.text()).toBe(refused);
    }
  });

  test("a used or finished code leaves the personal page, and an address is escaped", async () => {
    let time = 0;
    const inbox = makeInbox(four, () => time);
    const { get } = front(nothing, { inbox });
    inbox.request(alpha);
    const code = inbox.list().find(({ email }) => email === alpha)!.mail!.code;
    expect(await (await get(personalPath(alpha))).text()).toContain(code);
    expect(inbox.use(alpha, code)).toBe(true);
    expect(await (await get(personalPath(alpha))).text()).not.toContain(code);
    inbox.request("<img/src=x>@example.invalid");
    const evil = "<img/src=x>@example.invalid";
    const page = await (await get(personalPath(evil))).text();
    expect(page).not.toContain("<img");
    expect(page).toContain("&lt;img/src=x&gt;@example.invalid");
    inbox.request(alpha);
    time += 10 * 60_000;
    expect(await (await get(personalPath(alpha))).text()).not.toMatch(/<strong>\d{6}<\/strong>/);
  });

  test("the full mailbox has a link to a form page that does not refresh", async () => {
    const { get } = front(nothing);
    const inbox = await (await get(`/__inbox?key=${KEY}`)).text();
    expect(inbox).toContain('http-equiv="refresh"');
    expect(inbox).toContain("Make a personal mailbox");
    expect(inbox).not.toContain("<form");
    expect(inbox).not.toContain('name="email"');
    const form = await get(`/__inbox?key=${KEY}&make=1`);
    expect(form.status).toBe(200);
    expect(headers(form)).toEqual(closed);
    const page = await form.text();
    expect(page).toContain("<form");
    expect(page).toContain('name="email"');
    expect(page).toContain('inputmode="email"');
    expect(page).toContain('autocapitalize="off"');
    expect(page).toContain('autocorrect="off"');
    expect(page).toContain('name="key"');
    expect(page).not.toContain('http-equiv="refresh"');
    expect(page).toMatch(/Back to all codes|way back/i);
    expect((await get(`/__inbox?make=1`)).status).toBe(403);
    expect((await get(`/__inbox?key=wrong&make=1`)).status).toBe(403);
  });

  test("the form sends the full key in the body, and the result page has a relative personal link", async () => {
    const { get } = front(nothing);
    const fresh = "form-tester@example.invalid";
    const asked = await get(`/__inbox`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `key=${encodeURIComponent(KEY)}&email=${encodeURIComponent(fresh)}`,
    });
    expect(asked.status).toBe(200);
    expect(headers(asked)).toEqual(closed);
    const page = await asked.text();
    expect(page).toContain(fresh);
    expect(page).toContain("Copy");
    expect(page).toContain("Make another");
    expect(page).toContain("Back to all codes");
    expect(page).toContain(`href="${personalPath(fresh).replaceAll("&", "&amp;")}"`);
    expect(personalPath(fresh)).not.toContain(KEY);
    const nonce = asked.headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce).toBeTruthy();
    expect(asked.headers.get("content-security-policy")).toMatch(/script-src 'nonce-/);
    expect(asked.headers.get("content-security-policy")).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(page).toContain(`nonce="${nonce}"`);
    expect(page).toContain("location.origin");
    const opened = await get(personalPath(fresh));
    expect(opened.status).toBe(200);
    expect(await opened.text()).toContain(fresh);
  });

  test("a mistyped address with the right key stays on the form, and a wrong key is still 403", async () => {
    const { get } = front(nothing);
    const typed = "not-an-address";
    const bad = await get(`/__inbox`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `key=${encodeURIComponent(KEY)}&email=${encodeURIComponent(typed)}`,
    });
    expect(bad.status).toBe(200);
    const page = await bad.text();
    expect(page).toContain("That is not a full email address.");
    expect(page).toMatch(/role="alert"/);
    expect(page).toContain(typed);
    expect(page).toContain('name="email"');
    expect(page).not.toContain('http-equiv="refresh"');
    const denied = await get(`/__inbox`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `key=wrong&email=${encodeURIComponent(typed)}`,
    });
    expect(denied.status).toBe(403);
    expect(await denied.text()).toBe(refused);
  });

  test("TEMPO_LINK_ORIGIN wins on the shown address, and a header from outside does not", async () => {
    const named = "https://named.example";
    const { get } = front(nothing, { origin: named });
    const fresh = "origin-tester@example.invalid";
    const asked = await get(`/__inbox`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-forwarded-host": "evil.example",
        "x-forwarded-proto": "https",
      },
      body: `key=${encodeURIComponent(KEY)}&email=${encodeURIComponent(fresh)}`,
    });
    const page = await asked.text();
    expect(page).toContain(named);
    expect(page).not.toContain("evil.example");
    expect(page).toContain(`href="${named}${personalPath(fresh).replaceAll("&", "&amp;")}"`);
    expect(page).not.toContain(`href="${personalPath(fresh).replaceAll("&", "&amp;")}"`);
  });

  test("every answer on the mailbox path has no-store, no-referrer and noindex", async () => {
    const { get } = front(nothing);
    for (const method of ["HEAD", "PUT", "OPTIONS", "DELETE", "PATCH"]) {
      const answer = await get(`/__inbox?key=${KEY}`, { method });
      expect(answer.status).toBe(404);
      expect(headers(answer)).toEqual(closed);
    }
    expect(headers(await get(`/__inbox`))).toEqual(closed);
    expect(headers(await get(`/__inbox?key=${KEY}`))).toEqual(closed);
  });

  test("a link made behind a forwarder with another host name opens", async () => {
    const inbox = makeInbox(four);
    const handler = makeFront({
      app: "http://127.0.0.1:9",
      insforgeAddress: ADDRESS,
      insforge: async () => Response.json({}),
      service: "server-only-key",
      inbox,
      inboxKey: KEY,
      mailboxKey: MAILBOX,
      ai: FAKE_MODEL,
    });
    const door = openDoor(0, handler);
    servers.push(door);
    const frontOrigin = `http://127.0.0.1:${door.port}`;
    const proxy = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (req) => {
        const url = new URL(req.url);
        return fetch(frontOrigin + url.pathname + url.search, {
          method: req.method,
          headers: req.headers,
          body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
          redirect: "manual",
        });
      },
    });
    servers.push(proxy);
    const other = `http://localhost:${proxy.port}`;
    expect(other).not.toBe(frontOrigin);
    const fresh = "forwarded-tester@example.invalid";
    const asked = await fetch(`${other}/__inbox`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `key=${encodeURIComponent(KEY)}&email=${encodeURIComponent(fresh)}`,
    });
    expect(asked.status).toBe(200);
    const page = await asked.text();
    const href = page.match(/href="(\/__inbox\?email=[^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
    expect(href).toBe(personalPath(fresh));
    const opened = await fetch(other + href);
    expect(opened.status).toBe(200);
    expect(await opened.text()).toContain(fresh);
    expect(page).not.toContain(frontOrigin);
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

describe("people who are new, on a real database", () => {
  const service = "invented-server-key";
  const names = { NEXT_PUBLIC_INSFORGE_URL: ADDRESS, NEXT_PUBLIC_INSFORGE_ANON_KEY: "local-test", INSFORGE_API_KEY: service };
  const saved = Object.keys(names).map((name) => [name, process.env[name]] as const);
  const folders: { dir: string; db?: SQL }[] = [];
  const realFetch = globalThis.fetch;
  const logged: string[] = [];
  const has = (at: { inbox: ReturnType<typeof makeInbox> }, email: string) => at.inbox.list().find((line) => line.email === email)?.mail;

  /** Like a start of the link on this folder, without the app. */
  async function start(dir: string, from = tree, key = service) {
    const folder: (typeof folders)[number] = { dir };
    folders.push(folder);
    const db = (folder.db = await startPostgres(dir));
    const added = await migrate(dir, from);
    const accounts = await seed(db, "test");
    const inbox = makeInbox(accounts.map(({ email }) => email));
    return { db, added, accounts, inbox, insforge: await makeInsforge(db, inbox, key, (line) => logged.push(line)) };
  }
  async function stop(dir: string) {
    for (const folder of folders) if (folder.dir === dir) await folder.db?.close().then(() => (folder.db = undefined));
    stopPostgres(dir);
  }
  type Link = Awaited<ReturnType<typeof start>>;
  /** The app's own calls to InsForge get their answer from this link. Any other address is an error. */
  function connect(link: Link) {
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const req = new Request(input, init);
        const url = new URL(req.url);
        if (url.origin !== ADDRESS) throw Error("a call left the link");
        return link.insforge(req, url);
      },
      { preconnect: realFetch.preconnect }
    ) as typeof fetch;
  }
  const call = (link: Link, path: string, body?: unknown, token?: string, method = "POST") =>
    link.insforge(
      new Request(ADDRESS + path, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: method === "GET" ? undefined : JSON.stringify(body) }),
      new URL(ADDRESS + path)
    );

  /** One browser: its cookies, and the app's own doors. */
  function visitor() {
    const jar = new Map<string, string>();
    const cookies = {
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
      set: (...args: [string, string, { maxAge?: number }?] | [{ name: string; value: string; maxAge?: number }]) => {
        const [name, value, options] = typeof args[0] === "string" ? (args as [string, string, { maxAge?: number }?]) : [args[0].name, args[0].value, args[0]];
        if (!value || options?.maxAge === 0) jar.delete(name);
        else jar.set(name, value);
      },
      delete: (name: string) => jar.delete(name),
    } as never;
    const request = (path: string, body?: unknown) =>
      new NextRequest(ORIGIN + path, {
        method: body ? "POST" : "GET",
        headers: { cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "), "x-tempo-session": "1", "content-type": "application/json", "user-agent": "Chrome/1 Linux" },
        body: body ? JSON.stringify(body) : undefined,
      });
    const otp = makeInsforgeOtpActions({ backend: "insforge", url: ADDRESS, anonKey: "local-test" }, async () => cookies);
    return {
      jar,
      otp,
      token: () => jar.get("insforge_access_token")!,
      async code(link: Link, email: string) {
        expect(await otp.requestCode(email)).toEqual({ status: "requested" });
        return otp.verifyCode(email, has(link, email)?.code);
      },
      password: (email: string, password: string) => signInAgentAccount(email, password, { address: "192.0.2.1", device: "Chrome on Linux", cookies }),
      /** What the app's own door says: "open", or the status and where it sends the person. */
      async door(path: string, body?: unknown) {
        const answer = await betaProxy(request(path, body));
        if (answer.headers.has("x-middleware-next")) return "open";
        return [answer.status, answer.headers.get("location")?.replace(ORIGIN, "")].filter(Boolean).join(" ");
      },
      async access(op: string, input: Record<string, unknown> = {}) {
        const answer = await accessPost(request("/api/flow/access", { ...input, op }));
        return { status: answer.status, data: await answer.json() };
      },
    };
  }

  const gate = async (link: Link, email: string) =>
    (await link.db`select g.approval_status from public.account_gate g join auth.users x on x.id = g.user_id where x.email = ${email}`)[0]?.approval_status;
  const fresh = () => mkdtempSync(join(tmpdir(), "tempo-link-test-"));

  let link: Link;
  const admin = visitor();
  const newcomer = visitor();
  const someone = "new-person@example.invalid";

  beforeAll(async () => {
    Object.assign(process.env, names);
    clearOldPipes(); // Before the pool opens: afterwards it could cost the pool two connections.
    link = await start(fresh());
    connect(link);
  }, 120_000);
  afterAll(async () => {
    globalThis.fetch = realFetch;
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    for (const { dir } of folders) {
      await stop(dir);
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  test("a new address signs up with its code, and waits", async () => {
    expect(await newcomer.otp.requestCode(someone)).toEqual({ status: "requested" });
    // Asking for a code makes nobody. The right code does.
    const people = () => link.db`select email_verified from auth.users where email = ${someone}`;
    expect(await people()).toHaveLength(0);
    const { code } = has(link, someone)!;
    expect(await newcomer.otp.verifyCode(someone, code === "000000" ? "000001" : "000000")).toEqual({ status: "invalid-code" });
    expect(await people()).toHaveLength(0);
    expect(await newcomer.otp.verifyCode(someone, code)).toEqual({ status: "verified" });
    expect((await people()).map((row: { email_verified: boolean }) => row.email_verified)).toEqual([true]);
    expect(await gate(link, someone)).toBe("pending");
    expect(await newcomer.access("me")).toEqual({ status: 200, data: { state: "waiting", admin: false } });
    expect(await newcomer.door("/today")).toBe("307 /sign-in?next=%2Ftoday");
    expect(await newcomer.door("/api/chat", { op: "ask" })).toBe("403");
    // A second code finds the same person.
    expect(await visitor().code(link, someone)).toEqual({ status: "verified" });
    expect(await people()).toHaveLength(1);
  }, 30_000);

  test("the admin approves them, and they get in", async () => {
    const boss = link.accounts.find(({ name }) => name === "admin")!;
    expect(await admin.code(link, boss.email)).toEqual({ status: "verified" });
    expect(await admin.door("/admin/approvals")).toBe("open");
    const { data } = await admin.access("admin_list");
    const line = data.people.find(({ email }: { email: string }) => email === someone);
    expect(line).toMatchObject({ state: "waiting", verified: false, from: "account" });
    expect((await newcomer.access("approve", { id: line.id })).status).toBe(403);
    // This account was made past the sign-up page, so nobody said that they are 13. A yes alone does not open it.
    expect((await admin.access("approve", { id: line.id })).data.person).toMatchObject({ state: "approved", verified: false });
    expect(await gate(link, someone)).toBe("pending");
    // The same person signs up with the statement: kept before the code, and found again after it.
    expect(await arrive(line.id, someone, true)).toBe(false);
    await keepStatement(someone);
    expect(await newcomer.code(link, someone)).toEqual({ status: "verified" });
    expect(await arrive(line.id, someone, true)).toBe(true);
    expect((await admin.access("approve", { id: line.id })).data.person).toMatchObject({ state: "approved", verified: true });
    expect(await gate(link, someone)).toBe("approved");
    expect(await newcomer.door("/today")).toBe("open");
    expect(await newcomer.door("/admin/approvals")).toBe("404");
    // The seeded person who waits still waits.
    expect(await gate(link, addressOf("pending", "test"))).toBe("pending");
  }, 30_000);

  test("sessions, refresh and sign-out work for someone who was not seeded", async () => {
    const extra = visitor();
    expect(await extra.code(link, "short-stay@example.invalid")).toEqual({ status: "verified" });
    const refresh = extra.jar.get("insforge_refresh_token")!;
    const renewed = await call(link, "/api/auth/refresh", { refreshToken: refresh });
    expect(renewed.status).toBe(200);
    const { accessToken, user } = await renewed.json();
    expect(user).toEqual({ id: expect.any(String), email: "short-stay@example.invalid", emailVerified: true });
    expect((await call(link, "/api/auth/sessions/current", undefined, accessToken, "GET")).status).toBe(200);
    expect((await call(link, "/api/auth/logout", {}, accessToken)).status).toBe(200);
    // The whole sign-in ends: both access tokens and the refresh token.
    for (const token of [accessToken, extra.token()]) expect((await call(link, "/api/auth/sessions/current", undefined, token, "GET")).status).toBe(401);
    expect((await call(link, "/api/auth/refresh", { refreshToken: refresh })).status).toBe(401);
  }, 30_000);

  test("an agent account signs in with its password, and only that way", async () => {
    const email = "agent@example.invalid";
    const password = crypto.randomUUID();
    const made = await admin.access("agent_set_password", { email, password });
    expect(made.status).toBe(200);
    expect((await newcomer.access("agent_set_password", { email: "other@example.invalid", password })).status).toBe(403);
    // An address that is taken stays that person's.
    expect((await admin.access("agent_set_password", { email: someone, password })).data.error).toBe("conflict");
    expect(await gate(link, someone)).toBe("approved");

    const agent = visitor();
    expect(await agent.password(email, password + "x")).toEqual({ status: "invalid" });
    expect(agent.jar.size).toBe(0);
    expect(await agent.password(email, password)).toEqual({ status: "signed-in" });
    expect(await agent.door("/today")).toBe("open");
    expect(await agent.door("/admin/approvals")).toBe("404");
    expect(await agent.door("/api/ai-keys", { op: "list" })).toBe("404");
    expect(await agent.access("admin_list")).toMatchObject({ status: 403 });
    // It reads its own made-up tasks, which needs the token's claims in the database, and nobody else's.
    const titles = async (token: string) => (await (await call(link, "/api/database/records/tasks?select=title", undefined, token, "GET")).json()).map(({ title }: { title: string }) => title);
    expect((await titles(agent.token())).sort()).toEqual(["Book a pretend room", "Water the office plants", "Write the made-up report"]);
    // A code from the inbox is no way into it.
    const thief = visitor();
    expect(await thief.code(link, email)).toEqual({ status: "verified" });
    expect(await thief.door("/today")).toBe("307 /sign-in?next=%2Ftoday");
    expect(await titles(thief.token())).toEqual([]);
  }, 60_000);

  test("the server key makes accounts and calls functions, and nothing else does", async () => {
    const account = { email: "direct@example.invalid", password: "invented password", autoConfirm: true };
    for (const token of [undefined, "local-test", admin.token(), service + "x"]) expect((await call(link, "/api/auth/users", account, token)).status).toBe(403);
    expect((await call(link, "/api/auth/users", { ...account, autoConfirm: false }, service)).status).toBe(403);
    for (const wrong of [{ email: "no-address" }, { password: "" }, { password: 12 }]) expect((await call(link, "/api/auth/users", { ...account, ...wrong }, service)).status).toBe(400);
    expect((await call(link, "/api/auth/users", account, service)).status).toBe(200);
    expect((await call(link, "/api/auth/users", account, service)).status).toBe(409);
    expect((await call(link, "/api/auth/users", { ...account, email: addressOf("a", "test") }, service)).status).toBe(409);
    const signIn = (email: string, password: unknown) => call(link, "/api/auth/sessions", { method: "password", email, password }).then(({ status }) => status);
    expect(await signIn(account.email, account.password)).toBe(200);
    for (const [email, password] of [[account.email, "wrong"], [account.email, null], [addressOf("a", "test"), account.password], [someone, ""], ["nobody@example.invalid", "x"]] as const)
      expect(await signIn(email, password)).toBe(401);
    // Still closed to it, as before: tables and sessions.
    for (const [path, method] of [["/api/database/records/account_gate?select=user_id", "GET"], ["/api/database/records/account_gate?select=user_id&user_id=eq.1", "PATCH"], ["/api/auth/sessions/current", "GET"]] as const)
      expect((await call(link, path, {}, service, method)).status).toBe(401);
    // Kept as a hash, in the link's own schema, where the app's roles cannot look.
    const rows = await link.db`select hash from link.passwords`;
    expect(rows.length).toBeGreaterThan(0);
    for (const { hash } of rows) expect(hash).toStartWith("$argon2id$");
    expect((await link.db`select has_schema_privilege('authenticated', 'link', 'usage') as a, has_schema_privilege('project_admin', 'link', 'usage') as b`)[0]).toEqual({ a: false, b: false });
    expect(JSON.stringify(logged)).not.toContain(account.password);
    // From outside, none of the new calls reach InsForge at all.
    globalThis.fetch = realFetch; // The front server calls its app on this machine.
    const { get } = front(nothing, { insforge: link.insforge, service });
    for (const path of ["/api/auth/users", "/api/auth/sessions", "/api/auth/logout"])
      expect(await (await get(path, { method: "POST", headers: { authorization: `Bearer ${service}` }, body: JSON.stringify(account) })).text()).toBe("app");
    connect(link);
  }, 60_000);

  test("the server key deletes an account and everything in it, and nobody else can", async () => {
    const email = "leaves@example.invalid";
    const leaver = visitor();
    expect(await leaver.code(link, email)).toEqual({ status: "verified" });
    const [{ id }] = await link.db`select id from auth.users where email = ${email}`;
    await link.db`update public.account_gate set approval_status = 'approved' where user_id = ${id}`;
    await link.db`insert into public.tasks(user_id,title,status,priority,created_at,updated_at) values(${id},'Mine','todo','low',1,1)`;
    const others = async () => (await link.db`select count(*)::int as n from auth.users where id <> ${id}`)[0].n;
    const remove = (body: unknown, token?: string) => call(link, "/api/auth/users", body, token, "DELETE").then(({ status }) => status);
    for (const token of [undefined, "local-test", leaver.token(), admin.token(), service + "x"]) expect(await remove({ userIds: [id] }, token)).toBeGreaterThan(400);
    for (const wrong of [{}, { userIds: [] }, { userIds: id }, { userIds: ["no"] }, { userIds: [id, 7] }]) expect(await remove(wrong, service)).toBe(400);
    expect((await link.db`select 1 from auth.users where id = ${id}`).length).toBe(1);
    // One person for each request, also when both ids are real.
    const [{ id: second }] = await link.db`insert into auth.users(email, email_verified) values('second-leaver@example.invalid', true) returning id`;
    expect(await remove({ userIds: [id, second] }, service)).toBe(400);
    expect((await link.db`select 1 from auth.users where id in (${id}, ${second})`).length).toBe(2);

    const before = await others();
    // The way the app does it: the person's own session, and the link's answer read back.
    const old = leaver.token();
    expect(await leaver.access("delete_me", { id: crypto.randomUUID() })).toMatchObject({ status: 400 });
    expect(await leaver.access("delete_me")).toMatchObject({ status: 400 });
    const { data } = await leaver.access("delete_ask", { id });
    expect(await leaver.access("delete_me", { ticket: data.ticket })).toEqual({ status: 200, data: { state: "deleted" } });
    for (const table of ["auth.users where id", "public.tasks where user_id", "link.sessions where user_id"])
      expect((await link.db.unsafe(`select 1 from ${table} = $1`, [id])).length).toBe(0);
    expect(await others()).toBe(before);
    expect((await call(link, "/api/auth/sessions/current", undefined, old, "GET")).status).toBe(401);
    // Twice is no fault.
    expect(await remove({ userIds: [id] }, service)).toBe(200);
  }, 60_000);

  test("a yes given as one person never deletes the one who signs in after", async () => {
    const people = await Promise.all(
      ["yes-a", "yes-b"].map(async (name) => {
        const email = `${name}@example.invalid`;
        const browser = visitor();
        expect(await browser.code(link, email)).toEqual({ status: "verified" });
        const [{ id }] = await link.db`update public.account_gate g set approval_status = 'approved' from auth.users u where u.id = g.user_id and u.email = ${email} returning u.id`;
        return { id: id as string, browser };
      })
    );
    const [a, b] = people as [(typeof people)[0], (typeof people)[0]];
    const here = async () => (await link.db`select id from auth.users where id in (${a.id}, ${b.id})`).length;
    // One browser. Its page still shows A, and asks as whoever is signed in at that moment.
    let signedIn = a;
    let switchAfter = "";
    const outside = globalThis.fetch;
    globalThis.fetch = Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        if (typeof input !== "string" || !input.startsWith("/")) return outside(input, init);
        if (input !== "/api/flow/access") return Response.json({}, { status: 503 });
        const { op, ...rest } = JSON.parse(String(init?.body));
        const { status, data } = await signedIn.browser.access(op, rest);
        if (op === switchAfter) signedIn = b;
        return Response.json(data, { status });
      },
      { preconnect: realFetch.preconnect }
    ) as typeof fetch;
    try {
      const confirmed = ownAccount(a.id);
      // The answer to A's question arrives when B is signed in already.
      switchAfter = "delete_ask";
      expect(await confirmed()).toBe("switched");
      expect(await here()).toBe(2);
      // "Delete again" on A's page, as B: the new question is refused too.
      expect(await confirmed.again()).toBe("switched");
      expect(await here()).toBe(2);
      signedIn = a;
      switchAfter = "";
      expect(await confirmed.again()).toBe("deleted");
      expect((await link.db`select id from auth.users where id in (${a.id}, ${b.id})`).map(({ id }: { id: string }) => id)).toEqual([b.id]);
    } finally {
      globalThis.fetch = outside;
    }
  }, 60_000);

  test("a start on data from the old link keeps every row, session and account", async () => {
    const dir = fresh();
    // The old link: every migration before the access area's, and the four accounts.
    const old = fresh();
    folders.push({ dir: old });
    mkdirSync(join(old, "scripts/insforge-local"), { recursive: true });
    mkdirSync(join(old, "insforge/migrations"), { recursive: true });
    cpSync(join(tree, "scripts/insforge-local/stub.sql"), join(old, "scripts/insforge-local/stub.sql"));
    const files = readdirSync(join(tree, "insforge/migrations")).filter((name) => name.endsWith(".sql"));
    const before = files.filter((name) => name < "20261224170000");
    for (const name of before) cpSync(join(tree, "insforge/migrations", name), join(old, "insforge/migrations", name));
    const first = await start(dir, old);
    expect(first.added).toBe(before.length + 1);
    await first.db`insert into public.notes(user_id, title, body, created_at, updated_at) select id, 'Kept', 'Words to keep', 1, 1 from auth.users where email like 'a-%' or email like 'b-%'`;
    // Tokens of the old link had only these two claims.
    const [person] = first.accounts;
    const token = `e30.${Buffer.from(JSON.stringify({ sub: person!.id, exp: 4_000_000_000 })).toString("base64url")}.old`;
    await first.db`insert into link.sessions values(${token}, 'access', ${crypto.randomUUID()}, ${person!.id}, ${new Date(4_000_000_000_000)})`;
    const all = async (db: SQL) => {
      const out: Record<string, Record<string, unknown>[]> = {};
      const tables = await db`select table_schema as s, table_name as t from information_schema.tables where table_type = 'BASE TABLE' and (table_schema in ('public', 'auth') or table_name = 'sessions') order by 1, 2`;
      for (const { s, t } of tables) out[`${s}.${t}`] = (await db.unsafe(`select coalesce(json_agg(to_json(x)::jsonb order by to_json(x)::text), '[]') as rows from "${s}"."${t}" x`))[0].rows;
      return out;
    };
    const kept = await all(first.db);
    await stop(dir);

    const second = await start(dir);
    expect(second.added).toBe(files.length - before.length);
    expect(second.accounts).toEqual(first.accounts);
    const now = await all(second.db);
    for (const [table, rows] of Object.entries(kept)) {
      // The migration adds just this nullable column to previously saved notes.
      const expected = table === "public.notes" ? rows.map((row) => ({ ...row, resting_at: null })) : rows;
      expect({ table, rows: now[table] }).toStrictEqual({ table, rows: expected });
    }
    connect(second);
    try {
      const notes = await call(second, "/api/database/records/notes?select=title,body", undefined, token, "GET");
      expect(await notes.json()).toEqual([{ title: "Kept", body: "Words to keep" }]);
      const seen: Record<string, string> = {};
      const visitors = new Map(second.accounts.map(({ name }) => [name, visitor()]));
      for (const { name, email } of second.accounts) {
        expect(await visitors.get(name)!.code(second, email)).toEqual({ status: "verified" });
        seen[name] = await visitors.get(name)!.door("/today");
      }
      expect(seen).toEqual({ a: "open", b: "open", admin: "open", pending: "307 /sign-in?next=%2Ftoday" });
      expect((await all(second.db))["public.account_gate"]).toEqual(kept["public.account_gate"] as never);

      // An agent account outlives a restart too, when the server's key is the same one.
      const password = crypto.randomUUID();
      const boss = visitors.get("admin")!;
      expect((await boss.access("agent_set_password", { email: "agent@example.invalid", password })).status).toBe(200);
      await stop(dir);
      const third = await start(dir);
      expect(third.added).toBe(0);
      connect(third);
      expect(await visitor().password("agent@example.invalid", password)).toEqual({ status: "signed-in" });
      expect(await boss.door("/admin/approvals")).toBe("open");
    } finally {
      connect(link);
    }
  }, 120_000);
});

describe("the settings of a start", () => {
  test("ports move by name, and moved ports never use the running link's data", () => {
    const run = (env: Record<string, string>) => {
      const child = Bun.spawnSync([process.execPath, "scripts/tempo-link.ts", "--check"], { cwd: tree, env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env }, stderr: "pipe", stdout: "ignore" });
      return `${child.exitCode} ${child.stderr.toString().trim()}`;
    };
    expect(run({ TEMPO_LINK_PORT: "3180" })).toBe("2 moved ports need their own data folder: set TEMPO_LINK_DIR");
    expect(run({ TEMPO_LINK_PG_PORT: "none", TEMPO_LINK_DIR: "/tmp/not-made" })).toBe("2 TEMPO_LINK_PG_PORT is not a port");
    expect(run({ TEMPO_LINK_APP_PORT: "3200", TEMPO_LINK_DIR: "/tmp/not-made" })).toBe("2 two of the ports are the same");
    expect(existsSync("/tmp/not-made")).toBe(false);
  });

  test("a data folder keeps one server key, and an old folder gets one without losing the rest", () => {
    const dir = mkdtempSync(join(tmpdir(), "tempo-link-test-"));
    try {
      const made = readState(dir);
      expect(readState(dir)).toEqual(made);
      expect(made.serviceKey).toHaveLength(64);
      const { serviceKey: _, ...before } = made;
      writeFileSync(join(dir, "state.json"), JSON.stringify(before));
      const upgraded = readState(dir);
      expect(upgraded).toEqual({ ...before, serviceKey: expect.stringMatching(/^[0-9a-f]{64}$/) });
      expect(readState(dir)).toEqual(upgraded);
      expect(statSync(join(dir, "state.json")).mode & 0o777).toBe(0o600);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test("TEMPO_LINK_ORIGIN is read as an origin, and an unreadable value stops the start", () => {
    const run = (origin: string) => {
      const child = Bun.spawnSync([process.execPath, "scripts/tempo-link.ts", "--check"], {
        cwd: tree,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          TEMPO_LINK_ORIGIN: origin,
          TEMPO_LINK_DIR: "/tmp/not-made-origin",
          TEMPO_LINK_PORT: "3290",
          TEMPO_LINK_APP_PORT: "47391",
          TEMPO_LINK_INSFORGE_PORT: "47390",
          TEMPO_LINK_PG_PORT: "55690",
        },
        stderr: "pipe",
        stdout: "pipe",
      });
      return { code: child.exitCode, err: child.stderr.toString() + child.stdout.toString() };
    };
    const bad = run("not a url");
    expect(bad.code).not.toBe(0);
    expect(bad.err).toMatch(/TEMPO_LINK_ORIGIN/);
    expect(bad.err.trim().split("\n").filter(Boolean)).toHaveLength(1);
    expect(existsSync("/tmp/not-made-origin")).toBe(false);
    const ftp = run("ftp://x");
    expect(ftp.code).not.toBe(0);
    expect(ftp.err.trim()).toBe("TEMPO_LINK_ORIGIN is not a readable address.");
    expect(existsSync("/tmp/not-made-origin")).toBe(false);
  });

  test("a data folder keeps one mailbox secret, and a folder made at BASE gets one without losing the rest", () => {
    const dir = mkdtempSync(join(tmpdir(), "tempo-link-test-"));
    try {
      const made = readState(dir);
      expect(made.mailboxKey).toMatch(/^[0-9a-f]{64}$/);
      expect(readState(dir).mailboxKey).toBe(made.mailboxKey);
      const base = { run: made.run, inboxKey: made.inboxKey, byokKey: made.byokKey, serviceKey: made.serviceKey };
      writeFileSync(join(dir, "state.json"), JSON.stringify(base));
      const upgraded = readState(dir);
      expect(upgraded).toEqual({ ...base, mailboxKey: expect.stringMatching(/^[0-9a-f]{64}$/) });
      expect(upgraded.mailboxKey).not.toBe(upgraded.inboxKey);
      expect(readState(dir)).toEqual(upgraded);
      expect(statSync(join(dir, "state.json")).mode & 0o777).toBe(0o600);
    } finally {
      rmSync(dir, { recursive: true });
    }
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
    browser = await launchChrome({ args: ["--no-sandbox"], timeout: 30_000 });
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
    let accepted = false;
    const app = async (req: Request) => {
      const { pathname } = new URL(req.url);
      if (pathname === "/api/flow/coach" && req.headers.get("cookie")?.includes(token)) {
        const { op, version } = await req.json();
        if (op === "accept_first_words") accepted = true;
        return Response.json({ allowed: accepted, owner: user.id, version });
      }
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
      await page.getByRole("button", { name: "I understand", exact: true }).click();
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

describe("the personal link page on a phone", () => {
  const fresh = "phone-tester@example.invalid";
  let browser: Browser;

  beforeAll(async () => {
    browser = await launchChrome({ args: ["--no-sandbox"], timeout: 30_000 });
  }, 60_000);
  afterAll(() => browser?.close(), 15_000);

  async function openResult(more: Partial<FrontOptions> = {}, width = 390) {
    const handler = makeFront({
      app: "http://127.0.0.1:9",
      insforgeAddress: ADDRESS,
      insforge: async () => Response.json({}),
      service: "server-only-key",
      inbox: makeInbox(four),
      inboxKey: KEY,
      mailboxKey: MAILBOX,
      ai: FAKE_MODEL,
      ...more,
    });
    const door = openDoor(0, handler);
    servers.push(door);
    const origin = `http://127.0.0.1:${door.port}`;
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    context.setDefaultTimeout(15_000);
    const page = await context.newPage();
    await page.goto(`${origin}/__inbox?key=${KEY}&make=1`);
    await page.locator("input[name=email]").fill(fresh);
    await page.getByRole("button", { name: "Make a personal link", exact: true }).click();
    await page.locator("#copy").waitFor();
    return { context, page, origin };
  }

  test("Copied only after the browser said yes, and the clipboard holds the personal link", async () => {
    const { context, page, origin } = await openResult();
    try {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate(() => navigator.clipboard.writeText("kept-before-copy"));
      await page.locator("#copy").click();
      await page.locator("#copy").filter({ hasText: "Copied" }).waitFor();
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      const shown = (await page.locator("#full").innerText()).trim();
      expect(shown.startsWith(origin + "/__inbox?email=")).toBe(true);
      expect(clip === shown).toBe(true);
      expect(clip === "kept-before-copy").toBe(false);
    } finally {
      await context.close();
    }
  }, 30_000);

  test("a refused copy says to press and hold, selects the link, and leaves the clipboard", async () => {
    const { context, page } = await openResult();
    try {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate(() => navigator.clipboard.writeText("kept-before-copy"));
      await page.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
      });
      await page.locator("#copy").click();
      await page.locator("#copy").filter({ hasText: "Press and hold the link to copy it" }).waitFor();
      expect(await page.locator("#copy").innerText()).not.toBe("Copied");
      const selected = await page.evaluate(() => getSelection()?.toString() ?? "");
      const href = await page.locator("a[href*='email=']").innerText();
      expect(selected.includes(href) || selected === href).toBe(true);
      expect((await page.evaluate(() => navigator.clipboard.readText())) === "kept-before-copy").toBe(true);
    } finally {
      await context.close();
    }
  }, 30_000);

  test("a missing clipboard says to press and hold, selects the link, and leaves the clipboard", async () => {
    const { context, page } = await openResult();
    try {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate(() => navigator.clipboard.writeText("kept-before-copy"));
      await page.evaluate(() => {
        const kept = navigator.clipboard;
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
        (window as unknown as { restoreClipboard: Clipboard }).restoreClipboard = kept;
      });
      await page.locator("#copy").click();
      await page.locator("#copy").filter({ hasText: "Press and hold the link to copy it" }).waitFor();
      expect(await page.locator("#copy").innerText()).not.toBe("Copied");
      const selected = await page.evaluate(() => getSelection()?.toString() ?? "");
      const href = await page.locator("a[href*='email=']").innerText();
      expect(selected.includes(href) || selected === href).toBe(true);
      const clip = await page.evaluate(async () => {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: (window as unknown as { restoreClipboard: Clipboard }).restoreClipboard,
        });
        return navigator.clipboard.readText();
      });
      expect(clip === "kept-before-copy").toBe(true);
    } finally {
      await context.close();
    }
  }, 30_000);

  test("at 320, 390 and 1280 the result page has no sideways scroll", async () => {
    for (const width of [320, 390, 1280]) {
      const { context, page } = await openResult({}, width);
      try {
        const fit = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
        }));
        expect(fit.scroll <= fit.client).toBe(true);
        const wrap = await page.locator("a[href*='email=']").evaluate((el) => getComputedStyle(el).overflowWrap);
        expect(["anywhere", "break-word"].includes(wrap)).toBe(true);
      } finally {
        await context.close();
      }
    }
  }, 60_000);

  test("with a set origin, the link and the shown address both use it", async () => {
    const named = "https://named.example";
    const { context, page } = await openResult({ origin: named });
    try {
      const href = await page.locator("a[href*='email=']").getAttribute("href");
      expect(href?.startsWith(named + "/__inbox?email=")).toBe(true);
      const shown = (await page.locator("#full").innerText()).trim();
      expect(shown.startsWith(named + "/__inbox?email=")).toBe(true);
    } finally {
      await context.close();
    }
  }, 30_000);
});
