// Run from the repository root with Bun 1.3.9 and the base commit available:
// bun apps/web/lib/ai/dose-compare.ts
// Standalone because the full replay is much slower than a unit test.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import * as current from "./dose";

const base = "55df9058d0b31b97d3dffdeb00a28b0f42d9c393";
const root = resolve(import.meta.dir, "../../../..");
const started = performance.now();
const elapsed = () => ((performance.now() - started) / 1000).toFixed(2);
const dir = mkdtempSync(join(tmpdir(), "tempo-dose-"));

try {
  // Use the original synthetic workload and its own imports. No checkout, network or model.
  const fixture = "tests/unit/wave-dose-orders.test.ts";
  const input = execFileSync("git", ["archive", base, "apps/web/lib", "apps/web/tsconfig.json", "convex", fixture], { cwd: root, maxBuffer: 32 << 20 });
  execFileSync("tar", ["-x", "-C", dir], { input });
  for (const path of ["node_modules", "apps/web/node_modules"]) {
    symlinkSync(join(root, path), join(dir, path), "dir");
  }

  // Expose the original regex only in the disposable archive. Record every
  // call in order, including repeats, without changing the returned boolean.
  const modulePath = join(dir, "apps/web/lib/ai/dose.ts");
  appendFileSync(modulePath, "\nexport { brandStem };\n");
  const old: typeof current = await import(modulePath);
  assert.deepEqual(current.DOSE_NAMES, old.DOSE_NAMES);
  const calls: string[] = [];
  const original = old.brandStem.test.bind(old.brandStem);
  old.brandStem.test = (text) => {
    calls.push(text);
    return original(text);
  };

  // Execute just the first workload, including its assertions, outside the
  // test runner. The other cases exercise different paths and are not in the trace.
  const source = readFileSync(join(dir, fixture), "utf8");
  const start = source.indexOf('test("a brain dump:');
  const body = source.indexOf("  let runs = 0;", start);
  const end = source.indexOf("}, 60_000);", body);
  assert(start > 0 && body > start && end > body);
  const workload = join(dir, "tests/unit/brain-dump.ts");
  writeFileSync(workload, source.slice(0, start).replace("{ expect, test }", "{ expect }") + "{\n" + source.slice(body, end) + "}");
  await import(workload);
  old.brandStem.test = original;
  const distinct = new Set(calls).size;
  console.log(`Trace from ${base}: ${calls.length} calls, ${distinct} distinct inputs in ${elapsed()}s`);
  assert.equal(calls.length, 525_375);
  assert.equal(distinct, 662);

  const functions = ["namesMedicine", "isMedicineTask", "saysMedicine", "doseTalk", "route"] as const;
  for (const name of functions) {
    const before = old[name];
    const after = current[name];
    for (const [i, text] of calls.entries()) {
      if (!isDeepStrictEqual(before(text), after(text))) throw new Error(`${name} differs at call ${i + 1}`);
    }
    console.log(`${name}: ${calls.length} comparisons, 0 differences (${elapsed()}s elapsed)`);
  }
  console.log(`${calls.length * functions.length} comparisons, 0 differences in ${elapsed()}s`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
