import { expect, test } from "bun:test";
import { readStore, writeStore } from "../core/store";
import { mkdtempSync, mkdirSync, chmodSync, statSync } from "node:fs";
import { join } from "node:path";
test("writing settings repairs profile file permissions", () => {
  const dir = mkdtempSync(
    join(
      mkdirSync(join(import.meta.dir, "../.local-tests"), { recursive: true }) ??
        join(import.meta.dir, "../.local-tests"),
      "profile-"
    )
  );
  const store = readStore(dir);
  writeStore(dir, store);
  const path = join(dir, "shell.json");
  chmodSync(path, 0o644);
  writeStore(dir, store);
  expect(statSync(path).mode & 0o777).toBe(0o600);
});
