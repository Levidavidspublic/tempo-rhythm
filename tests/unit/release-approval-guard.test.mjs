// Release PR waiver (config-guard / scope-guard): integration -> release passes the guards only with a
// `release-approved` label added by Division6066 on the current head commit. Also: CI and Security re-run
// when a PR is retargeted (pull_request `edited`), so a retarget to release gets a full fresh run.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  RELEASE_APPROVAL_LABEL, needsReleaseApproval, releaseApprovalProblems,
} from "../../scripts/factory/gh-api.mjs";
import { judge as configJudge } from "../../scripts/factory/config-guard.mjs";
import { judge as scopeJudge, ticketsToCheck } from "../../scripts/factory/scope-guard.mjs";

const repo = { full_name: "Levidavidspublic/tempo-rhythm" };
const OLD = "a".repeat(40);
const HEAD = "b".repeat(40);
const approvers = ["Division6066"];
const releasePr = (labels = [RELEASE_APPROVAL_LABEL]) => ({
  number: 1, body: "", user: { login: "someone" }, labels: labels.map((name) => ({ name })),
  base: { ref: "release", repo }, head: { ref: "integration", sha: HEAD, repo },
});
const labeled = (login, at) => ({ event: "labeled", label: { name: RELEASE_APPROVAL_LABEL }, actor: { login }, created_at: at });
const run = (sha, at, event = "push") => ({ event, head_sha: sha, created_at: at, head_repository: repo });
// Runs on integration: OLD pushed at 10:00, HEAD pushed at 11:00.
const allRuns = [run(OLD, "2026-12-16T10:00:00Z"), run(HEAD, "2026-12-16T11:00:00Z", "pull_request")];
const runsBefore = async (at) => allRuns.filter((r) => new Date(r.created_at) < new Date(at));

test("only integration -> release needs the owner label (master/main and other PRs unchanged)", () => {
  expect(needsReleaseApproval(releasePr())).toBe(true);
  expect(needsReleaseApproval({ ...releasePr(), base: { ref: "master", repo } })).toBe(false);
  expect(needsReleaseApproval({ ...releasePr(), head: { ref: "feature", sha: HEAD, repo } })).toBe(false);
});

test("label present, added by Division6066 on the current head: approved", async () => {
  const timeline = [labeled("Division6066", "2026-12-16T11:05:00Z")];
  expect(await releaseApprovalProblems({ pr: releasePr(), approvers, timeline, runsBefore })).toEqual([]);
});

test("label stale: added before the latest push to integration", async () => {
  const timeline = [labeled("Division6066", "2026-12-16T10:30:00Z")];
  const problems = await releaseApprovalProblems({ pr: releasePr(), approvers, timeline, runsBefore });
  expect(problems.join(" ")).toContain("head commit changed");
  expect(problems.join(" ")).toContain("remove and re-add");
});

test("label added by someone else: rejected", async () => {
  const timeline = [labeled("Division6066", "2026-12-16T11:01:00Z"), labeled("other-user", "2026-12-16T11:05:00Z")];
  const problems = await releaseApprovalProblems({ pr: releasePr(), approvers, timeline, runsBefore });
  expect(problems.join(" ")).toContain("was added by other-user");
});

test("no label: rejected", async () => {
  const problems = await releaseApprovalProblems({ pr: releasePr([]), approvers, timeline: [], runsBefore });
  expect(problems.join(" ")).toContain(`needs the "${RELEASE_APPROVAL_LABEL}" label`);
});

test("no run before the label: approved commit unknown, fails closed", async () => {
  const timeline = [labeled("Division6066", "2026-12-16T09:00:00Z")];
  const problems = await releaseApprovalProblems({ pr: releasePr(), approvers, timeline, runsBefore });
  expect(problems.join(" ")).toContain("Failing closed");
});

test("the guards' pure judges defer a release PR to the label check instead of waiving it", () => {
  const files = [{ filename: ".github/workflows/ci.yml" }];
  expect(configJudge({ pr: releasePr([]), files }).notes.join(" ")).toContain(RELEASE_APPROVAL_LABEL);
  expect(scopeJudge({ pr: releasePr([]), labels: [], files, commitFiles: [], config: {} }).notes.join(" ")).toContain(RELEASE_APPROVAL_LABEL);
});

test("scope-guard waives the ticket rules on a release PR only (its label check still runs in main)", () => {
  expect(ticketsToCheck(releasePr(), [1, 2])).toEqual([]);
  expect(ticketsToCheck(releasePr([]), [7])).toEqual([]);
  const ticketPr = { ...releasePr(), base: { ref: "integration", repo }, head: { ref: "t/1-x", sha: HEAD, repo } };
  expect(ticketsToCheck(ticketPr, [1, 2])).toEqual([1, 2]);
  expect(ticketsToCheck({ ...releasePr(), base: { ref: "master", repo } }, [1, 2])).toEqual([1, 2]);
});

const prTypes = (file) => {
  const text = readFileSync(new URL(`../../.github/workflows/${file}`, import.meta.url), "utf8");
  const m = text.match(/^ {2}pull_request:\n(?: {4}.*\n)*? {4}types: \[([^\]]*)\]/m);
  if (!m) throw new Error(`${file}: no pull_request types list`);
  return m[1].split(",").map((s) => s.trim());
};

test("CI and Security re-run on a retarget (pull_request edited), like e2e-preview", () => {
  for (const file of ["ci.yml", "security.yml", "e2e-preview.yml"]) expect(prTypes(file)).toContain("edited");
});
