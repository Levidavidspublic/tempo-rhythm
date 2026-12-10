// merge-gate: the ordered merge gate (JOB 4, 2026-10-28). Each gate blocks the next.
// Runs from the BASE branch on pull_request_target; never checks out or runs PR code here.
// Usage: node scripts/factory/merge-gate.mjs <scope|checks|coderabbit|merge>
//  1 scope      wait for the required `scope-guard` check; on failure comment on the TICKET (reason + files).
//  2 checks     wait until the latest run of every other check on the head SHA is green.
//               GitHub's filter=latest still returns older runs of the same name. Keep the
//               highest id per name, so an older cancelled or failed run does not fail the
//               gate after a newer success. A newer failure still fails.
//               (Gate 3 google-style was removed on 2026-12-02: Amit, stale Google formatting.)
//  5 coderabbit Explicit current-head CodeRabbit approval; exit 2 = "can't keep up" -> fallback reviewer.
//  6 merge      enable squash auto-merge, ONLY when base is integration. Never main/master.
import { createHash } from "node:crypto";
import { gh, ghAll, repoParts, summary, linkedTickets } from "./gh-api.mjs";
import {
  isCountedCheck,
  latestRunPerName,
  partitionWait,
  REQUIRED_CHECK_NAMES,
  isMergeGateEntry,
} from "./merge-gate-checks.mjs";
import { codeRabbitVerdict } from "./review-verdict.mjs";
import { CONFIG_LABEL, evaluateConfigGuard } from "./config-guard.mjs";
import { evaluateScopeGuard } from "./scope-guard.mjs";

class GateExit extends Error {
  constructor(code) {
    super(`gate exit ${code}`);
    this.code = code;
  }
}

const { owner, repo } = repoParts();
const R = `/repos/${owner}/${repo}`;
const N = Number(process.env.PR_NUMBER);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pr() {
  const pull = await gh(`${R}/pulls/${N}`);
  if (pull.head.sha !== process.env.EXPECTED_HEAD) {
    await summary(["- FAIL: The PR head has changed. Use the run for the new head."]);
    throw new GateExit(1);
  }
  return pull;
}
async function checkRuns(sha) {
  return ghAll(`${R}/commits/${sha}/check-runs?filter=latest`, (j) => j.check_runs);
}
async function waitFor(sha, pick, timeoutMin, requiredNames = []) {
  const end = Date.now() + timeoutMin * 60000;
  for (;;) {
    const runs = latestRunPerName((await checkRuns(sha)).filter(pick));
    const wait = partitionWait(runs, requiredNames);
    if (wait.ready) return runs;
    if (Date.now() > end)
      return { timeout: true, runs, pending: wait.pending, missing: wait.missing };
    await sleep(30000);
  }
}

function waitNames(res) {
  const pending = (res.pending || []).map((c) => c.name);
  const missing = res.missing || [];
  return (
    [...pending, ...missing.map((name) => `${name} (missing)`)].join(", ") || "(none reported)"
  );
}

const okConc = (c) => ["success", "skipped", "neutral"].includes(c.conclusion);

async function scope() {
  const p = await pr();
  const ticket = linkedTickets(p.body)[0];
  const res = await waitFor(p.head.sha, (c) => c.name === "scope-guard", 20, ["scope-guard"]);
  if (res.timeout) {
    await summary([
      "## 1 scope",
      `- FAIL: scope-guard did not finish in 20 min (fail closed): ${waitNames(res)}.`,
    ]);
    throw new GateExit(1);
  }
  const run = res.find((c) => c.name === "scope-guard") || res[0];
  if (!run) {
    await summary(["## 1 scope", `- FAIL: scope-guard did not appear (${waitNames(res)}).`]);
    throw new GateExit(1);
  }
  if (okConc(run)) {
    const isConfig = (p.labels || []).some((label) => label.name === "config");
    if (!ticket && !isConfig) {
      await summary([
        "## 1 scope",
        "- FAIL: scope-guard is green but this PR has no safe `Closes #N` ticket and is not a config PR.",
      ]);
      throw new GateExit(1);
    }
    await summary(["## 1 scope", "- PASS (scope-guard green)"]);
    return;
  }
  const files = (await ghAll(`${R}/pulls/${N}/files`)).map((f) => f.filename);
  const reason = (run.output?.summary || run.output?.title || "see the scope-guard run").slice(
    0,
    3000
  );
  const body = [
    `**Merge gate 1 (scope guard) rejected PR #${N}.** The code may work, but it touches files outside this ticket's SCOPE.`,
    "",
    `Reason: ${reason}`,
    "",
    "Changed files:",
    ...files.map((f) => `- \`${f}\``),
    "",
    `Run: ${run.html_url}`,
  ].join("\n");
  if (ticket) await gh(`${R}/issues/${ticket}/comments`, { method: "POST", body: { body } });
  await gh(`${R}/issues/${N}/comments`, {
    method: "POST",
    body: {
      body: ticket
        ? `Scope guard failed. Reason posted on #${ticket}.`
        : "Scope guard failed: no `Closes #N` ticket link.",
    },
  });
  await summary([
    "## 1 scope",
    `- FAIL: ${reason}`,
    ticket ? `- Commented on ticket #${ticket}` : "- No ticket link",
  ]);
  throw new GateExit(1);
}

