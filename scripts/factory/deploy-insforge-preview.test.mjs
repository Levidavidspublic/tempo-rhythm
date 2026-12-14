import { reconcileHistory } from "./reconcile-insforge-history.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { main } from "./deploy-insforge-preview.mjs";
import { productionBackend } from "./hostinger-release.mjs";

const preview = "https://preview.invalid";
const dir = new URL("../../insforge/", import.meta.url);
const files = (await readdir(new URL("migrations/", dir))).sort();
const history = await Promise.all(files.map(async (file) => {
  const [, version, name] = /^(\d{14})_([a-z0-9-]+)\.sql$/.exec(file);
  const sql = await readFile(new URL("migrations/" + file, dir), "utf8");
  return { version, name, statements: [sql] };
}));

// Isolate both environments. A test failure must never cause real network I/O.
function harness(t, target = "production", durable = true) {
  const cwd = process.cwd();
  const env = process.env;
  t.after(() => {
    process.env = env;
    process.chdir(cwd);
  });
  process.chdir(fileURLToPath(dir));
  process.env = {
    INSFORGE_PREVIEW_ORIGIN: preview,
    INSFORGE_API_BASE_URL: preview,
    INSFORGE_API_KEY: randomUUID(),
    INSFORGE_PRODUCTION_ORIGIN: productionBackend,
    INSFORGE_PRODUCTION_API_KEY: randomUUID(),
  };
  if (target) process.env.INSFORGE_TARGET = target;
  const ledger = [...history];
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(options.method);
    const production = target === "production";
    const key = production ? process.env.INSFORGE_PRODUCTION_API_KEY : process.env.INSFORGE_API_KEY;
    assert.equal(url.origin, production ? productionBackend : preview);
    assert.equal(url.pathname, "/api/database/migrations");
    assert.equal(options.redirect, "error");
    assert.ok(options.headers.Authorization === "Bearer " + key);
    if (options.method === "GET") return Response.json({ migrations: ledger });
    assert.equal(options.method, "POST");
    const { version, name, sql } = JSON.parse(options.body);
    const row = { version, name, statements: [sql] };
    if (durable) ledger.push(row);
    return Response.json(row);
  });
  return { ledger, calls };
}

test("default preview still applies pending SQL with the preview credentials", async (t) => {
  const { ledger, calls } = harness(t, "");
  ledger.pop();
  await main();
  assert.deepEqual(calls, ["GET", "POST"]);
  assert.deepEqual(ledger, history);
});

for (const [label, origin] of [["preview", preview], ["unpinned", "https://other.invalid"],
  ["path", productionBackend + "/other"], ["missing", ""]]) {
  test("reject " + label + " production origin before connecting", async (t) => {
    const { calls } = harness(t);
    process.env.INSFORGE_PRODUCTION_ORIGIN = origin;
    await assert.rejects(main(), /missing or unpinned/);
    assert.deepEqual(calls, []);
  });
}

test("missing production credential never falls back to preview", async (t) => {
  const { calls } = harness(t);
  process.env.INSFORGE_PRODUCTION_API_KEY = " ";
  await assert.rejects(main(), /missing or unpinned/);
  assert.deepEqual(calls, []);
});

test("production defaults to a read-only plan and rejects unknown modes", async (t) => {
  const { ledger, calls } = harness(t);
  ledger.pop();
  await main();
  process.env.INSFORGE_PRODUCTION_MODE = "unrecognized";
  await assert.rejects(main(), /Invalid production mode/);
  process.env.INSFORGE_TARGET = "unrecognized";
  await assert.rejects(main(), /Invalid InsForge target/);
  assert.deepEqual(calls, ["GET"]);
});

test("preview verification never applies pending SQL", async (t) => {
  const { ledger, calls } = harness(t, "verify-preview");
  await main();
  ledger.pop();
  await assert.rejects(main(), /not current/);
  assert.deepEqual(calls, ["GET", "GET"]);
});

test("production rejects older gaps, unknown versions and SQL drift before writing", async (t) => {
  const { ledger, calls } = harness(t);
  process.env.INSFORGE_PRODUCTION_MODE = "apply";
  const first = ledger.shift();
  await assert.rejects(main(), /predates production/);
  ledger.unshift(first);
  ledger.push({ ...first, version: "20990101000000" });
  await assert.rejects(main(), /history/);
  ledger.pop();
  ledger[0] = { ...first, statements: ["SELECT 0"] };
  await assert.rejects(main(), /SQL differs/);
  assert.deepEqual(calls, ["GET", "GET", "GET"]);
});

test("production confirms each commit with a new GET before advancing", async (t) => {
  const { ledger, calls } = harness(t);
  ledger.splice(-2);
  process.env.INSFORGE_PRODUCTION_MODE = "apply";
  await main();
  assert.deepEqual(calls, ["GET", "POST", "GET", "POST", "GET"]);
  assert.deepEqual(ledger, history);
});

test("a successful POST without a durable receipt stops the next migration", async (t) => {
  const { ledger, calls } = harness(t, "production", false);
  ledger.splice(-2);
  process.env.INSFORGE_PRODUCTION_MODE = "apply";
  await assert.rejects(main(), /history after apply/);
  assert.deepEqual(calls, ["GET", "POST", "GET"]);
});

test("unknown and incomplete launch receipts fail closed", () => {
  const fake = { name: "launch-waitlist-signups", statements: ["SELECT 1"] };
  const records = new Map([["20261204100000", fake]]);
  assert.throws(() => reconcileHistory("production", records, []), /historical receipt/);
  records.set("20261204093758", { ...fake, name: "waitlist" });
  assert.throws(() => reconcileHistory("production", records, []), /historical receipt/);
  const ordinary = [{ version: "20261205150000", name: "unchanged", sql: "SELECT 1;" }];
  assert.deepEqual(reconcileHistory("preview", records, ordinary), { files: ordinary, verified: [] });
  assert.deepEqual(reconcileHistory("production", new Map(), ordinary), { files: ordinary, verified: [] });
});

test("an unknown preview waitlist receipt never qualifies for production", () => {
  const applied = new Map([["20261204093744", { name: "waitlist", statements: ["SELECT 1"] }]]);
  assert.throws(() => reconcileHistory("preview", applied, []), /historical receipt/);
});
