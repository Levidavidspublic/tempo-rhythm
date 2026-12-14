import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { origins, productionBackend, verifyProductionBackend, verifyRecoveryTarget, verifyRevision } from "../../scripts/factory/hostinger-release.mjs";
import { releaseHeld } from "../../scripts/factory/release-gate.mjs";

const sha = "a".repeat(40);
const expected = { ok: true, service: "tempo-web", revision: sha };
const response = (data, status = 200) => Response.json(data, { status });

test("the release workflow preserves explicit owner holds and review-only PRs", () => {
  assert.equal(releaseHeld({ title: "Release", labels: [{ name: "blocked:amit" }] }), true);
  assert.equal(releaseHeld({ title: "Review only", labels: [] }), true);
  assert.equal(releaseHeld({ title: "Release", labels: [{ name: "release" }] }), false);
});

test("only the complete revision on the pinned site proves the release", async () => {
  await verifyRevision("preview", origins.preview, sha, {
    fetchHealth(url, options) {
      assert.equal(url.origin, origins.preview);
      assert.equal(options.redirect, "error");
      return response(expected);
    },
  });
  for (const bad of [{ ...expected, revision: sha.slice(0, 7) }, { ...expected, service: "other" },
    { ...expected, ok: false }, { ok: true, service: "tempo-web", commit: sha }]) {
    await assert.rejects(verifyRevision("preview", origins.preview, sha, { fetchHealth: () => response(bad) }));
  }
  await assert.rejects(verifyRevision("preview", origins.production, sha));
  await assert.rejects(verifyRevision("production", origins.production, sha.slice(0, 7)));
});

test("waits for a matching rollout and rejects after-release drift", async () => {
  let attempts = 0;
  const options = {
    attempts: 2, pause: async () => {},
    fetchHealth: () => ++attempts === 1 ? response({}, 503) : response(expected),
  };
  await verifyRevision("production", origins.production, sha, options);
  assert.equal(attempts, 2);
  await assert.rejects(verifyRevision("production", origins.production, sha, {
    fetchHealth: () => response({ ...expected, revision: "b".repeat(40) }),
  }));
});

test("backend readiness verifies SQL content and active approvals before promotion", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tempo-release-ledger-"));
  const version = "20261205150000";
  await writeFile(join(directory, `${version}_fixture.sql`), "SELECT 1;\n");
  let statement = "SELECT 1";
  let count = 2;
  const config = {
    origin: "https://2idj6qn3.eu-central.insforge.app", key: "fixture", migrationsDirectory: directory,
    fetchApi(url, options) {
      assert.equal(options.redirect, "error");
      if (url.pathname === "/api/database/migrations") {
        assert.equal(options.method, "GET");
        return response({ migrations: [{ version, name: "fixture", statements: [statement] }] });
      }
      assert.equal(url.pathname, "/api/database/advance/rawsql");
      assert.match(JSON.parse(options.body).query, /^SELECT count\(\*\)/);
      return response({ rows: [{ approved: count }] });
    },
  };
  assert.deepEqual(await verifyProductionBackend(config), { migrations: 1, approved: 2 });
  count = 1;
  await assert.rejects(verifyProductionBackend(config), /at least two/);
  statement = "SELECT 2";
  await assert.rejects(verifyProductionBackend(config), /content differs/);
  await assert.rejects(verifyProductionBackend({ ...config, origin: origins.preview }), /unpinned/);
});

test("first cutover requires matching public revision and prior successful deployment", async () => {
  const options = { provider: "legacy-vercel-cutover", buildId: "42", sha };
  const checks = {
    fetchHealth: () => response({ ok: true, service: "tempo-web", commit: sha.slice(0, 7) }),
    resolveCommit: () => sha,
    readDeployment: () => ({ sha, environment: "Production", state: "success" }),
  };
  await verifyRecoveryTarget(options, checks);
  await assert.rejects(verifyRecoveryTarget(options, { ...checks, readDeployment: () => ({ sha, environment: "Preview", state: "success" }) }));
  await assert.rejects(verifyRecoveryTarget(options, { ...checks, resolveCommit: () => "b".repeat(40) }));
});

test("Hostinger recovery verifies provider receipt before accepting the serving revision", async () => {
  const options = { provider: "hostinger", buildId: "880a9fed-8be7-496a-b813-817718fc6110", sha, hostingUser: "fixture", hostingToken: "fixture" };
  let buildState = "completed";
  const checks = { fetchHealth(url) {
    if (new URL(url).hostname === "developers.hostinger.com") return response({ uuid: options.buildId, state: buildState,
      options: { source_options: { owner: "Levidavidspublic", repository: "tempo-rhythm", commit: { hash: sha } } } });
    return response(expected);
  } };
  await verifyRecoveryTarget(options, checks);
  buildState = "failed";
  await assert.rejects(verifyRecoveryTarget(options, checks), /did not confirm/);
});

test("release refuses ambiguous launch history before querying accounts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tempo-verify-history-"));
  const version = "20261205150000";
  await writeFile(join(directory, version + "_fixture.sql"), "SELECT 1;\n");
  const source = { version, name: "fixture", statements: ["SELECT 1"] };
  let accountRequests = 0;
  const check = (migrations) => verifyProductionBackend({
    origin: productionBackend, key: "fixture", migrationsDirectory: directory,
    fetchApi(url) {
      if (url.pathname !== "/api/database/migrations") accountRequests++;
      return response({ migrations });
    },
  });
  await assert.rejects(check([source, source]), /Duplicate production migration/);
  await assert.rejects(check([{ ...source, statements: [null] }]), /Invalid production migration receipt/);
  await assert.rejects(check([{ ...source, version: "20261212090000" }]), /unexpected migration history/);
  await assert.rejects(check([source, { ...source, version: "20261204093758", name: "waitlist" }]),
    /historical receipt/);
  await assert.rejects(check([source, { ...source, version: "20261204100000" }]), /historical receipt/);
  assert.equal(accountRequests, 0);
});
