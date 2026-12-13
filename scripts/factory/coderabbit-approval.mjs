import { gh, ghAll, repoParts, summary } from "./gh-api.mjs";

export function reviewDecision(reviews, sha, committedAt) {
  if (reviews.length >= 3000) return "incomplete";
  const latest = reviews.filter((review) => review.user?.login === "coderabbitai[bot]").at(-1);
  if (!latest || latest.commit_id !== sha) return "waiting";
  if (
    latest.state === "APPROVED" &&
    latest.user.type === "Bot" &&
    Date.parse(latest.submitted_at) >= Date.parse(committedAt)
  ) {
    return "approved";
  }
  return "blocked";
}

// Run before BOTH the existing review step and the merge step. In particular,
// never return the legacy exit status 2 that requests a fallback reviewer.
export async function requireApproval(command) {
  const { owner, repo } = repoParts();
  const number = Number(process.env.PR_NUMBER);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error("Missing PR number");
  const root = "/repos/" + owner + "/" + repo;
  const path = root + "/pulls/" + number;
  const initial = await gh(path);
  const sha = initial.head.sha;
  const commit = await gh(root + "/commits/" + sha);
  const deadline = Date.now() + 30 * 60_000;
  for (;;) {
    const reviews = await ghAll(path + "/reviews");
    const result = reviewDecision(reviews, sha, commit.commit.committer.date);
    const current = await gh(path);
    if (current.head.sha !== sha || current.state !== "open" || current.base.ref !== "integration") {
      throw new Error("PR changed while verifying approval");
    }
    if (result === "approved") {
      await summary(["CodeRabbit APPROVED on " + sha]);
      return;
    }
    if (command !== "coderabbit" || result !== "waiting" || Date.now() >= deadline) {
      throw new Error("Latest CodeRabbit approval required on " + sha);
    }
    await new Promise((resolve) => setTimeout(resolve, 60_000));
  }
}
