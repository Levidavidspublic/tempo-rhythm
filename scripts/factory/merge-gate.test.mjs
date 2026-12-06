import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { judge } from "./config-guard.mjs";

const head = "a".repeat(40);
const different = "b".repeat(40);
const pr = {
  number: 1,
  state: "open",
  draft: false,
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
const server = createServer((req, res) => {
  assert.equal(req.method, "GET");
  const path = new URL(req.url, "http://localhost").pathname;
  const data = {
    "/repos/owner/repo/pulls/1": pull,
    "/repos/owner/repo/pulls/1/files": files,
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
async function call() {
  const script = fileURLToPath(new URL("./merge-gate.mjs", import.meta.url));
  const proc = spawn(process.execPath, [script, "fallbackEvidence"], {
    env: {
      ...process.env,
      GH_TOKEN: "",
      GITHUB_TOKEN: "",
      GITHUB_API_URL: "http://127.0.0.1:" + server.address().port,
      GITHUB_REPOSITORY: "owner/repo",
      EXPECTED_HEAD: head,
      PR_NUMBER: "1",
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
  console.log("PASS fallback evidence CLI (14 cases) and four guarded CodeRabbit paths.");
} finally {
  server.close();
}
