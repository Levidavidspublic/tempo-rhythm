import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git, sourceHash } from "../../scripts/link/git";

test("source inspection stops on a failed Git command", () => {
  expect(() => git(import.meta.dir, "rev-parse", "--verify", "refs/heads/does-not-exist-for-test")).toThrow();
});

test("editing an untracked file in a new directory changes the build fingerprint", () => {
  const tree = mkdtempSync(join(tmpdir(), "link-source-"));
  try {
    git(tree, "init", "-q");
    git(tree, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "Start");
    mkdirSync(join(tree, "apps/web/new"), { recursive: true });
    const file = join(tree, "apps/web/new/a b.ts");
    writeFileSync(file, "one");
    const first = sourceHash(tree, ["apps/web"]);
    expect(sourceHash(tree, ["apps/web"])).toBe(first);
    writeFileSync(file, "two");
    expect(sourceHash(tree, ["apps/web"])).not.toBe(first);
  } finally {
    rmSync(tree, { recursive: true });
  }
});
