import { expect, test } from "bun:test";

test("Chromium runs the phone session alone and after Coach at both widths", async () => {
  const child = Bun.spawn(["node", "check-session.mjs"], {
    cwd: import.meta.dir, stdout:"inherit", stderr:"inherit",
  });
  expect(await child.exited).toBe(0);
}, 30000);
