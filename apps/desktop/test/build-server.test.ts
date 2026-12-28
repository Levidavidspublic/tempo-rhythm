import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aboutDetail, readBuildServer } from "../core/build-server";

const root = join(import.meta.dir, "../.local-tests");
mkdirSync(root, { recursive: true });

test("a build file names one https address", () => {
  const dir = mkdtempSync(join(root, "build-server-"));
  writeFileSync(
    join(dir, "build-server.json"),
    JSON.stringify({ server: "https://fast-lightcyan-mosquito-53.hostingersite.com" })
  );
  expect(readBuildServer(dir)).toBe("https://fast-lightcyan-mosquito-53.hostingersite.com");
});

test("a missing or plain http build file opens no server", () => {
  const dir = mkdtempSync(join(root, "build-server-missing-"));
  expect(readBuildServer(dir)).toBeNull();
  writeFileSync(join(dir, "build-server.json"), JSON.stringify({ server: "http://example.com" }));
  expect(readBuildServer(dir)).toBeNull();
});

test("About names the desktop version and the web version", () => {
  expect(aboutDetail("0.0.4", "abc1234")).toBe("Desktop 0.0.4\nWeb abc1234");
});
