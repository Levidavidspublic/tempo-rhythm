import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Review evidence consumed by the trusted base-branch merge gate.
export function codeRabbitVerdict(reviews, head) {
  const review = reviews.findLast(
    ({ user, commit_id, state }) =>
      user?.login === "coderabbitai[bot]" &&
      commit_id === head &&
      ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(state),
  );
  if (review?.state === "APPROVED") return "APPROVE";
  if (review?.state === "CHANGES_REQUESTED") return "REJECT";
  if (review?.state === "DISMISSED") return "REVOKED";
  return "WAIT";
}

export function parseIndependentReview(output, head, scope) {
  if (!/^[0-9a-f]{40}$/.test(head)) return null;
  let review;
  try {
    review = JSON.parse(output);
  } catch {
    return null;
  }
  const bound = typeof scope === "string";
  if (
    review?.head !== head ||
    !["APPROVE", "REJECT"].includes(review.verdict) ||
    typeof review.reason !== "string" ||
    !review.reason.trim() ||
    review.reason.length > 500 ||
    (bound
      ? typeof review.scope !== "string" || review.scope !== scope || Object.keys(review).length !== 4
      : Object.keys(review).length !== 3)
  ) {
    return null;
  }
  return review;
}

// Three-way classification for the fallback reviewer.
//   NONE    no usable verdict for this head (empty, not JSON, wrong head, no APPROVE/REJECT).
//           The caller retries once, then fails the job WITHOUT calling it a rejection. Never approves.
//   REJECT  the reviewer rejected, or approved without evidence bound to the live scope. Fails closed.
//   APPROVE only a complete, head-bound, scope-bound approval.
export function classifyIndependentReview(output, head, scope) {
  const none = (reason) => ({ state: "NONE", reason });
  if (!/^[0-9a-f]{40}$/.test(head)) return none("Expected head is not a 40-character SHA.");
  let raw;
  try {
    raw = JSON.parse(output);
  } catch {
    return none("The reviewer returned no structured verdict.");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return none("The reviewer verdict is not an object.");
  if (raw.head !== head) return none("The reviewer verdict does not name this head.");
  const reason = typeof raw.reason === "string" && raw.reason.trim() ? raw.reason.slice(0, 500) : "";
  if (raw.verdict === "REJECT") return { state: "REJECT", reason: reason || "The reviewer rejected this head." };
  if (raw.verdict === "APPROVE") {
    const review = parseIndependentReview(output, head, scope);
    if (review) return { state: "APPROVE", reason: review.reason };
    return { state: "REJECT", reason: "Approval is not bound to the live scope evidence." };
  }
  return none("The reviewer verdict is neither APPROVE nor REJECT.");
}

// CLI for merge-gate.yml gate 5b. Reads REVIEW_OUTPUT, EXPECTED_HEAD, LIVE_SCOPE from the environment.
// Writes `state` (APPROVE | REJECT | NONE) and, for APPROVE, `scope_sha256` to GITHUB_OUTPUT.
// Exit 0 for APPROVE and NONE (so the workflow may retry once), exit 1 for REJECT.
// The workflow's last step turns every state except APPROVE into a failed job, so NONE never approves.
function cli() {
  const { REVIEW_OUTPUT, EXPECTED_HEAD, LIVE_SCOPE, GITHUB_STEP_SUMMARY, GITHUB_OUTPUT } = process.env;
  const result = classifyIndependentReview(REVIEW_OUTPUT, EXPECTED_HEAD, LIVE_SCOPE);
  const label = result.state === "NONE" ? "NO VERDICT (wait or retry; not a rejection)" : result.state;
  const escaped = result.reason.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const attempt = process.env.REVIEW_ATTEMPT || "1";
  if (GITHUB_STEP_SUMMARY) {
    appendFileSync(GITHUB_STEP_SUMMARY, `## 5b fallback review (opus, attempt ${attempt}): ${label}\n\n<pre>${escaped}</pre>\n`);
  }
  if (GITHUB_OUTPUT) {
    appendFileSync(GITHUB_OUTPUT, `state=${result.state}\n`);
    if (result.state === "APPROVE") {
      appendFileSync(GITHUB_OUTPUT, `scope_sha256=${createHash("sha256").update(LIVE_SCOPE).digest("hex")}\n`);
    }
  }
  if (result.state === "REJECT") process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === "classify") cli();
