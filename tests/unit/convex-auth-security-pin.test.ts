import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const PIN = "0.0.98";
const MANIFESTS = ["package.json", "apps/web/package.json", "apps/mobile/package.json"];

function declaredAuth(path: string): string {
  const parsed = JSON.parse(readFileSync(path, "utf8")) as {
    dependencies: Record<string, string>;
  };
  return parsed.dependencies["@convex-dev/auth"];
}

describe("Convex Auth security pin", () => {
  test("every manifest declares the patched release", () => {
    for (const path of MANIFESTS) {
      expect(declaredAuth(path)).toBe(PIN);
    }
  });

  test("the installed package is that same release", () => {
    const parsed = JSON.parse(
      readFileSync("node_modules/@convex-dev/auth/package.json", "utf8"),
    ) as { version: string };
    expect(parsed.version).toBe(PIN);
  });
});
