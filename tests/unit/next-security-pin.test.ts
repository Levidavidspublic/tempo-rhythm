import { expect, test } from "bun:test";
import { createRequire } from "node:module";

const webRequire = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const patchedVersion = "16.4.6";

test("the web app pins the patched Next.js version", () => {
  expect(webRequire("./package.json").dependencies.next).toBe(patchedVersion);
});

test("the web app resolves the patched Next.js version", () => {
  expect(webRequire("next/package.json").version).toBe(patchedVersion);
});
