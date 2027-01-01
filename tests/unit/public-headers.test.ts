import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

test("each host-specific browser context keeps configured headers", () => {
  const spec = readFileSync(new URL("../e2e/public-look.spec.ts", import.meta.url), "utf8");
  const maps = [...spec.matchAll(/extraHTTPHeaders: (\{[^}]*"x-forwarded-host"[^}]*\})/g)];
  expect(maps.length).toBeGreaterThan(0);
  for (const [, map] of maps) {
    const headers = new Function("extraHTTPHeaders", "host", "return " + map)(
      { "x-test": "present", "x-forwarded-host": "default" }, "localhost");
    expect(headers["x-test"]).toBe("present");
    expect(headers["x-forwarded-host"]).not.toBe("default");
  }
});
