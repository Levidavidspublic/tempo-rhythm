// Test entry point (`bun run test`, `bun run test:unit`, `bun run test:browser`).
//
// Registered browser suites boot their own Chromium and fixture server.
// Bun runs test files one after another in a single process, so on a 4-core CI runner those suites
// inherit everything the earlier ~200 files left behind, and one starved suite takes the rest of the
// run down with it: the 2026-10-28 merge-queue Test job failed 23 KB-64 tests at 30s each plus a
// beforeEach hook timeout, and the whole run took 962s instead of 279s.
//
// So the two groups run apart:
//   browser  one suite at a time, each in its own bun process, --max-concurrency=1
//   unit     everything else, in one `bun test` with the same targets as before
//   all      browser, then unit (`bun run test`; unit runs last because it is the cheap group)
//   list     runs nothing and names what "all" runs, for a machine that runs the groups beside each
//            other (docs/contracts/ci/run.sh): B a browser suite, D a target of the unit run,
//            F a test file under such a target, U a file of tests/unit
//
// No test is skipped or moved: every file bun discovers under tests/unit still runs exactly once.

import { existsSync } from "node:fs";

const root = `${import.meta.dir}/..`;
// Every suffix and extension bun test discovers: .test/.spec/_test/_spec with js/jsx/ts/tsx/mjs/cjs/mts/cts.
const TEST_FILE = /(?:\.test|\.spec|_test|_spec)\.(?:[mc]?[jt]s|[jt]sx)$/i;
// Anything that looks like a test file; used to fail loudly if TEST_FILE ever misses one.
const TEST_LIKE = /(?:\.test|\.spec|_test|_spec)\.[^/.]+$/i;
const BROWSER_SUITE = /^tests\/unit\/(?:kb-[^/]*|tempo-habit-goal-templates)\.test\.tsx$/;

// Browser suites that live beside their component. Bun does not discover the .browser.ts name, so list them.
const COMPONENT_BROWSER_SUITES = ["./apps/web/components/flow/ProposalCard.browser.ts"];
// Browser files that no command runs, each with its reason. A new one that is neither registered above
// nor named here stops the run, so that it cannot be forgotten.
const NOT_RUN_BROWSER_FILES: Record<string, string> = {
  "apps/web/components/flow/drafts.browser.ts": "to be registered",
  "apps/web/components/flow/phone.browser.ts": "to be repaired: cannot load the css imports",
  "apps/web/components/flow/planner-forms.browser.ts": "to be repaired: times out",
  "apps/web/components/flow/practice.browser.ts": "a script for a running dev server, no test file",
  "apps/web/components/flow/reload.browser.ts": "to be registered: needs more than its 120 seconds on a slow machine",
  "apps/web/components/flow/review.browser.ts": "run by apps/web/components/flow/Flow.test.tsx",
  "apps/web/english.browser.ts": "a script for a running dev server, no test file",
};
// What the unit run gets beside the files of tests/unit.
const UNIT_TARGETS = ["convex", "apps/web/lib", "apps/web/components", "packages"];

const mode = process.argv[2] ?? "all";
// Optional: name browser suites to run (debugging one suite serially).
const only = process.argv.slice(3).map((path) => path.replaceAll("\\", "/"));
if (!["all", "unit", "browser", "list"].includes(mode)) {
  console.error(
    `usage: bun scripts/test-suites.ts [all|unit|browser|list] [browser suite paths...] (got "${mode}")`
  );
  process.exit(2);
}

// Bun's own discovery suffixes for tests/unit, so the split cannot drop a file bun would run.
const discovered = [...new Bun.Glob("tests/unit/**/*").scanSync({ cwd: root, onlyFiles: true })]
  .map((path) => path.replaceAll("\\", "/"));
const unitTestFiles = discovered.filter((path) => TEST_FILE.test(path)).sort();
const missed = discovered.filter(
  (path) => TEST_LIKE.test(path) && !TEST_FILE.test(path)
);
if (missed.length > 0) {
  console.error(`test-like files TEST_FILE does not match, so they would not run:\n${missed.join("\n")}`);
  process.exit(2);
}
const browserSuites = [
  ...unitTestFiles.filter((path) => BROWSER_SUITE.test(path)),
  ...COMPONENT_BROWSER_SUITES,
];
const unitFiles = unitTestFiles.filter((path) => !BROWSER_SUITE.test(path));

const listed = Bun.spawnSync(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard", "*.browser.*"], { cwd: root });
if (!listed.success) {
  console.error("git cannot name the browser files of this repo");
  process.exit(2);
}
const forgotten = [...new Set(listed.stdout.toString().split("\0"))]
  .filter((path) => /\.browser\.[mc]?[jt]sx?$/.test(path) && existsSync(`${root}/${path}`))
  .filter((path) => !COMPONENT_BROWSER_SUITES.includes(`./${path}`) && !(path in NOT_RUN_BROWSER_FILES));
if (forgotten.length > 0) {
  console.error(`browser files that no command runs:\n${forgotten.join("\n")}`);
  process.exit(2);
}

if (browserSuites.length === 0) {
  console.error("no registered browser suite found in tests/unit");
  process.exit(2);
}

if (mode === "list") {
  const under = UNIT_TARGETS.flatMap((dir) => [...new Bun.Glob(`${dir}/**/*`).scanSync({ cwd: root, onlyFiles: true })])
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => TEST_FILE.test(path) && !path.includes("node_modules/"));
  for (const [kind, paths] of Object.entries({ B: browserSuites, D: UNIT_TARGETS, F: [...new Set(under)].sort(), U: unitFiles }))
    for (const path of paths) console.log(`${kind} ${path}`);
  process.exit(0);
}

async function run(args: string[], label: string): Promise<void> {
  console.log(`\n=== ${label}\n$ bun ${args.join(" ")}`);
  const proc = Bun.spawn({
    cmd: [process.execPath, ...args],
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await proc.exited;
  if (code !== 0) {
    console.error(`\n${label} failed (exit ${code})`);
    process.exit(1);
  }
}

if (mode === "all" || mode === "browser") {
  // One suite at a time: one Chromium, one fixture server, the whole runner to itself.
  const selected = only.length
    ? browserSuites.filter((suite) =>
        only.some((name) => suite === name || suite.endsWith(`/${name}`))
      )
    : browserSuites;
  if (selected.length === 0) {
    console.error(`no browser suite matched ${only.join(", ")}`);
    process.exit(2);
  }
  for (const suite of selected) await run(["test", suite, "--max-concurrency=1"], suite);
}

if (mode === "all" || mode === "unit") {
  await run(
    ["test", ...UNIT_TARGETS, ...unitFiles],
    `unit tests (${unitFiles.length} files in tests/unit, browser suites excluded)`
  );
}
