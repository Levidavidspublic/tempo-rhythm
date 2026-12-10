import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { judge } from "./config-guard.mjs";
import { canDequeueReviewedEntry, metadataDecidedWithoutReview, needsDisarm, ordinaryTextStillAuthorized, reconcileDecision, reviewedDequeueReceipt } from "./merge-gate-disarm.mjs";

const head = "a".repeat(40);
const different = "b".repeat(40);
const pr = {
  number: 1,
  state: "open",
  draft: false,
  title: "Bind review to the head",
  body: "",
  changed_files: 1,
  user: { login: "Division6066" },
  labels: [{ name: "config" }],
  head: { sha: head, ref: "test", repo: { full_name: "owner/repo" } },
  base: { ref: "integration" },
};
let pull = pr;
let approved = head;
let approver = "Division6066";
let files = [{ filename: ".github/workflows/merge-gate.yml" }];
let reviews = [];
let ticket = { title: "Initial title", body: "---\ntype: data\nscope: src\n---\nInitial ticket body." };
const server = createServer((req, res) => {
  assert.equal(req.method, "GET");
  const path = new URL(req.url, "http://localhost").pathname;
  const data = {
    "/repos/owner/repo/pulls/1": pull,
    "/repos/owner/repo/pulls/1/files": files,
    "/repos/owner/repo/pulls/1/commits": [],
    "/repos/owner/repo/pulls/1/reviews": reviews,
    "/repos/owner/repo/issues/123": ticket,
    "/repos/owner/repo/issues/1/timeline": [
      { event: "labeled", label: { name: "config" }, actor: { login: approver }, created_at: "2026-12-06T10:00:00Z" },
    ],
    "/repos/owner/repo/actions/runs": { workflow_runs: [
      { event: "pull_request", head_sha: approved, head_repository: {full_name:"owner/repo"}, created_at: "2026-12-06T09:00:00Z" },
    ] },
  };
  res.end(JSON.stringify(data[path]));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
async function call(command = "fallbackEvidence", env = {}) {
  const script = fileURLToPath(new URL("./merge-gate.mjs", import.meta.url));
  const proc = spawn(process.execPath, [script, command], {
    env: {
      ...process.env,
      GH_TOKEN: "",
      GITHUB_TOKEN: "",
      GITHUB_API_URL: "http://127.0.0.1:" + server.address().port,
      GITHUB_REPOSITORY: "owner/repo",
      EXPECTED_HEAD: head,
      PR_NUMBER: "1",
      ...env,
    },
  });
  let stdout = "";
  proc.stdout.on("data", (data) => { stdout += data; });
  const [status] = await once(proc, "close");
  return { status, stdout };
}
try {
  let result = await call();
  assert.equal(result.status, 0);
  assert.match(result.stdout, /guarded configuration PR has no closing ticket/);

  approved = different;
  assert.equal((await call()).status, 1);
  approved = head;
  approver = "cursor[bot]";
  assert.equal((await call()).status, 1);
  approver = "Division6066";
  files = [];
  assert.equal((await call()).status, 1);
  files = [{ filename: "src/ordinary-file.ts" }];
  assert.equal((await call()).status, 1);

  pull = { ...pr, labels: [] };
  assert.equal((await call()).status, 1);
  pull = { ...pull, body: "Closes #123" };
  result = await call();
  assert.equal(result.status, 0);
  assert.match(result.stdout, /closing ticket\(s\) #123/);
  pull = { ...pull, head: { ...pr.head, sha: different } };
  assert.equal((await call()).status, 1);
  pull = { ...pull, head: { ...pr.head, repo: { full_name: "fork/repo" } } };
  assert.equal((await call()).status, 1);
  pull = { ...pr, user: { login: "ticket-writer[bot]" }, changed_files: 2 };
  const tickets = [
    { filename: "docs/tickets/07/07-01.md" },
    { filename: "docs/contracts/07.md" },
  ];
  files = tickets;
  result = await call();
  assert.equal(result.status, 0);
  assert.match(result.stdout, /config-labeled ticket-writer PR/);

  files = [tickets[0], { filename: "docs/ordinary.md" }];
  assert.equal((await call()).status, 1);
  files = [tickets[0], { ...tickets[1], previous_filename: "src/ordinary.ts" }];
  assert.equal((await call()).status, 1);
  files = [tickets[0]];
  assert.equal((await call()).status, 1);
  files = tickets;
  pull = { ...pull, labels: [] };
  assert.equal((await call()).status, 1);

  for (const filename of [
    ".coderabbit.yaml", ".coderabbit.yml", ".coderabbit.config.ts", ".coderabbit/checks/example.md",
  ]) {
    const files = [{ filename }];
    const ticket = { ...pr, body: "Closes #123", labels: [] };
    assert.ok(judge({ pr: ticket, files }).problems.length > 0, filename);
    assert.deepEqual(judge({ pr, files }).guarded, [filename]);
  }
  pull = pr;
  files = [{ filename: ".github/workflows/merge-gate.yml" }];
  const reviewScope = (await call()).stdout.trim();
  assert.match(reviewScope, /guarded configuration/);
  assert.match(reviewScope, /declared configuration purpose \(SHA-256: [a-f0-9]{64}\)/);
  pull = { ...pr, body: "A different declared purpose." };
  assert.notEqual((await call()).stdout.trim(), reviewScope);
  pull = { ...pr, title: "A different declared purpose" };
  assert.notEqual((await call()).stdout.trim(), reviewScope);
  pull = pr;
  const observed = (scope) => createHash("sha256").update(scope).digest("hex");
  const fallback = { USED_FALLBACK: "true", REVIEW_SCOPE: reviewScope, OBSERVED_SCOPE_SHA256: observed(reviewScope) };
  assert.equal((await call("merge", fallback)).status, 0);
  pull = { ...pr, body: "A different declared purpose." };
  assert.equal((await call("merge", fallback)).status, 2);
  pull = pr;
  assert.equal((await call("merge", { ...fallback, REVIEW_SCOPE: "stale scope" })).status, 2);
  assert.equal((await call("merge", { ...fallback, OBSERVED_SCOPE_SHA256: observed("other ticket text") })).status, 2);
  pull = { ...pr, labels: [] };
  assert.equal((await call("merge", fallback)).status, 2);
  pull = pr;
  approved = different;
  assert.equal((await call("merge", fallback)).status, 2);
  approved = head;
  assert.equal((await call("merge")).status, 2);
  for (const state of ["CHANGES_REQUESTED", "DISMISSED"]) {
    reviews = [{ commit_id: head, state, user: { login: "coderabbitai[bot]" } }];
    assert.equal((await call("merge", fallback)).status, 2);
  }
  reviews = [{ commit_id: head, state: "APPROVED", user: { login: "coderabbitai[bot]" } }];
  assert.equal((await call("merge")).status, 0);
  reviews[0].commit_id = different;
  assert.equal((await call("merge")).status, 2);
  reviews = [];
  pull = { ...pr, body: "Closes #123", labels: [] };
  files = [{ filename: "src/ordinary-file.ts" }];
  const ticketScope = (await call()).stdout.trim();
  assert.match(ticketScope, /#123 \(SHA-256: [a-f0-9]{64}\)/);
  const ticketFallback = { USED_FALLBACK: "true", REVIEW_SCOPE: ticketScope, OBSERVED_SCOPE_SHA256: observed(ticketScope) };
  assert.equal((await call("merge", ticketFallback)).status, 0);
  ticket = { ...ticket, body: ticket.body.replace("Initial ticket body.", "Updated ticket body.") };
  assert.equal((await call("merge", ticketFallback)).status, 2);
  pull = pr;

  const request = { autoMergeRequest: { enabledAt: "2026-12-06T08:00:00Z" } };
  const queued = { mergeQueueEntry: { headCommit: { oid: different }, enqueuedAt: "2026-12-06T08:02:00Z" } };
  const sync = { action: "synchronize", pull_request: { updated_at: "2026-12-06T08:03:00Z" } };
  assert.equal(needsDisarm({ mode: "metadata", event: sync, pull, request }), true);
  assert.equal(needsDisarm({ mode: "metadata", event: sync, pull, request: queued }), true);
  sync.pull_request.updated_at = "2026-12-06T08:01:00Z";
  assert.equal(needsDisarm({ mode: "metadata", event: sync, pull, request: queued }), true);
  queued.mergeQueueEntry.headCommit.oid = head;
  assert.equal(needsDisarm({ mode: "metadata", event: sync, pull, request: queued }), true);
  const unlabeled = { action: "unlabeled", label: { name: "config" } };
  assert.equal(needsDisarm({ mode: "metadata", event: unlabeled, pull, request: queued }), true);
  const edited = { action: "edited", changes: { body: { from: "old scope" } }, pull_request: { updated_at: "2026-12-06T08:01:00Z" } };
  assert.equal(needsDisarm({ mode: "metadata", event: edited, pull, request }), true);
  assert.equal(needsDisarm({ mode: "metadata", event: edited, pull, request: queued }), true);
  const rearmed = { autoMergeRequest: { enabledAt: "2026-12-06T08:02:00Z" } };
  assert.equal(needsDisarm({ mode: "metadata", event: edited, pull, request: rearmed }), false);
  const retitled = { action: "edited", changes: { title: { from: "old title" } }, pull_request: { updated_at: "2026-12-06T08:01:00Z" } };
  assert.equal(needsDisarm({ mode: "metadata", event: retitled, pull, request }), true);
  assert.equal(needsDisarm({ mode: "metadata", event: retitled, pull, request: queued }), true);
  assert.equal(needsDisarm({ mode: "metadata", event: retitled, pull, request: rearmed }), false);
  const approvedEdit = { event: retitled, pull, verdict: "APPROVE" };
  assert.equal(ordinaryTextStillAuthorized(approvedEdit), true);
  assert.equal(needsDisarm({ mode: "metadata", ...approvedEdit, request }), false);
  assert.equal(needsDisarm({ mode: "metadata", ...approvedEdit, request: queued }), false);
  const sameTickets = { ...pull, body: "Closes #12 and fixes #4" };
  const reordered = { action: "edited", changes: { body: { from: "Fixes #4. Closes #12." } }, pull_request: { updated_at: "2026-12-06T08:01:00Z" } };
  assert.equal(needsDisarm({ mode: "metadata", event: reordered, pull: sameTickets, request, verdict: "APPROVE" }), false);
  const relinked = { action: "edited", changes: { body: { from: "Closes #12" } }, pull_request: { updated_at: "2026-12-06T08:01:00Z" } };
  assert.equal(needsDisarm({ mode: "metadata", event: relinked, pull: { ...pull, body: "Closes #13" }, request, verdict: "APPROVE" }), true);
  assert.equal(needsDisarm({ mode: "metadata", event: retitled, pull: { ...pull, title: "REVIEW ONLY" }, request, verdict: "APPROVE" }), true);
  assert.equal(ordinaryTextStillAuthorized({ event: retitled, pull, verdict: "WAIT" }), false);
  for (const verdict of ["REJECT", "REVOKED"]) {
    assert.equal(needsDisarm({ mode: "review", pull, request: queued, verdict }), true);
  }
  assert.equal(needsDisarm({ mode: "review", pull, request, verdict: "APPROVE" }), false);
  assert.equal(needsDisarm({ mode: "review", pull, request: {}, verdict: "REVOKED" }), false);
  const repo = "org/repo";
  const reviewed = { ...pr, node_id: "PR_1", state: "open", base: { ref: "integration", repo: { full_name: repo } }, head: { sha: head, repo: { full_name: repo } } };
  const entry = { id: "QUEUE_1", headCommit: { oid: head } };
  const candidate = { repo, pull: reviewed, live: reviewed, entry, currentEntry: entry, verdict: "REJECT" };
  assert.equal(canDequeueReviewedEntry(candidate), true);
  assert.equal(canDequeueReviewedEntry({ ...candidate, verdict: "REVOKED" }), true);
  for (const verdict of ["APPROVE", "WAIT", undefined]) {
    assert.equal(canDequeueReviewedEntry({ ...candidate, verdict }), false);
  }
  for (const live of [null, { ...reviewed, node_id: "PR_2" }, { ...reviewed, state: "closed" },
    { ...reviewed, base: { ...reviewed.base, ref: "master" } },
    { ...reviewed, head: { ...reviewed.head, sha: different } },
    { ...reviewed, head: { ...reviewed.head, repo: { full_name: "fork/repo" } } }]) {
    assert.equal(canDequeueReviewedEntry({ ...candidate, live }), false);
  }
  for (const currentEntry of [null, { ...entry, id: "QUEUE_2" }, { ...entry, headCommit: { oid: different } }]) {
    assert.equal(canDequeueReviewedEntry({ ...candidate, currentEntry }), false);
  }
  const receipt = { removed: entry, remaining: null, currentEntry: entry, head, verdict: "REJECT" };
  assert.equal(reviewedDequeueReceipt(receipt), "ok");
  assert.equal(reviewedDequeueReceipt({ ...receipt, verdict: "REVOKED" }), "ok");
  assert.equal(reviewedDequeueReceipt({ ...receipt, verdict: "APPROVE" }), "review-cleared");
  assert.equal(reviewedDequeueReceipt({ ...receipt, remaining: entry }), "replaced");
  assert.equal(reviewedDequeueReceipt({ ...receipt, removed: { ...entry, id: "QUEUE_2" } }), "unconfirmed");
  assert.equal(reconcileDecision(0), "keep");
  assert.equal(reconcileDecision(2), "revoke");
  assert.equal(reconcileDecision(2, { verdict: "REJECT", stderr: "CodeRabbit no longer clears this head." }), "revoke");
  assert.equal(reconcileDecision(2, { verdict: "WAIT", stderr: "Error: CodeRabbit no longer clears this head." }), "stop");
  assert.equal(reconcileDecision(2, { verdict: "WAIT", stderr: "Error: PR is no longer eligible for auto-merge." }), "revoke");
  assert.equal(reconcileDecision(1), "stop");
  assert.equal(reconcileDecision(undefined), "stop");
  const textEdit = { event: retitled, pull, request };
  assert.equal(metadataDecidedWithoutReview(textEdit), false);
  assert.equal(metadataDecidedWithoutReview({ ...textEdit, pull: { ...pull, title: "REVIEW ONLY" } }), true);
  assert.equal(metadataDecidedWithoutReview({ event: sync, pull, request }), true);
  const disarmSource = readFileSync(new URL("./merge-gate-disarm.mjs", import.meta.url), "utf8");
  const dequeueCall = disarmSource.indexOf('"query=" + dequeue');
  const entryRead = disarmSource.lastIndexOf("mergeQueueEntry", dequeueCall);
  const verdictBefore = disarmSource.lastIndexOf("codeRabbitVerdict", dequeueCall);
  const verdictAfter = disarmSource.indexOf("codeRabbitVerdict", dequeueCall);
  const successLog = disarmSource.indexOf("Dequeued PR #");
  assert.ok(entryRead > 0 && verdictBefore > entryRead && verdictBefore < dequeueCall);
  assert.ok(verdictAfter > dequeueCall && verdictAfter < successLog);
  const requestOnlyAt = disarmSource.indexOf("const requestOnly");
  const disableAt = disarmSource.indexOf('"--disable-auto"');
  const freshVerdictAt = disarmSource.lastIndexOf("codeRabbitVerdict", disableAt);
  assert.ok(requestOnlyAt > 0 && freshVerdictAt > requestOnlyAt && freshVerdictAt < disableAt);
  const revokeAt = disarmSource.indexOf("revoke = needsDisarm");
  const verdictForEdit = disarmSource.lastIndexOf("codeRabbitVerdict", revokeAt);
  const cleanupAt = disarmSource.indexOf('} else if (mode === "cleanup")');
  const reviewFetchAt = disarmSource.indexOf("reviewDecides ? await ghAll");
  assert.ok(revokeAt > 0 && disarmSource.slice(0, revokeAt).includes("boundTextEdit"));
  assert.ok(verdictForEdit > 0 && verdictForEdit < revokeAt);
  assert.ok(cleanupAt > 0 && reviewFetchAt > cleanupAt);
  const arm = readFileSync(new URL("../../.github/workflows/merge-gate.yml", import.meta.url), "utf8");
  const armStep = arm.slice(arm.indexOf("name: Arm auto-merge"));
  const asked = armStep.indexOf('gh pr merge "$PR_NUMBER"');
  const firstCleanup = armStep.indexOf("merge-gate-disarm.mjs cleanup");
  const secondCleanup = armStep.indexOf("merge-gate-disarm.mjs cleanup", firstCleanup + 1);
  assert.ok(firstCleanup > 0 && firstCleanup < asked);
  assert.ok(secondCleanup > asked);
  assert.equal(armStep.indexOf("merge-gate-disarm.mjs cleanup", secondCleanup + 1), -1);
  assert.ok(armStep.indexOf('[ "$rc" = 2 ]') < asked);
  const postArm = armStep.slice(asked);
  const createdHere = postArm.indexOf('[ -z "$before" ]');
  const changedAfter = postArm.indexOf('"$after" != "$before"');
  assert.ok(createdHere > 0 && changedAfter > createdHere);
  const disarmWorkflow = readFileSync(new URL("../../.github/workflows/merge-gate-disarm.yml", import.meta.url), "utf8");
  assert.equal(disarmWorkflow.includes("pull_requests[0].head.sha"), false);
  assert.ok(disarmWorkflow.includes(".workflow_run.pull_requests"));
  assert.ok(disarmWorkflow.includes("head_branch"));
  assert.equal(armStep.indexOf("dequeuePullRequest"), -1);
  assert.equal(arm.indexOf("Bash(node:*)"), -1);
  assert.ok(arm.includes("Bash(node scripts/factory/hash-ticket.mjs:*)"));
  console.log("PASS fallback, live merge authorization, revocation, and guarded policy regression cases.");
} finally {
  server.close();
}
