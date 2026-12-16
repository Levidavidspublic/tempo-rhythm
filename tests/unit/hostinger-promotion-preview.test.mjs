import assert from "node:assert/strict";
import test from "node:test";
import { findPreview, servedRevisionMatches } from "../../scripts/factory/hostinger-pr-preview.mjs";
import { origins, verifyRevision } from "../../scripts/factory/hostinger-release.mjs";

const repo = "Levidavidspublic/tempo-rhythm";
const head = "a".repeat(40);
const input = { repo, number: "728", head };
const source = { sha: head, ref: "integration", repo: { full_name: repo } };
const target = { ref: "master", repo: { full_name: repo } };
const pr = { state: "open", head: source, base: target };
const noNotice = async () => [];
const unreachable = () => assert.fail("unexpected preview provider lookup");

test("a matching provider notice still requires a fresh, successful Tempo health response", async () => {
  const origin = "https://fixture.hostingersite.com";
  const valid = { ok: true, service: "tempo-web", revision: head };
  for (const [payload, expected] of [
    [valid, true], [{ ...valid, revision: "b".repeat(40) }, false],
    [{ ...valid, ok: false }, false], [{ ...valid, service: "other" }, false],
  ]) {
    const observed = [];
    const matches = await servedRevisionMatches(origin, head, async (url, init) => {
      observed.push({ url, init });
      return Response.json(payload);
    });
    assert.equal(matches, expected);
    assert.equal(observed[0].url.origin, origin);
    assert.equal(observed[0].url.pathname, "/api/health");
    assert.equal(observed[0].init.redirect, "error");
    assert.equal(observed[0].init.cache, "no-store");
    assert.equal(observed[0].init.headers, undefined);
  }
  assert.equal(await servedRevisionMatches(origin, head, async () => new Response("error", { status: 500 })), false);
  assert.equal(await servedRevisionMatches(origin, head, async () => new Response("invalid JSON")), false);
});

function health(revision) {
  return (kind, origin, sha) => verifyRevision(kind, origin, sha, {
    fetchHealth: async () => Response.json({ ok: true, service: "tempo-web", revision }),
  });
}

test("an integration -> master (older flow) PR proves the pinned stable revision before and after Playwright", async () => {
  const api = async () => pr;
  assert.equal(await findPreview(input, api, unreachable, health(head)), origins.preview);
  const after = { ...input, expectedUrl: origins.preview };
  assert.equal(await findPreview(after, api, unreachable, health(head)), origins.preview);
  assert.equal(await findPreview(input, api, unreachable, health("b".repeat(40))), null);
  await assert.rejects(findPreview(after, api, unreachable, health("b".repeat(40))), /did not prove/);
  await assert.rejects(findPreview({ ...input, expectedUrl: "https://other.invalid" }, api, unreachable, unreachable), /URL changed/);
});

// Since 2026-12-15 the stable site builds `release` (the live site), so only the older
// integration -> master flow uses the stable-revision proof. A release PR uses hostinger[bot]'s
// per-PR preview and never probes the live site.
test("an integration -> release PR uses hostinger[bot]'s per-PR preview, never the stable site", async () => {
  const host = "release-fixture.hostingersite.com";
  const url = "https://" + host;
  const notice = {
    user: { login: "hostinger[bot]", id: 239733708 },
    performed_via_github_app: { id: 2163659 },
    body: "<!-- hostinger-pr-preview -->\n### Hostinger preview\n\n| [" + host + "](" + url + ") | `" +
      head.slice(0, 7) + "` | Dec 16, 2026 10:00 UTC |",
  };
  const releasePr = { ...pr, base: { ...target, ref: "release" } };
  const api = async path => path.includes("/commits/") ? { sha: head } : releasePr;
  const withNotice = async () => [notice];
  // The stable-revision proof (live site) must never run for a release PR.
  assert.equal(await findPreview(input, api, withNotice, unreachable), url);
  assert.equal(await findPreview({ ...input, expectedUrl: url }, api, withNotice, unreachable), url);
  assert.equal(await findPreview(input, api, noNotice, unreachable), null);
  await assert.rejects(findPreview({ ...input, expectedUrl: origins.preview }, api, withNotice, unreachable), /URL changed/);
});

test("feature branches, forks and other targets still require their own preview", async () => {
  for (const other of [
    { ...pr, head: { ...source, ref: "feature" } },
    { ...pr, head: { ...source, repo: { full_name: "fork/tempo-rhythm" } } },
    { ...pr, base: { ...target, ref: "integration" } },
    { ...pr, base: { ...target, ref: "main" } },
    { ...pr, base: { ...target, ref: "release", repo: { full_name: "fork/tempo-rhythm" } } },
    { ...pr, base: { ...target, repo: { full_name: "fork/tempo-rhythm" } } },
  ]) {
    assert.equal(await findPreview(input, async () => other, noNotice, unreachable), null);
  }
  await assert.rejects(findPreview(input, async () => ({ ...pr, head: { ...source, sha: "new" } }), unreachable, unreachable), /head changed/);
});
