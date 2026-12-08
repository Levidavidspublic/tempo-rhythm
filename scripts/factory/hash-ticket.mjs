// Read-only ticket digest for the fallback reviewer. One invocation, one issue number.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

export function ticketDigest(title, body) {
  return createHash("sha256").update(JSON.stringify([title, body])).digest("hex");
}

function main() {
  const number = process.argv[2];
  if (!/^[1-9][0-9]*$/.test(number || "")) {
    process.stderr.write("usage: node scripts/factory/hash-ticket.mjs <issue-number>\n");
    process.exit(1);
  }
  const repo = process.env.GITHUB_REPOSITORY || "";
  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    process.stderr.write("GITHUB_REPOSITORY is required.\n");
    process.exit(1);
  }
  const json = execFileSync(
    "gh",
    ["api", `/repos/${repo}/issues/${number}`, "--jq", "{title:.title,body:.body}"],
    { encoding: "utf8" },
  );
  const issue = JSON.parse(json);
  if (typeof issue.title !== "string" || typeof issue.body !== "string") process.exit(1);
  process.stdout.write(`${ticketDigest(issue.title, issue.body)}\n`);
}

if (process.argv[1]?.endsWith("hash-ticket.mjs")) main();
