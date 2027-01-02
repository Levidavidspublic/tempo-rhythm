import { expect, spyOn, test } from "bun:test";
import * as budget from "../../../ai/budget";
import { makeGuide } from "./guide";

test("a cut reply returned by the budget layer stays unconfirmed", async () => {
  const ask = spyOn(budget, "chatWithBudget").mockResolvedValue({
    cut: true, text: "{}", model: "fake", provider: "fake", tokensIn: 0, tokensOut: 0,
    costUsd: 0, byok: false, intensityApplied: false, priceKnown: true,
  });
  const guide = makeGuide({ env: { AI_PROVIDER: "fake" }, sleep: async () => {}, fetch: async () => { throw Error("offline"); } });
  // A single gray pixel.
  const picture = { type: "image/png", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" };
  try {
    const call = () => guide({ u: "owner", op: "step", input: { ask: "Register", done: [], picture }, db: async () => ({ usd: 0 }) });
    await expect(call()).rejects.toEqual({ code: "unconfirmed", retryable: false });
    expect(ask).toHaveBeenCalledTimes(1);
    ask.mockRejectedValue(Error("offline"));
    await expect(call()).rejects.toEqual({ code: "unavailable", retryable: true });
  } finally {
    ask.mockRestore();
  }
});
