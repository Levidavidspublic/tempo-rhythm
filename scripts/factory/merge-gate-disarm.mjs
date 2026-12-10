import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { codeRabbitVerdict } from "./review-verdict.mjs";
import { gh, ghAll, linkedTickets } from "./gh-api.mjs";
import { isMergeGateEntry } from "./merge-gate-checks.mjs";

export function needsDisarm({ mode, event, pull, request, verdict }) {
  if (!request.autoMergeRequest && !request.mergeQueueEntry) return false;
  if (mode === "cleanup") return true;
  if (mode === "review") return verdict === "REJECT" || verdict === "REVOKED";
  if (pull.draft || /REVIEW ONLY|DO NOT MERGE/i.test(pull.title) ||
      pull.labels.some(({ name }) => /^(?:blocked|do-not-merge$|review-only$)/i.test(name))) {
    return true;
  }
  if (event.action === "unlabeled" && ["config", "convex-arch"].includes(event.label?.name)) return true;
  const editedBoundText = event.action === "edited" && (event.changes?.body || event.changes?.title);
  if (editedBoundText && ordinaryTextStillAuthorized({ event, pull, verdict })) return false;
  if (event.action === "synchronize" || editedBoundText) {
    const eventTime = Date.parse(event.pull_request.updated_at);
    const requestPredatesEvent = request.autoMergeRequest &&
      !(Date.parse(request.autoMergeRequest.enabledAt) > eventTime);
    // Queue admission time does not attest to the head or scope previously authorized.
    return Boolean(requestPredatesEvent || request.mergeQueueEntry);
  }
  return false;
}

const query = "query($id:ID!){node(id:$id){... on PullRequest{autoMergeRequest{enabledAt} mergeQueueEntry{id headCommit{oid}}}}}";
const dequeue = "mutation($id:ID!){dequeuePullRequest(input:{id:$id}){mergeQueueEntry{id headCommit{oid}}}}";

export function canDequeueReviewedEntry({ repo, pull, live, entry, currentEntry, verdict }) {
  const head = pull.head.sha;
  return (verdict === "REJECT" || verdict === "REVOKED") &&
    /^[0-9a-f]{40}$/.test(head) && Boolean(pull.node_id) && live?.node_id === pull.node_id &&
    live.state === "open" && live.base.ref === "integration" && live.base.repo?.full_name === repo &&
    live.head.repo?.full_name === repo && live.head.sha === head && Boolean(entry?.id) &&
    currentEntry?.id === entry.id && entry.headCommit?.oid === head && currentEntry.headCommit?.oid === head;
}

function ticketKey(body) {
  return linkedTickets(body).slice().sort((a, b) => a - b).join(",");
}

export function ordinaryTextStillAuthorized({ event, pull, verdict }) {
  if (verdict !== "APPROVE") return false;
  if (!event.changes?.body) return true;
  return ticketKey(event.changes.body.from) === ticketKey(pull.body);
}

export function metadataDecidedWithoutReview({ event, pull, request }) {
  if (!request?.autoMergeRequest && !request?.mergeQueueEntry) return false;
  if (pull?.draft || /REVIEW ONLY|DO NOT MERGE/i.test(pull?.title || "") ||
      pull?.labels?.some(({ name }) => /^(?:blocked|do-not-merge$|review-only$)/i.test(name))) {
    return true;
  }
  if (event?.action === "unlabeled" && ["config", "convex-arch"].includes(event.label?.name)) return true;
  return event?.action === "synchronize";
}

export function reconcileDecision(status, evidence = {}) {
  if (status === 0) return "keep";
  if (status !== 2) return "stop";
  const waitingForReview = evidence.verdict === "WAIT" && /no longer clears/.test(evidence.stderr || "");
  return waitingForReview ? "stop" : "revoke";
}

export function reviewedDequeueReceipt({ removed, remaining, currentEntry, head, verdict }) {
  if (removed?.id !== currentEntry?.id || removed?.headCommit?.oid !== head) return "unconfirmed";
  if (remaining) return "replaced";
  if (verdict !== "REJECT" && verdict !== "REVOKED") return "review-cleared";
  return "ok";
}

function ghCommand(args) {
  return execFileSync("gh", args, { encoding: "utf8", timeout: 30_000 });
}

function requestState(id) {
  const response = JSON.parse(ghCommand(["api", "graphql", "-f", "query=" + query, "-f", "id=" + id]));
  const pr = response.data?.node;
  if (!pr || !Object.hasOwn(pr, "autoMergeRequest") || !Object.hasOwn(pr, "mergeQueueEntry")) {
    throw new Error("Could not verify current merge request and queue state.");
  }
  return pr;
}

