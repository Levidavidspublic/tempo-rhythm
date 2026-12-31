// "I am at least 13 years old": the server's side of it, and the question for people who were here before.
// The rules themselves run on a real Postgres: insforge/tests/age_statement.sql.
import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { arrive, hasAccount } from "../../apps/web/lib/access/age";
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

describe("before and after a code", () => {
  test("only a clear yes from the database says that an email has an account", async () => {
    const yes = database({ known: true });
    expect(await hasAccount(email, yes.db)).toBe(true);
    expect(yes.calls).toEqual([["age_statement", { u: SERVER, op: "known", a: { email } }]]);
    expect(await hasAccount(email, database({ known: false }).db)).toBe(false);
    for (const answer of [{}, { known: "true" }, Error("down")])
      await expect(hasAccount(email, database(answer).db)).rejects.toThrow();
  });

  test("the yes is kept, and without one a new account does not go on", async () => {
    const { db, calls } = database({ settled: true });
    expect(await arrive(id, true, db)).toBe(true);
    expect(calls).toEqual([["age_statement", { u: SERVER, op: "arrive", a: { id, stated: true } }]]);
    expect(await arrive(id, false, database({ settled: false }).db)).toBe(false);
    const log = spyOn(console, "warn").mockImplementation(() => {});
    expect(await arrive(id, true, database(Error(email)).db)).toBe(true);
    expect(await arrive(id, false, database(Error(email)).db)).toBe(false);
    expect(log.mock.calls).toEqual([["age_statement failed"], ["age_statement failed"]]);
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
  const [, columns] = /create table public\.age_statements \(([\s\S]*?)\n\);/.exec(sql)!;
  expect([...columns.matchAll(/^\s+(\w+) /gm)].map((m) => m[1])).toEqual(["user_id", "confirmed_at"]);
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
  const seen: string[] = [];
  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0]) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      seen.push(path);
      if (path.endsWith("/rpc/age_statement")) return typeof known === "function" ? known() : known;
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
  known = () => Response.json({}, { status: 500 });
  expect(await requestInsforgeOtp(email)).toEqual({ status: "unavailable" });
  expect(sent()).toBe(0);
  // With the statement nobody asks whether the email is known.
  known = () => { throw Error("not asked"); };
  expect(await requestInsforgeOtp(email, true)).toEqual({ status: "requested" });
  expect(sent()).toBe(1);
}, 30_000);
