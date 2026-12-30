// The entry point owns discovery and isolation. Keep its shared process intact,
// and schedule only whole processes. Run from the repo root with Bun 1.3.9.
import { readFileSync } from "node:fs";
import type { JSONReport, JSONReportSuite } from "@playwright/test/reporter";

const root = `${import.meta.dir}/..`;
const runner = "scripts/test-suites.ts";
const jobs = ["test", "test-2", "test-3"];
type Group = { kind: "browser" | "bundle" | "shared"; files: string[]; seconds: number };

// CI run 52649401071, rounded wall seconds. Only timing hints, never membership.
// The two indivisible groups took 309s (18 serial browsers) and 130s (505 shared).
const seconds: Record<string, number> = {
  "apps/web/components/flow/Flow.test.tsx": 22,
  "apps/web/components/flow/world/world-motion.test.ts": 10,
  "apps/web/components/motion/InkStudy-browser.test.ts": 18,
  "apps/web/lib/sources/fetch-link.test.ts": 5,
  "tests/unit/entry-view.test.ts": 12,
  "tests/unit/tempo-link.test.ts": 16,
  "tests/unit/tempo-pages-checkbox.test.tsx": 4,
  "tests/unit/wave-capture.test.tsx": 45,
  "tests/unit/wave-coach-look.test.tsx": 63,
  "tests/unit/wave-craft.test.tsx": 46,
  "tests/unit/wave-first-look.test.tsx": 234,
  "tests/unit/wave-guide.test.tsx": 68,
  "tests/unit/wave-habits-order.test.tsx": 5,
  "tests/unit/wave-help-door.test.tsx": 46,
  "tests/unit/wave-jobs-team.test.tsx": 43,
  "tests/unit/wave-keys.test.tsx": 3,
  "tests/unit/wave-long-notes.test.ts": 4,
  "tests/unit/wave-pages.test.tsx": 4,
  "tests/unit/wave-parts.test.tsx": 120,
  "tests/unit/wave-reading-time.test.ts": 10,
  "tests/unit/wave-self.test.tsx": 82,
  "tests/unit/wave-today-look.test.tsx": 540,
  "tests/unit/wave-word-timing.test.ts": 6,
};

export function prove(expected: string[], actual: string[]) {
  const remaining = new Set(expected);
  if (remaining.size !== expected.length) throw Error("duplicate in unsharded list");
  for (const path of actual) {
    if (!remaining.delete(path)) throw Error("duplicate or unexpected: " + path);
  }
  if (remaining.size) throw Error("missing: " + [...remaining].join(", "));
}

// List mode merges bundles into F/U. Strip TS and comments, then accept only
// complete literal arrays. Never scrape individual strings out of an expression.
function readArray(js: string, name: string): string[] {
  const matches = [...js.matchAll(new RegExp("^const " + name + " = (\\[[^;]*\\]);$", "gm"))];
  if (matches.length !== 1) throw Error("cannot read " + name);
  const paths = JSON.parse(matches[0]![1]!);
  if (!Array.isArray(paths) || !paths.length || paths.some(p => typeof p !== "string" || !p))
    throw Error("invalid " + name);
  return paths;
}

export function plan(list: string, source: string) {
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(source);
  const bundles = readArray(js, "BUNDLE_SUITES");
  const rows = { B: [], D: [], F: [], U: [] } as Record<"B" | "D" | "F" | "U", string[]>;
  for (const line of list.trimEnd().split("\n")) {
    const match = /^([BDFU]) (.+)$/.exec(line);
    if (!match) throw Error("bad test-suites list row: " + line);
    rows[match[1] as keyof typeof rows].push(match[2]!);
  }
  for (const [kind, files] of Object.entries(rows)) {
    if (!files.length) throw Error("empty list section: " + kind);
  }
  prove(readArray(js, "UNIT_TARGETS"), rows.D);
  const units = [...rows.F, ...rows.U].sort();
  const expected = [...rows.B, ...units];
  // Independently detect even a successful but truncated list. Include untracked tests.
  const discovered = [...rows.D, "tests/unit"].flatMap(dir =>
    [...new Bun.Glob(dir + "/**/*").scanSync({ cwd: root, onlyFiles: true })]
      .filter(p => !p.includes("/node_modules/") && /[._](test|spec)\.[^./]+$/i.test(p))
  );
  prove([...discovered, ...readArray(js, "COMPONENT_BROWSER_SUITES")], expected);
  const isolated = new Set(bundles);
  const shared = units.filter(p => !isolated.has(p));
  const groups: Group[] = [
    { kind: "browser", files: rows.B, seconds: 309 + (rows.B.length - 18) * 15 },
    ...bundles.map(path => ({ kind: "bundle" as const, files: [path], seconds: seconds[path] ?? 3 })),
    { kind: "shared", files: shared, seconds: Math.ceil(shared.length * 130 / 505) },
  ];
  // Longest first, stable ties. Execute in original order within each job.
  const shards = jobs.map(job => ({ job, seconds: 0, groups: [] as Group[] }));
  for (const group of [...groups].sort((a, b) => b.seconds - a.seconds)) {
    const shard = shards.reduce((a, b) => a.seconds <= b.seconds ? a : b);
    shard.seconds += group.seconds;
    shard.groups.push(group);
  }
  for (const shard of shards) shard.groups.sort((a, b) => groups.indexOf(a) - groups.indexOf(b));
  prove(expected, shards.flatMap(s => s.groups.flatMap(g => g.files)));
  return shards;
}