async function main() {
  const mode = process.argv[2];
  const repo = process.env.GITHUB_REPOSITORY;
  const number = Number(process.env.PR_NUMBER);
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error("Invalid PR number.");
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const url = "/repos/" + repo + "/pulls/" + number;
  const readCurrent = async () => {
    const pull = await gh(url);
    if (pull.state !== "open" || pull.base.ref !== "integration" ||
        pull.head.repo?.full_name !== repo ||
        (process.env.EXPECTED_HEAD && pull.head.sha !== process.env.EXPECTED_HEAD)) return null;
    return pull;
  };
  const pull = await readCurrent();
  if (!pull) return;
  const request = requestState(pull.node_id);
  if (!request.autoMergeRequest && !request.mergeQueueEntry) return;

  let revoke;
  let verdict;
  if (mode === "reconcile") {
    let stderr = "";
    try {
      execFileSync(process.execPath, [fileURLToPath(new URL("./merge-gate.mjs", import.meta.url)), "merge"], {
        env: { ...process.env, EXPECTED_HEAD: pull.head.sha, USED_FALLBACK: "false" },
        stdio: ["inherit", "inherit", "pipe"],
        encoding: "utf8",
        timeout: 90_000,
      });
      revoke = false;
    } catch (error) {
      stderr = `${error?.stderr || ""}`;
      if (stderr) process.stderr.write(stderr);
      const decision = reconcileDecision(error?.status, {
        stderr,
        verdict: codeRabbitVerdict(await ghAll(url + "/reviews"), pull.head.sha),
      });
      if (decision !== "revoke") throw error;
      revoke = true;
    }
  } else if (mode === "cleanup") {
    revoke = true;
  } else {
    const boundTextEdit = event.action === "edited" && (event.changes?.body || event.changes?.title);
    const reviewDecides = mode === "review" ||
      (boundTextEdit && !metadataDecidedWithoutReview({ event, pull, request }));
    const reviews = reviewDecides ? await ghAll(url + "/reviews") : [];
    verdict = codeRabbitVerdict(reviews, pull.head.sha);
    revoke = needsDisarm({ mode, event, pull, request, verdict });
  }
  if (!revoke) return;
  const live = await readCurrent();
  if (live?.head.sha !== pull.head.sha) return;

  // Jobs using this path serialize against arming. Re-read after disabling because
  // GitHub may already have moved the request into the queue.
  const current = requestState(pull.node_id);
  const requestOnly = { autoMergeRequest: current.autoMergeRequest };
  // A review can be replaced after the first read. Disabling uses the verdict
  // fetched immediately before the mutation, as the dequeue path already does.
  if (mode === "review" && requestOnly.autoMergeRequest) {
    verdict = codeRabbitVerdict(await ghAll(url + "/reviews"), pull.head.sha);
  }
  if (requestOnly.autoMergeRequest &&
      (mode === "reconcile" || needsDisarm({ mode, event, pull: live, request: requestOnly, verdict }))) {
    try {
      ghCommand(["pr", "merge", String(number), "--repo", repo, "--disable-auto"]);
    } catch (error) {
      if (requestState(pull.node_id).autoMergeRequest) throw error;
    }
  }
  const queued = requestState(pull.node_id).mergeQueueEntry;
  if (queued && (mode === "reconcile" ||
      needsDisarm({ mode, event, pull: live, request: { mergeQueueEntry: queued }, verdict }))) {
    if (mode === "review") {
      const currentPull = await readCurrent();
      const currentEntry = requestState(pull.node_id).mergeQueueEntry;
      if (!currentEntry) return;
      const freshVerdict = codeRabbitVerdict(await ghAll(url + "/reviews"), pull.head.sha);
      if (!canDequeueReviewedEntry({ repo, pull, live: currentPull, entry: queued, currentEntry, verdict: freshVerdict })) {
        throw new Error("Queue entry or review for PR #" + number + " changed or could not be verified; no dequeue performed.");
      }
      // GitHub accepts only a PR ID here, so the last read and mutation are not atomic.
      const result = JSON.parse(ghCommand(["api", "graphql", "-f", "query=" + dequeue, "-f", "id=" + pull.node_id]));
      const removed = result.data?.dequeuePullRequest?.mergeQueueEntry;
      const remaining = requestState(pull.node_id).mergeQueueEntry;
      const afterVerdict = codeRabbitVerdict(await ghAll(url + "/reviews"), pull.head.sha);
      const receipt = reviewedDequeueReceipt({
        removed, remaining, currentEntry, head: pull.head.sha, verdict: afterVerdict,
      });
      if (receipt === "replaced") {
        throw new Error("PR #" + number + " still has a queue entry after dequeue; check for concurrent changes.");
      }
      if (receipt !== "ok") {
        throw new Error("GitHub did not confirm removal of the observed queue entry for PR #" + number +
          " under the same adverse review; check for concurrent replacement.");
      }
      console.log("Dequeued PR #" + number + " after a verified review rejection or revocation for " + pull.head.sha + ".");
      return;
    }
    const queuedHead = queued.headCommit?.oid || "unknown";
    throw new Error("Queue entry for PR #" + number + " needs owner reconciliation (queued head: " +
      queuedHead + ", current head: " + live.head.sha + "). The queue writer could not be verified.");
  }
  console.log("Stale auto-merge request cleared for PR #" + number + ".");
}

if (isMergeGateEntry(import.meta.url, process.argv[1])) await main();
