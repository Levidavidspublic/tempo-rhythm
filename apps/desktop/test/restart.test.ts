import { expect, test } from "bun:test";
import { readStore, writeStore } from "../core/store";
import { mkdtempSync, mkdirSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expectOnlyThisPersonCanRead } from "./private-file";
test("writing settings repairs profile file permissions", () => {
  const dir =
    process.platform === "win32"
      ? mkdtempSync(join(tmpdir(), "tempo-profile-"))
      : mkdtempSync(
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
  expectOnlyThisPersonCanRead(path);
});
