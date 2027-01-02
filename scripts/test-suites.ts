// Test entry point (`bun run test`, `bun run test:unit`, `bun run test:browser`).
//
// Registered browser suites boot their own Chromium and fixture server.
// Bun runs test files one after another in a single process, so on a 4-core CI runner those suites
// inherit everything the earlier ~200 files left behind, and one starved suite takes the rest of the
// run down with it: the 2026-10-28 merge-queue Test job failed 23 KB-64 tests at 30s each plus a
// beforeEach hook timeout, and the whole run took 962s instead of 279s.
//
// Browser suites and unit files that bundle each get a fresh Bun process. In Bun 1.3.9 a
// second bundle can read a closed descriptor that now refers to a directory (EISDIR).
// The remaining unit files share one process. Pass exact ./paths throughout the unit run
// because bare arguments are substring filters, even when they look like directories.
// "all" runs browser then unit. "list" emits B browser, D unit root, F file under D,
// U unit file under tests/unit, including isolated files in their usual F or U group.

import { existsSync } from "node:fs";

const root = `${import.meta.dir}/..`;
// Every suffix and extension bun test discovers: .test/.spec/_test/_spec with js/jsx/ts/tsx/mjs/cjs/mts/cts.
const TEST_FILE = /(?:\.test|\.spec|_test|_spec)\.(?:[mc]?[jt]s|[jt]sx)$/i;
// Anything that looks like a test file; used to fail loudly if TEST_FILE ever misses one.
const TEST_LIKE = /(?:\.test|\.spec|_test|_spec)\.[^/.]+$/i;
const BROWSER_SUITE = /^tests\/unit\/(?:(?:kb-[^/]*|tempo-habit-goal-templates)\.test\.tsx|(?:account-recovery|connected-accounts-browser)\.test\.ts)$/;

// Browser suites that live beside their component. Bun does not discover the .browser.ts name, so list them.
const COMPONENT_BROWSER_SUITES = [
  "./apps/web/components/flow/Explore.browser.ts",
  "./apps/web/components/flow/ProposalCard.browser.ts",
  "./apps/web/components/flow/drafts.browser.ts",
  "./apps/web/components/flow/planner-forms.browser.ts",
  "./apps/web/components/flow/reload.browser.ts",
];
// Browser files that no command runs, each with its reason. A new one that is neither registered above
// nor named here stops the run, so that it cannot be forgotten.
const NOT_RUN_BROWSER_FILES: Record<string, string> = {
  "apps/web/components/flow/phone.browser.ts": "to be repaired: cannot load the css imports",
  "apps/web/components/flow/practice.browser.ts": "a script for a running dev server, no test file",
  "apps/web/components/flow/review.browser.ts": "run by apps/web/components/flow/Flow.test.tsx",
  "apps/web/components/parts/agent-box/box.browser.ts": "a script without tests, run by hand with bun",
  "apps/web/components/parts/agent-give/give.browser.ts": "a script without tests, run by hand with bun",
  "apps/web/english.browser.ts": "a script for a running dev server, no test file",
};
// The old bare "convex" argument also selected tools/convex-import/stage.test.ts.
const UNIT_TARGETS = ["convex", "apps/web/lib", "apps/web/components", "packages", "tools/convex-import"];

