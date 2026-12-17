import { expect, test } from "bun:test";
import { reviewDecision } from "../../scripts/factory/coderabbit-approval.mjs";

const sha = "a".repeat(40);
const date = "2026-01-01T00:00:00Z";
const approval = {
  user: { login: "coderabbitai[bot]", type: "Bot" },
  commit_id: sha,
  state: "APPROVED",
  submitted_at: date,
};

test("only a fresh explicit bot approval on this head qualifies", () => {
  expect(reviewDecision([approval], sha, date)).toBe("approved");
  expect(reviewDecision([], sha, date)).toBe("waiting");
  expect(reviewDecision([approval], "other", date)).toBe("waiting");
  expect(reviewDecision([approval], sha, "2026-01-02")).toBe("blocked");
  expect(reviewDecision(Array(3000).fill(approval), sha, date)).toBe("incomplete");
  for (const state of ["COMMENTED", "CHANGES_REQUESTED", "DISMISSED", "PENDING"]) {
    expect(reviewDecision([approval, { ...approval, state }], sha, date)).toBe("blocked");
  }
  for (const user of [{ ...approval.user, type: "User" }, { login: "someone", type: "Bot" }]) {
    expect(reviewDecision([{ ...approval, user }], sha, date)).not.toBe("approved");
  }
});

test("the real review command fails closed without invoking fallback; merge no longer needs CodeRabbit", async () => {
  let state = "COMMENTED";
  let changed = false;
  let base = "integration";
  let reads = 0;
  let reviewReads = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path.endsWith("/reviews")) {
        reviewReads++;
        // A second review loop would see no review and request fallback.
        return Response.json(reviewReads === 1 ? [{ ...approval, state }] : []);
      }
      if (path.endsWith("/comments")) return Response.json([]);
      if (path.endsWith("/" + sha)) return Response.json({ commit: { committer: { date } } });
      if (path.endsWith("/pulls/1")) {
        const head = { sha: changed && reads++ > 0 ? "moved" : sha };
        return Response.json({ state: "open", base: { ref: base }, head });
      }
      return new Response(null, { status: 404 });
    },
  });
  const run = async (command: string) => {
    reviewReads = 0;
    const child = Bun.spawn([process.execPath, "scripts/factory/merge-gate.mjs", command], {
      cwd: import.meta.dir + "/../..",
      env: {
        GITHUB_API_URL: server.url.origin,
        GITHUB_REPOSITORY: "test/fixture",
        PR_NUMBER: "1",
        CODERABBIT_WAIT_MIN: "-1",
        SystemRoot: process.env.SystemRoot,
        PATH: process.env.PATH,
      },
      stdout: "ignore",
      stderr: "ignore",
    });
    return child.exited;
  };
  try {
    // Gate 5 (coderabbit) still fails closed and never asks for the fallback reviewer.
    state = "COMMENTED";
    changed = false;
    expect(await run("coderabbit")).toBe(1);
    state = "APPROVED";
    expect(await run("coderabbit")).toBe(0);
    expect(reviewReads).toBe(1);
    reads = 0;
    changed = true;
    expect(await run("coderabbit")).toBe(1);
    // Release flow (docs/RELEASE.md, Amit 2026-12-15): gate 6 (merge) no longer needs a CodeRabbit
    // approval and never reads reviews. It still refuses any base other than integration.
    state = "COMMENTED";
    changed = false;
    expect(await run("merge")).toBe(0);
    expect(reviewReads).toBe(0);
    base = "release";
    expect(await run("merge")).toBe(1);
  } finally {
    server.stop(true);
  }
}, 20_000);
