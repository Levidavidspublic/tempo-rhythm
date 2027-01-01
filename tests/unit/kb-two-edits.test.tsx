import { spawnSync } from "bun";
import { test } from "bun:test";
import { resolve } from "node:path";

// As in Flow.test.tsx, let the web workspace resolve its own React runtime.
test("Two-device editing and offline recovery at 390 and 1280", () => {
  const fixture = resolve(import.meta.dir, "../../apps/web/components/flow/two-edits.fixture.tsx");
  const result = spawnSync([process.execPath, "test", fixture]);
  if (!result.success) throw new Error(result.stderr.toString());
}, 200000);