// Register Bun.build (including imported build), child builds and helper callers here.
// Flow runs review.browser.ts, InkStudy uses InkStudyServer and four suites use word-timing.
const BUNDLE_SUITES = [
  "apps/web/components/flow/Flow.test.tsx",
  "apps/web/components/flow/glass/print.test.tsx",
  "apps/web/components/flow/world/world-motion.test.ts",
  "apps/web/components/motion/InkStudy-browser.test.ts",
  "apps/web/lib/insforge/e2e-row-store.test.ts",
  "apps/web/lib/sources/fetch-link.test.ts",
  "apps/web/lib/start-page-header.test.ts",
  "packages/utils/src/blocks.test.ts",
  "tests/unit/artifact-access.test.tsx",
  "tests/unit/artifacts.test.tsx",
  "tests/unit/crew-control.test.tsx",
  "tests/unit/dashboards-layout.test.ts",
  "tests/unit/ear-button.test.tsx",
  "tests/unit/entry-view.test.ts",
  "tests/unit/goalboard-screens.test.tsx",
  "tests/unit/help-first.test.tsx",
  "tests/unit/help-once-screen.test.tsx",
  "tests/unit/help-once-server.test.ts",
  "tests/unit/remind-zone.test.tsx",
  "tests/unit/tempo-link.test.ts",
  "tests/unit/tempo-needs-you.test.tsx",
  "tests/unit/tempo-pages-checkbox.test.tsx",
  "tests/unit/wave-answer-text.test.ts",
  "tests/unit/wave-capture.test.tsx",
  "tests/unit/wave-coach-look.test.tsx",
  "tests/unit/wave-craft.test.tsx",
  "tests/unit/wave-first-look.test.tsx",
  "tests/unit/wave-formatted-notes.test.ts",
  "tests/unit/wave-guide.test.tsx",
  "tests/unit/wave-habits-order.test.tsx",
  "tests/unit/wave-help-door.test.tsx",
  "tests/unit/wave-jobs-team.test.tsx",
  "tests/unit/wave-keys.test.tsx",
  "tests/unit/wave-long-notes.test.ts",
  "tests/unit/wave-pages.test.tsx",
  "tests/unit/wave-page-text.test.ts",
  "tests/unit/wave-parts.test.tsx",
  "tests/unit/wave-reach.test.tsx",
  "tests/unit/wave-reading-time.test.ts",
  "tests/unit/wave-self.test.tsx",
  "tests/unit/wave-today-look.test.tsx",
  "tests/unit/wave-word-timing.test.ts",
  "tests/unit/jan-destinations.test.tsx",
  "tests/unit/jan-capture-tools.test.tsx",
  "tests/unit/jan-feeds-planner.test.ts",
  "tests/unit/jan-start-join.test.ts",
  "tests/unit/new-look.test.tsx",
  "tests/unit/jan-calendar-look.test.tsx",
  "tests/unit/part-tutor.test.ts",
];

const mode = process.argv[2] ?? "all";
// Optional: name browser suites to run (debugging one suite serially).
const only = process.argv.slice(3).map((path) => path.replaceAll("\\", "/"));
if (!["all", "unit", "browser", "list"].includes(mode)) {
  console.error(
    `usage: bun scripts/test-suites.ts [all|unit|browser|list] [browser suite paths...] (got "${mode}")`
  );
  process.exit(2);
}

// Discover once for both list and execution, including untracked tests.
const discovered = [...UNIT_TARGETS, "tests/unit"].flatMap((dir) =>
  [...new Bun.Glob(`${dir}/**/*`).scanSync({ cwd: root, onlyFiles: true })]
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => !path.includes("/node_modules/"))
);
const testFiles = discovered.filter((path) => TEST_FILE.test(path)).sort();
const missed = discovered.filter(
  (path) => TEST_LIKE.test(path) && !TEST_FILE.test(path)
);
if (missed.length > 0) {
  console.error(`test-like files TEST_FILE does not match, so they would not run:\n${missed.join("\n")}`);
  process.exit(2);
}
const browserSuites = [
  ...testFiles.filter((path) => BROWSER_SUITE.test(path)),
  ...COMPONENT_BROWSER_SUITES,
];
const unitFiles = testFiles.filter((path) => !BROWSER_SUITE.test(path));

const shared = unitFiles.filter((path) => !BUNDLE_SUITES.includes(path));

// Check both directions. A stale registration, overlap or omitted file must stop the run.
const remaining = new Set([...testFiles, ...COMPONENT_BROWSER_SUITES]);
for (const path of [...browserSuites, ...BUNDLE_SUITES, ...shared]) {
  if (!remaining.delete(path) || !existsSync(`${root}/${path}`)) {
    console.error(`duplicate or missing test suite: ${path}`);
    process.exit(2);
  }
}
if (remaining.size) {
  console.error(`test files in no suite:\n${[...remaining].join("\n")}`);
  process.exit(2);
}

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
  const under = unitFiles.filter((path) => !path.startsWith("tests/unit/"));
  const local = unitFiles.filter((path) => path.startsWith("tests/unit/"));
  for (const [kind, paths] of Object.entries({ B: browserSuites, D: UNIT_TARGETS, F: under, U: local }))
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
  console.log(`Unit files: ${unitFiles.length} (${BUNDLE_SUITES.length} isolated, ${shared.length} shared)`);
  for (const suite of BUNDLE_SUITES) await run(["test", `./${suite}`], suite);
  if (shared.length) await run(["test", ...shared.map((path) => `./${path}`)], "shared unit tests");
}
