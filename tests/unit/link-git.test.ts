import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git, sourceHash, linkHash, lockBuild } from "../../scripts/link/git";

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

test("the launcher takes the checkout lock before building", () => {
  const launcher = readFileSync(join(import.meta.dir, "../../scripts/tempo-link.ts"), "utf8");
  const body = launcher.match(/async function main\(\) \{[\s\S]*?^}/m)![0];
  const main = new Bun.Transpiler({ loader: "ts" }).transformSync(body);
  const lock = main.indexOf("closers.push(lockBuild(tree))");
  expect(lock).toBeGreaterThanOrEqual(0);
  expect(main.indexOf("build(env)")).toBeGreaterThan(lock);
});

test("only one link can use a checkout until its server stops", () => {
  const tree = mkdtempSync(join(tmpdir(), "link-lock-"));
  try {
    const release = lockBuild(tree);
    try {
      expect(() => lockBuild(tree)).toThrow("checkout");
    } finally {
      release();
    }
    lockBuild(tree)();
  } finally {
    rmSync(tree, { recursive: true });
  }
});

test("a guide-only edit invalidates the link build", () => {
  const tree = mkdtempSync(join(tmpdir(), "link-guide-"));
  try {
    git(tree, "init", "-q");
    mkdirSync(join(tree, "docs/guide"), { recursive: true });
    const file = join(tree, "docs/guide/today.md");
    writeFileSync(file, "one");
    git(tree, "add", ".");
    git(tree, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Start");
    const before = linkHash(tree);
    writeFileSync(file, "two");
    expect(linkHash(tree)).not.toBe(before);
  } finally {
    rmSync(tree, { recursive: true });
  }
});
