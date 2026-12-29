import { expect, test } from "bun:test";
import { budgetRpc, chatWithBudget, rpcLedger } from "../../apps/web/lib/ai/budget";
import { withFreshClock } from "../../apps/web/lib/ai/now";
import type { ChatInput, ProviderDeps } from "../../apps/web/lib/ai/provider";
import { VERSION } from "../../apps/web/lib/first-words";

const input: ChatInput = {
  userId: "tester", model: "deepseek-ai/DeepSeek-V4.1-Flash-1214", intensity: "fast",
  messages: [{ role: "user", content: "Where is my list?" }],
};
const reply = () => Response.json({
  choices: [{ message: { content: "On the desk." } }],
  usage: { prompt_tokens: 10, completion_tokens: 3 },
});

function stub(send: ProviderDeps["fetch"], stop = false) {
  const calls: Record<string, unknown>[] = [];
  const ledger = rpcLedger(async (_, { op, a }) => {
    const row = a as Record<string, unknown>;
    calls.push({ op, ...row });
    if (op === "reserve") return stop || !row.maximum ? { ok: false, period: true } : { ok: true, hold: "held" };
    return { ok: true };
  }, async () => null);
  ledger.readReceipt = async owner => ({ owner, version: VERSION, accepted: 1 });
  let sent = 0;
  const deps: ProviderDeps = {
    env: { DEEPINFRA_API_KEY: crypto.randomUUID() },
    fetch: (url, init) => { sent++; return send(url, init); },
    sleep: async () => {},
  };
  return { calls, ledger, deps, count: () => sent };
}

test("period stop and unknown price keep the question without sending it", async () => {
  for (const stop of [false, true]) {
    const run = stub(async () => reply(), stop);
    const question = structuredClone(input);
    if (!stop) question.model = "not-in-the-price-list";
    await expect(chatWithBudget(question, run)).rejects.toThrow("Coach is resting. Nothing is lost.");
    expect(run.count()).toBe(0);
    expect(question.messages).toEqual(input.messages);
  }
});

test("each retry reserves its final prompt and settles tiny answers without rounding to zero", async () => {
  let first = true;
  const sizes: number[] = [];
  const run = stub(async (_, init) => {
    sizes.push(Buffer.byteLength(String(init.body)));
    if (!first) return reply();
    first = false;
    return new Response("", { status: 429 });
  });
  run.deps = withFreshClock(run.deps, () => first ? "Today" : "Later today");
  await chatWithBudget(input, { ...run, feature: "jobs" });
  expect(run.calls.map(c => c.op)).toEqual(["reserve", "release", "reserve", "record"]);
  for (const [i, size] of sizes.entries()) {
    expect(run.calls[2*i]).toMatchObject({ feature: "jobs", maximum: (size*200 + 1800*600)/1e9 });
  }
  expect(run.calls.at(-1)).toMatchObject({ exact_usd: 0.0000038, hold: "held" });
});

test("a broken reply keeps the entire reservation", async () => {
  const run = stub(async () => new Response(new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode('{"choices":[')); },
    pull(c) { c.error(Error("disconnected")); },
  })));
  await expect(chatWithBudget(input, run)).rejects.toThrow();
  expect(run.calls.map(c => c.op)).toEqual(["reserve"]);
});

test("personal keys never spend site money and a missing selected key stays refused", async () => {
  const run = stub(async () => reply(), true);
  await expect(chatWithBudget(input, { ...run, ownOnly: true })).rejects.toThrow();
  run.deps.resolveUserEndpoint = async () => ({
    provider: "own", baseUrl: "https://example.invalid", byok: true, apiKey: crypto.randomUUID(),
  });
  await chatWithBudget(input, { ...run, ownOnly: true });
  expect(run.count()).toBe(1);
  expect(run.calls).toMatchObject([{ op: "record", byok: true, cost_usd: 0 }]);
});

test("the owner response excludes push targets", async () => {
  expect(await budgetRpc(async () => ({ alerts: [{ targets: [] }], budget: { left: 1 } }), "summary", {}))
    .toEqual({ budget: { left: 1 } });
});
