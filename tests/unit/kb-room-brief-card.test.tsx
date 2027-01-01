import { spawnSync } from "bun";
import { test } from "bun:test";
import { resolve } from "node:path";

// As in kb-two-edits.test.tsx, let the web workspace resolve its own React runtime.
test("a change to the room brief waits on its card at 390 and 1280", () => {
  const fixture = resolve(import.meta.dir, "../../apps/web/components/rooms/brief-card.fixture.tsx");
  const result = spawnSync([process.execPath, "test", fixture]);
  if (!result.success) throw new Error(result.stderr.toString());
}, 200000);