async function checks() {
  const p = await pr();
  const res = await waitFor(p.head.sha, isCountedCheck, 60, REQUIRED_CHECK_NAMES);
  if (res.timeout) {
    await summary(["## 2 checks", `- FAIL: still pending after 60 min: ${waitNames(res)}`]);
    throw new GateExit(1);
  }
  const bad = res.filter((c) => !okConc(c));
  await summary([
    "## 2 checks",
    ...res.map((c) => `- ${okConc(c) ? "ok" : "FAIL"} ${c.name}: ${c.conclusion}`),
  ]);
  if (bad.length) throw new GateExit(1);
}

async function coderabbit() {
  const end = Date.now() + Number(process.env.CODERABBIT_WAIT_MIN || 30) * 60000;
  for (;;) {
    const p = await pr();
    const reviews = await ghAll(`${R}/pulls/${N}/reviews`);
    const verdict = codeRabbitVerdict(reviews, p.head.sha);
    if (verdict === "REJECT" || verdict === "REVOKED") {
      await summary(["## 5 coderabbit", "- FAIL: CodeRabbit requested changes or its review was dismissed."]);
      throw new GateExit(1);
    }
    if (verdict === "APPROVE") {
      await summary(["## 5 coderabbit", "- PASS: CodeRabbit approved the head."]);
      return;
    }
    const comments = await ghAll(`${R}/issues/${N}/comments`);
    const commit = await gh(`${R}/commits/${p.head.sha}`);
    const headAt =
      Date.parse(commit.commit?.committer?.date || commit.commit?.author?.date || "") || 0;
    const limited = comments.some((c) => {
      if (c.user?.login !== "coderabbitai[bot]") return false;
      const at = Date.parse(c.updated_at || c.created_at || "") || 0;
      if (at < headAt) return false;
      return /rate[\s-]*limit|review limit|usage limit/i.test(c.body || "");
    });
    if (limited || Date.now() > end) {
      await summary([
        "## 5 coderabbit",
        `- CodeRabbit can't keep up (${limited ? "rate-limited" : "timeout"}): fallback reviewer.`,
      ]);
      throw new GateExit(2);
    }
    await sleep(60000);
  }
}