function playwrightList(shard?: string) {
  const args = ["node_modules/.bin/playwright", "test", "--list", "--reporter=json"];
  if (shard) args.push("--shard=" + shard);
  const result = Bun.spawnSync(args, { cwd: root, stderr: "inherit" });
  if (!result.success) throw Error("Playwright list failed");
  const report: JSONReport = JSON.parse(result.stdout.toString());
  function ids(suite: JSONReportSuite): string[] {
    const here = suite.specs.flatMap(spec => spec.tests.map(t => spec.id + "/" + t.projectId));
    return [...here, ...(suite.suites ?? []).flatMap(ids)];
  }
  const tests = report.suites.flatMap(ids);
  // Playwright reports every listed test as skipped under --list.
  if (report.errors.length || !tests.length || report.stats.skipped !== tests.length)
    throw Error("incomplete Playwright list");
  return { files: report.suites.map(s => s.file), tests };
}

function proveWorkflow() {
  type Job = { needs: string[]; env?: { E2E_SHARD?: string }; steps: { run?: string }[] };
  const workflow = Bun.YAML.parse(readFileSync(root + "/.github/workflows/ci.yml", "utf8")) as { jobs: Record<string, Job> };
  const required = workflow.jobs.ci!.needs;
  const testJobs: string[] = [];
  const e2e: string[] = [];
  for (const [id, job] of Object.entries(workflow.jobs)) {
    for (const step of job.steps) {
      if (step.run === 'bun scripts/test-shards.ts "${{ github.job }}"') testJobs.push(id);
      if (step.run === 'bunx playwright test --shard="$E2E_SHARD"') e2e.push(job.env?.E2E_SHARD ?? "");
    }
    if ((testJobs.includes(id) || job.env?.E2E_SHARD || id === "test-proof") && !required.includes(id))
      throw Error("missing from ci.needs: " + id);
  }
  prove(jobs, testJobs);
  prove(["1/2", "2/2"], e2e);
  const all = playwrightList();
  const parts = e2e.map(playwrightList);
  prove(all.files, parts.flatMap(p => p.files));
  prove(all.tests, parts.flatMap(p => p.tests));
  console.log("Proved exact coverage:", all.tests.length, "Playwright tests in", all.files.length, "files");
}

function run(args: string[]) {
  const child = Bun.spawnSync([process.execPath, ...args], { cwd: root, stdout: "inherit", stderr: "inherit" });
  // Run all independent groups for diagnostics. Any failed process fails the job.
  if (!child.success) {
    console.error("failed: bun " + args.slice(0, 2).join(" "));
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  const list = Bun.spawnSync([process.execPath, runner, "list"], { cwd: root, stderr: "inherit" });
  if (!list.success) throw Error("test-suites list failed");
  const shards = plan(list.stdout.toString(), readFileSync(root + "/" + runner, "utf8"));
  for (const shard of shards) {
    console.log(shard.job, shard.seconds + "s estimate before setup", shard.groups.map(g =>
      g.kind === "bundle" ? g.files[0] : g.kind + " (" + g.files.length + ")").join(", "));
  }
  const mode = process.argv[2];
  if (mode === "prove") {
    proveWorkflow();
    console.log("Proved exact coverage:", shards.flatMap(s => s.groups.flatMap(g => g.files)).length, "files");
  } else {
    const shard = shards.find(s => s.job === mode);
    if (!shard) throw Error("expected prove or " + jobs.join(", "));
    for (const group of shard.groups) {
      if (group.kind === "browser") run([runner, "browser"]);
      else if (group.files.length) run(["test", ...group.files.map(path => "./" + path)]);
    }
  }
}
