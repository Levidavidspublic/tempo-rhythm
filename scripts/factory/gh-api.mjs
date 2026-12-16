// Tiny GitHub REST helper for factory scripts. No dependencies (Node 20+ fetch).
// Token comes from GH_TOKEN (the workflow's github.token). Never logs it.
const API = process.env.GITHUB_API_URL || "https://api.github.com";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";

export async function gh(path, { method = "GET", body, allow404 = false } = {}) {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (allow404 && res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub API ${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// Follows page=N until a page comes back short. pick(json) returns the array.
export async function ghAll(path, pick = (j) => j, max = 3000) {
  const out = [];
  for (let page = 1; out.length < max; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const items = pick(await gh(`${path}${sep}per_page=100&page=${page}`));
    out.push(...items);
    if (items.length < 100) break;
  }
  return out;
}

export function repoParts() {
  const [owner, repo] = (process.env.GITHUB_REPOSITORY || "").split("/");
  if (!owner || !repo) throw new Error("GITHUB_REPOSITORY is not set");
  return { owner, repo };
}

export async function summary(lines) {
  const text = lines.join("\n") + "\n";
  process.stdout.write(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFile } = await import("node:fs/promises");
    await appendFile(process.env.GITHUB_STEP_SUMMARY, text);
  }
}

// "Closes #12", "fixes #3", "Resolved: #7" ... same-repo references only.
export function linkedTickets(body) {
  const re = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b\s*:?\s+#(\d+)\b/gi;
  const numbers = [...(body || "").matchAll(re)].map((m) => Number(m[1]));
  return [...new Set(numbers.filter((n) => Number.isSafeInteger(n) && n > 0))];
}

// Promotion PR = Amit's integration -> live-branch PR. The live branch is `release` (docs/RELEASE.md);
// master/main stay listed for the older promotion flow.
export function isPromotion(pr) {
  return (
    ["release", "master", "main"].includes(pr.base.ref) &&
    pr.head.ref === "integration" &&
    pr.head.repo &&
    pr.head.repo.full_name === pr.base.repo.full_name
  );
}

// Owner approval label for a release PR (integration -> release). config-guard and scope-guard waive
// their normal rules for a release PR only while this label is on it, was last added by an approver
// account, and was added on the current head commit. Any later push (integration moving) makes it stale:
// the approver removes and re-adds it. Not `release`: that label marks the older flow's automated
// Release PR (release-gate.mjs), so automation adds it and it cannot stand for an owner decision.
export const RELEASE_APPROVAL_LABEL = "release-approved";

export function needsReleaseApproval(pr) {
  return isPromotion(pr) && pr.base.ref === "release";
}

// A label approves exactly the head commit it was added on = the head of the newest pull_request/push
// run on the PR's branch created before the label was added. Pure: timeline = the PR's issue timeline,
// runsBefore(iso) = those runs created before iso (any order). Returns problems (empty = approved).
export async function labelHeadProblems({ pr, label, approvers, timeline, runsBefore }) {
  const evts = timeline.filter((e) => e.event === "labeled" && e.label && e.label.name === label);
  const evt = evts[evts.length - 1];
  const who = evt && evt.actor ? evt.actor.login : null;
  if (!who) return [`Could not find who added "${label}".`];
  if (!approvers.includes(who)) return [`"${label}" was added by ${who}; it must be added by ${approvers.join(" or ")}.`];
  const at = new Date(evt.created_at).toISOString();
  const runs = await runsBefore(at);
  const mine = runs.filter((r) => ["pull_request", "push"].includes(r.event) && r.head_repository && r.head_repository.full_name === pr.head.repo.full_name)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const approved = mine.length ? mine[0].head_sha : null;
  const problems = [];
  if (!approved) problems.push(`No CI run on this branch before "${label}" was added, so the approved commit is unknown. Failing closed.`);
  else if (approved !== pr.head.sha) problems.push(`The head commit changed after "${label}" was added (approved ${approved.slice(0, 7)}, head now ${pr.head.sha.slice(0, 7)}).`);
  if (problems.length) problems.push(`${approvers.join(" or ")} must remove and re-add "${label}".`);
  return problems;
}

// Reads what labelHeadProblems needs from the API.
async function labelInputs(owner, repo, pr) {
  const timeline = await ghAll(`/repos/${owner}/${repo}/issues/${pr.number}/timeline`);
  const runsBefore = (at) => ghAll(`/repos/${owner}/${repo}/actions/runs?branch=${encodeURIComponent(pr.head.ref)}&created=${encodeURIComponent("<" + at)}`, (j) => j.workflow_runs, 300);
  return { timeline, runsBefore };
}

export async function labelHeadApproval(owner, repo, pr, label, approvers) {
  return labelHeadProblems({ pr, label, approvers, ...(await labelInputs(owner, repo, pr)) });
}

// Release PR waiver check: the owner label must be on the PR and approve its current head.
export async function releaseApprovalProblems({ pr, approvers, timeline, runsBefore }) {
  if (!pr.labels.some((l) => l.name === RELEASE_APPROVAL_LABEL))
    return [`A release PR needs the "${RELEASE_APPROVAL_LABEL}" label, added by ${approvers.join(" or ")} on the current head commit.`];
  return labelHeadProblems({ pr, label: RELEASE_APPROVAL_LABEL, approvers, timeline, runsBefore });
}

export async function releaseApproval(owner, repo, pr, approvers) {
  return releaseApprovalProblems({ pr, approvers, ...(await labelInputs(owner, repo, pr)) });
}