async function fallbackScope(p, evidence) {
  if (p.state !== "open" || p.draft || p.head.repo?.full_name !== process.env.GITHUB_REPOSITORY) {
    throw new Error("Fallback requires an open, ready same-repo pull request.");
  }
  const tickets = linkedTickets(p.body);
  if (tickets.length > 0) {
    const versions = await Promise.all(tickets.map(async (number) => {
      const ticket = await gh(`${R}/issues/${number}`);
      if (ticket.pull_request || typeof ticket.title !== "string" || typeof ticket.body !== "string") {
        throw new Error(`Could not verify the content of closing ticket #${number}.`);
      }
      const digest = createHash("sha256").update(JSON.stringify([ticket.title, ticket.body])).digest("hex");
      return `#${number} (SHA-256: ${digest})`;
    }));
    return `Review the current-head diff against closing ticket(s) ${versions.join(", ")}. Read each with gh issue view. Reject if the diff exceeds ticket scope or if the evidence is incomplete.`;
  }
  if (!p.labels.some(({ name }) => name === CONFIG_LABEL)) {
    throw new Error("Fallback requires a closing ticket or approved guarded configuration.");
  }
  if (evidence.problems.length || (!evidence.guarded.length && !evidence.ticketFilesOnly)) {
    throw new Error("Configuration or ticket-file scope could not be verified on this head.");
  }
  if (evidence.ticketFilesOnly) {
    return "This config-labeled ticket-writer PR has no closing ticket. The trusted config guard verified that every changed path is under docs/tickets/ or docs/contracts/. Review the exact diff against the ticket-writing scope and reject any drift.";
  }
  if (typeof p.title !== "string") throw new Error("Could not verify the declared configuration purpose.");
  const purpose = createHash("sha256").update(JSON.stringify([p.title, typeof p.body === "string" ? p.body : ""])).digest("hex");
  return `This guarded configuration PR has no closing ticket. The trusted config guard checked the full changed-file list, permitted author and current-head approval. Review the exact diff against the declared configuration purpose (SHA-256: ${purpose}), reject scope drift, and reject any weakening of checks or authority.`;
}

async function fallbackEvidence() {
  const p = await pr();
  const config = linkedTickets(p.body).length ? null : await evaluateConfigGuard(owner, repo, p);
  const evidence = await fallbackScope(p, config);
  const live = await pr();
  if (live.updated_at !== p.updated_at) throw new Error("PR metadata changed while checking review scope.");
  console.log(evidence);
}

async function merge() {
  const p = await pr();
  const ready = ({ base, head, state, draft, labels, title }) =>
    base.ref === "integration" &&
    head.repo?.full_name === process.env.GITHUB_REPOSITORY &&
    state === "open" &&
    draft === false &&
    !/REVIEW ONLY|DO NOT MERGE/i.test(title) &&
    !labels.some(({ name }) => /^(?:blocked|do-not-merge$|review-only$)/i.test(name));
  if (!ready(p)) throw new Error("PR is no longer eligible for auto-merge.");
  const config = await evaluateConfigGuard(owner, repo, p);
  const scope = await evaluateScopeGuard(owner, repo, p);
  if (config.problems.length || scope.problems.length) {
    throw new Error("Current config approval or ticket scope could not be verified.");
  }
  if (process.env.USED_FALLBACK === "true") {
    const liveScope = await fallbackScope(p, config);
    const observed = process.env.OBSERVED_SCOPE_SHA256 || "";
    if (
      liveScope !== process.env.REVIEW_SCOPE ||
      !/^[0-9a-f]{64}$/.test(observed) ||
      createHash("sha256").update(liveScope).digest("hex") !== observed
    ) {
      throw new Error("This fallback verdict no longer covers the current pull request scope.");
    }
  }
  const live = await pr();
  if (!ready(live) || live.updated_at !== p.updated_at) {
    throw new Error("PR metadata changed during authorization checks.");
  }
  const reviews = await ghAll(`${R}/pulls/${N}/reviews`);
  const verdict = codeRabbitVerdict(reviews, live.head.sha);
  if (
    verdict === "REJECT" ||
    verdict === "REVOKED" ||
    (process.env.USED_FALLBACK !== "true" && verdict !== "APPROVE")
  ) {
    throw new Error("CodeRabbit no longer clears this head.");
  }
  await summary(["## 6 merge", "- Current head, scope, configuration, and review verified."]);
}

if (isMergeGateEntry(import.meta.url, process.argv[1])) {
  const cmd = process.argv[2];
  const fns = { scope, checks, coderabbit, fallbackEvidence, merge };
  try {
    if (!fns[cmd]) throw new Error(`unknown gate ${cmd}`);
    await fns[cmd]();
  } catch (e) {
    if (!(e instanceof GateExit)) console.error(e);
    // Exit 2 is an authorization decision. A transport or parse error stays 1 so a
    // caller can leave a request it did not create.
    const denied =
      cmd === "merge" &&
      /no longer eligible|could not be verified|no longer covers|metadata changed|no longer clears|Fallback requires|Could not verify the content/.test(
        e?.message || "",
      );
    process.exitCode = e instanceof GateExit ? e.code : denied ? 2 : 1;
  }
}
