import { expect, test } from "bun:test";
import { screens } from "../../apps/web/components/flow/routes";
import { exampleJobs, modes, readMode, screensByMode, usageLabel } from "../../apps/web/lib/parts/modes/display";
import { attachReceipts, meter, receipt } from "../../apps/web/lib/server/ops/parts/modes";

test("every Flow destination declares all three views", () => {
  expect(Object.keys(screensByMode).sort()).toEqual([...screens].sort());
  for (const screen of screens) for (const mode of modes) expect(screensByMode[screen][mode]).toBeTruthy();
});
test("only explicit choices change the default", () => {
  for (const value of [null, "", undefined, "hard", true, "toString"]) expect(readMode(value)).toBe("standard");
  for (const choice of modes) expect(readMode(choice)).toBe(choice);
});
test("cash labels distinguish free, unknown, small amounts and outside billing", () => {
  const result = { model: "example", provider: "fake", byok: false };
  expect(usageLabel(receipt(result, 0))).toBe("example · fake · $0.00");
  expect(usageLabel(receipt(result, 0.00002))).toContain("$0.00002");
  expect(usageLabel(receipt(result, 1e-9))).toContain("Under");
  expect(usageLabel({ ...receipt({ ...result, byok: true }, 0), byok: true })).toContain("Billed");
  expect(usageLabel(undefined)).toContain("Cost unavailable");
});
test("saved receipts match assistant ids, never order or text", () => {
  const turns = [{ id: "a", role: "user" }, { id: "b", role: "assistant" }];
  attachReceipts(turns, [{ ...turns[1], costUsd: 0.25, content: "private" }, { ...turns[0], costUsd: 2 }]);
  expect(turns[0]).not.toHaveProperty("costUsd");
  expect(turns[1]).toHaveProperty("costUsd", 0.25);
  expect(turns[1]).not.toHaveProperty("content");
});
test("practice has a running example", async () => {
  expect((await exampleJobs()).runs[0]?.status).toBe("running");
});

test("retries add up and an unknown price stays unknown", () => {
  const account = meter();
  const reply = { tokensIn: 40, tokensOut: 1, costUsd: 0.02, priceKnown: true };
  expect(account.add(reply)).toBe(reply);
  account.add(reply);
  expect(account.total).toBe(0.04);
  account.add({ ...reply, priceKnown: false });
  account.add(reply);
  expect(account.total).toBeNull();
  const missing = meter();
  missing.add({ ...reply, tokensIn: 0, tokensOut: 0 });
  expect(missing.total).toBeNull();
});

test("the dark Advanced clock uses the contrast-tested ink and paper pair", async () => {
  const css = await Bun.file(new URL("../../apps/web/components/parts/modes/modes.css", import.meta.url)).text();
  const clock = css.split('[data-zen-theme="dark"]:has([data-mode="advanced"]) .focus-layout .feature {')[1]?.split("}")[0];
  expect(clock).toContain("color: var(--tp-ink);");
  expect(clock).toContain("background: var(--tp-paper);");
});
