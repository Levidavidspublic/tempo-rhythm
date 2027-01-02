// "I am at least 13 years old": the server's side of it, and the question for people who were here before.
// The rules themselves run on a real Postgres: insforge/tests/age_statement.sql.
import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { arrive, hasAccount, keepStatement } from "../../apps/web/lib/access/age";
import { SERVER } from "../../apps/web/lib/access/db";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { makeAccess } from "../../apps/web/lib/server/ops/flow/access";

const id = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const email = "someone@example.invalid";
afterEach(() => mock.restore());

function database(answer: Input | Error) {
  const calls: [string, unknown][] = [];
  const db: Rpc = async (name, args) => {
    calls.push([name, args]);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { db, calls };
}

test("deployment instructions require the server key for InsForge sign-in", () => {
  for (const file of ["DEPLOY.md", "apps/web/.env.example"]) {
    const text = readFileSync(join(import.meta.dir, "../..", file), "utf8");
    expect(text.split("\n").some(line =>
      line.includes("INSFORGE_API_KEY") && /required for InsForge sign-in/i.test(line)
    )).toBe(true);
  }
});

test("a missing server key is named in the log once, so sign-in never stops without a reason", async () => {
  // Its own process: the line is written once for each start of the server.
  const cwd = mkdtempSync(join(tmpdir(), "age-statement-"));
  const age = new URL("../../apps/web/lib/access/age.ts", import.meta.url).href;
  const ask = async (env: Record<string, string>) => {
    const child = Bun.spawn([process.execPath, "--no-env-file", "-e", `
      globalThis.fetch = async () => Response.json({ known: true });
      const { hasAccount } = await import(${JSON.stringify(age)});
      for (let i = 0; i < 2; i++) console.log(await hasAccount("${email}").catch(() => "refused"));
    `], {
      cwd,
      env: { PATH: process.env.PATH, NEXT_PUBLIC_INSFORGE_URL: "https://insforge.example.invalid", ...env },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, log] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    expect(await child.exited, log).toBe(0);
    return { out: out.trim().split("\n"), log: log.trim() };
  };
  try {
    // A developer's local .env must not supply a value the test left out.
    writeFileSync(join(cwd, ".env"), "INSFORGE_API_KEY=fixture-only\n");
    for (const env of [{}, { INSFORGE_API_KEY: " " }])
      expect(await ask(env)).toEqual({
        out: ["refused", "refused"],
        log: "InsForge sign-in cannot work: INSFORGE_API_KEY is not set. See DEPLOY.md.",
      });
    expect(await ask({ INSFORGE_API_KEY: crypto.randomUUID() })).toEqual({ out: ["true", "true"], log: "" });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

describe("before and after a code", () => {
  test("only a clear yes from the database says that an email has an account", async () => {
    const yes = database({ known: true });
    expect(await hasAccount(email, yes.db)).toBe(true);
    expect(yes.calls).toEqual([["age_statement", { u: SERVER, op: "known", a: { email } }]]);
    expect(await hasAccount(email, database({ known: false }).db)).toBe(false);
    for (const answer of [{}, { known: "true" }, Error("down")])
      await expect(hasAccount(email, database(answer).db)).rejects.toThrow();
  });

  test("the yes is kept under a fingerprint before the code, or nothing goes on", async () => {
    const key = (given: string) => "key of " + given;
    const { db, calls } = database({ saved: true });
    await keepStatement(email, db, key);
    expect(calls).toEqual([["age_statement", { u: SERVER, op: "state", a: { key: "key of " + email } }]]);
    for (const answer of [{}, { saved: "true" }, Error("down")])
      await expect(keepStatement(email, database(answer).db, key)).rejects.toThrow();
  });

  test("after the code only a clear yes from the database lets an account go on", async () => {
    const key = (given: string) => "key of " + given;
    const { db, calls } = database({ settled: true });
    expect(await arrive(id, email, true, db, key)).toBe(true);
    expect(calls).toEqual([["age_statement", { u: SERVER, op: "arrive", a: { id, key: "key of " + email, stated: true } }]]);
    expect(await arrive(id, email, true, database({ settled: false }).db, key)).toBe(false);
    const log = spyOn(console, "warn").mockImplementation(() => {});
    // A failed save is no yes, also when the person said one. It is tried twice and the log names nobody.
    const down = database(Error(email));
    expect(await arrive(id, email, true, down.db, key)).toBe(false);
    expect(down.calls).toHaveLength(2);
    expect(log.mock.calls).toEqual([["age_statement failed"]]);
  });
});

test("the question is answered for the person on the screen only", async () => {
  const access = makeAccess(async () => id);
  for (const op of ["age", "age_confirm", "age_close"]) {
    const { db, calls } = database({ ask: false });
    // Another person signed in beside this screen.
    await expect(access({ u: other, op, input: { id }, db })).rejects.toMatchObject({ code: "stale" });
    await expect(access({ u: id, op, input: {}, db })).rejects.toMatchObject({ code: "stale" });
    expect(calls).toEqual([]);
    expect(await access({ u: id, op, input: { id, age: 40, born: "2000-01-01" }, db })).toEqual({ ask: false });
    expect(calls).toEqual([["age_statement", { u: id, op, a: {} }]]);
  }
  for (const op of ["known", "arrive"])
    await expect(access({ u: id, op, input: { id }, db: database({}).db })).rejects.toMatchObject({ code: "validation" });
});

test("no birth date and no age has a column", () => {
  const sql = readFileSync(join(import.meta.dir, "../../insforge/migrations/20261231211500_age-statement.sql"), "utf8");
  const [, columns] = /create table if not exists public\.age_statements \(([\s\S]*?)\n\);/.exec(sql)!;
  expect([...columns.matchAll(/^\s+(\w+) /gm)].map((m) => m[1])).toEqual(["user_id", "confirmed_at"]);
  const [, signups] = /create table if not exists public\.age_signups \(([\s\S]*?)\n\);/.exec(sql)!;
  expect([...signups.matchAll(/^\s+(\w+) /gm)].map((m) => m[1])).toEqual(["key", "stated_at"]);
});

// The actions need Next's own request, so they run in their own process with a stand-in for it.
test("no code goes to an email without an account unless the statement came with it", async () => {
  if (process.env.TEMPO_AGE_ACTIONS !== "1") {
    const child = Bun.spawn([process.execPath, "test", import.meta.path, "-t", "unless the statement came with it"], {
      env: {
        PATH: process.env.PATH,
        TEMPO_AGE_ACTIONS: "1",
        TEMPO_SURFACE: "invite-beta",
        BETA_ALLOWLIST_EMAILS: "listed@example.invalid",
        NEXT_PUBLIC_DATA_BACKEND: "insforge",
        NEXT_PUBLIC_INSFORGE_URL: "https://insforge.example.invalid",
        NEXT_PUBLIC_INSFORGE_ANON_KEY: crypto.randomUUID(),
        INSFORGE_API_KEY: crypto.randomUUID(),
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const output = await new Response(child.stderr).text();
    if (await child.exited) throw new Error(output);
    expect(output).toContain("0 fail");
    return;
  }
  mock.module("next/headers", () => ({
    cookies: async () => ({ get: () => undefined, set: () => {} }),
    headers: async () => new Headers({ "x-forwarded-for": "192.0.2.1" }),
  }));
  const { requestInsforgeOtp } = await import("../../apps/web/app/sign-in/insforge-actions");
  let known: Response | (() => Response) = Response.json({ known: false });
  let deliveryFails = false;
  const seen: string[] = [];
  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0]) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      seen.push(path);
      if (path.endsWith("/rpc/age_statement")) return typeof known === "function" ? known() : known;
      if (deliveryFails && path.startsWith("/api/auth/")) return Response.json({}, { status: 503 });
      return Response.json(path.includes("/rpc/") ? { ok: true } : { success: true });
    },
    { preconnect: () => {} }
  ) as typeof fetch;
  const sent = () => seen.splice(0).filter((path) => path.startsWith("/api/auth/")).length;

  // Everything but a real true counts as missing. The answer and its time say nothing about the email.
  for (const stated of [undefined, false, "true", 1]) {
    known = () => Response.json({ known: false });
    const start = performance.now();
    expect(await requestInsforgeOtp(email, stated)).toEqual({ status: "requested" });
    expect(performance.now() - start).toBeGreaterThan(1_400);
    expect(sent(), String(stated)).toBe(0);
  }
  known = () => Response.json({ known: true });
  const start = performance.now();
  expect(await requestInsforgeOtp(email, "true")).toEqual({ status: "requested" });
  expect(performance.now() - start).toBeGreaterThan(1_400);
  expect(sent()).toBe(1);
  deliveryFails = true;
  const warning = spyOn(console, "warn").mockImplementation(() => {});
  expect(await requestInsforgeOtp(email)).toEqual({ status: "requested" });
  expect(sent()).toBe(1);
  expect(warning.mock.calls).toEqual([["OTP delivery unavailable"]]);
  deliveryFails = false;
  known = () => Response.json({}, { status: 500 });
  expect(await requestInsforgeOtp(email)).toEqual({ status: "unavailable" });
  expect(sent()).toBe(0);
  // With the statement: first it is kept, then the code goes out. Not kept means no code.
  known = () => Response.json({ saved: true });
  expect(await requestInsforgeOtp(email, true)).toEqual({ status: "requested" });
  expect(seen.slice(-2)).toEqual([expect.stringContaining("/rpc/age_statement"), expect.stringMatching(/^\/api\/auth\//)]);
  expect(sent()).toBe(1);
  for (const answer of [() => Response.json({}, { status: 500 }), () => Response.json({}), () => { throw Error("down"); }]) {
    known = answer;
    expect(await requestInsforgeOtp(email, true)).toEqual({ status: "unavailable" });
    expect(sent()).toBe(0);
  }
}, 30_000);
