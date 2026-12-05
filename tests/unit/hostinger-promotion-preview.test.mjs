import assert from "node:assert/strict";
import test from "node:test";
import { findPreview } from "../../scripts/factory/hostinger-pr-preview.mjs";
import { origins, verifyRevision } from "../../scripts/factory/hostinger-release.mjs";

const repo = "Levidavidspublic/tempo-rhythm";
const head = "a".repeat(40);
const input = { repo, number: "728", head };
const source = { sha: head, ref: "integration", repo: { full_name: repo } };
const target = { ref: "master", repo: { full_name: repo } };
const pr = { state: "open", head: source, base: target };
const noNotice = async () => [];
const unreachable = () => assert.fail("unexpected preview provider lookup");

function health(revision) {
  return (kind, origin, sha) => verifyRevision(kind, origin, sha, {
    fetchHealth: async () => Response.json({ ok: true, service: "tempo-web", revision }),
  });
}

test("release PR proves the pinned stable revision before and after Playwright", async () => {
  const api = async () => pr;
  assert.equal(await findPreview(input, api, unreachable, health(head)), origins.preview);
  const after = { ...input, expectedUrl: origins.preview };
  assert.equal(await findPreview(after, api, unreachable, health(head)), origins.preview);
  assert.equal(await findPreview(input, api, unreachable, health("b".repeat(40))), null);
  await assert.rejects(findPreview(after, api, unreachable, health("b".repeat(40))), /did not prove/);
  await assert.rejects(findPreview({ ...input, expectedUrl: "https://other.invalid" }, api, unreachable, unreachable), /URL changed/);
});

test("feature branches, forks and other targets still require their own preview", async () => {
  for (const other of [
    { ...pr, head: { ...source, ref: "feature" } },
    { ...pr, head: { ...source, repo: { full_name: "fork/tempo-rhythm" } } },
    { ...pr, base: { ...target, ref: "integration" } },
    { ...pr, base: { ...target, repo: { full_name: "fork/tempo-rhythm" } } },
  ]) {
    assert.equal(await findPreview(input, async () => other, noNotice, unreachable), null);
  }
  await assert.rejects(findPreview(input, async () => ({ ...pr, head: { ...source, sha: "new" } }), unreachable, unreachable), /head changed/);
});
