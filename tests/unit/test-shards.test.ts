import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { plan, prove } from "../../scripts/test-shards";

const root = `${import.meta.dir}/../..`;
const runner = "scripts/test-suites.ts";
const source = readFileSync(`${root}/${runner}`, "utf8");
const listed = Bun.spawnSync([process.execPath, runner, "list"], { cwd: root });
if (!listed.success) throw Error("cannot list suites");
const list = listed.stdout.toString();

test("proof rejects omissions, overlaps and unexpected files", () => {
  expect(() => prove(["a", "b"], ["a"])).toThrow("missing");
  expect(() => prove(["a", "b"], ["a", "a"])).toThrow("duplicate");
  expect(() => prove(["a"], ["a", "b"])).toThrow("unexpected");
  expect(() => prove(["a", "a"], ["a"])).toThrow("duplicate");
});

test("unreadable registrations and incomplete lists fail closed", () => {
  expect(() => plan(list, source.replace("const BUNDLE_SUITES", "const UNKNOWN"))).toThrow("BUNDLE_SUITES");
  expect(() => plan(list, source.replace("const BUNDLE_SUITES = [", "const BUNDLE_SUITES = [...other,"))).toThrow();
  expect(() => plan(list.replace(/^U .+\n/m, ""), source)).toThrow("missing");
  expect(() => plan(list + "unknown\n", source)).toThrow("bad test-suites");
});

test("new browser and bundle registrations leave the remaining shared file order intact", () => {
  const before = plan(list, source);
  expect(plan(list, source)).toEqual(before);
  const groups = before.flatMap(shard => shard.groups);
  const shared = groups.find(g => g.kind === "shared")!.files;
  const [first, second, bundle] = shared.filter(path => path.startsWith("tests/unit/"));
  if (!first || !second || !bundle) throw Error("expected shared unit fixtures");
  const moved = [first, second, bundle];
  const next = list.replace("U " + first, "B " + first).replace("U " + second, "B " + second);
  const updated = source.replace("const BUNDLE_SUITES = [", `const BUNDLE_SUITES = [\n  "${bundle}",`);
  const after = plan(next, updated).flatMap(shard => shard.groups);
  expect(after.filter(g => g.kind === "browser").map(g => g.files)).toEqual([
    [...groups.find(g => g.kind === "browser")!.files, first, second],
  ]);
  expect(after.filter(g => g.kind === "shared").map(g => g.files)).toEqual([
    shared.filter(path => !moved.includes(path)),
  ]);
  expect(after.filter(g => g.kind === "bundle").every(g => g.files.length === 1)).toBe(true);
  expect(after.some(g => g.kind === "bundle" && g.files[0] === bundle)).toBe(true);
});
