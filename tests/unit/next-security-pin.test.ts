import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const PIN = "16.4.6";

function readVersion(path: string, field: "dependencies" | "version"): string {
  const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  if (field === "version") {
    return String(parsed.version);
  }
  const dependencies = parsed.dependencies as Record<string, string>;
  return dependencies.next;
}

describe("next security pin", () => {
  test("apps/web declares the patched Next.js release", () => {
    expect(readVersion("apps/web/package.json", "dependencies")).toBe(PIN);
  });

  test("the installed next package is that same release", () => {
    expect(readVersion("apps/web/node_modules/next/package.json", "version")).toBe(PIN);
  });
});
