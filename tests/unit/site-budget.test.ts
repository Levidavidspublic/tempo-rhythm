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
    if (op === "reserve_own") return { ok: true, hold: "personal" };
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
  expect(run.calls).toMatchObject([
    { op: "reserve_own", user_id: "tester" },
    { op: "record", byok: true, cost_usd: 0, own_estimate_usd: 0.0000038, hold: "personal" },
  ]);
});

test("the owner response excludes push targets", async () => {
  expect(await budgetRpc(async () => ({ alerts: [{ targets: [] }], budget: { left: 1 } }), "summary", {}))
    .toEqual({ budget: { left: 1 } });
});

test("personal estimates use the price table or explicit unknown, even with a custom sender", async () => {
  for (const model of [input.model, "unknown"]) {
    const run = stub(async () => { throw Error("unexpected transport"); });
    let sent = 0;
    run.deps.resolveUserEndpoint = async () => ({
      provider: "custom", baseUrl: "https://example.invalid", byok: true, apiKey: crypto.randomUUID(),
      send: async () => {
        sent++;
        return Response.json({ choices: [{ message: { content: "OK" } }],
          usage: { prompt_tokens: 1000, completion_tokens: 100 } });
      },
    });
    await chatWithBudget({ ...input, model }, run);
    expect(sent).toBe(1);
    expect(run.calls.at(-1)).toMatchObject({
      op: "record", byok: true, own_estimate_usd: model === "unknown" ? null : 0.00026,
      price_known: model !== "unknown",
    });
    expect(run.calls[0].op).toBe("reserve_own");
  }
});

test("personal limits stop the retry before a second send, even with a site key", async () => {
  const run = stub(async () => new Response("", { status: 429 }));
  run.deps.resolveUserEndpoint = async () => ({
    provider: "own", baseUrl: "https://example.invalid", byok: true, apiKey: crypto.randomUUID(),
  });
  const calls: unknown[] = [];
  const ledger = rpcLedger(async (_, { op }) => {
    calls.push(op);
    return calls.length === 1 ? { ok: true, hold: "first" } : { ok: false };
  }, async () => null);
  ledger.readReceipt = run.ledger.readReceipt;
  await expect(chatWithBudget(input, { ...run, ledger })).rejects.toThrow("personal key");
  expect(run.count()).toBe(1);
  expect(calls).toEqual(["reserve_own", "release_own", "reserve_own"]);
});

test("personal answers without token counts keep the wire estimate, even on a broken stream", async () => {
  for (const broken of [true, false]) {
    const run = stub(async () => broken
      ? new Response(new ReadableStream({ pull(c) { c.error(Error("disconnected")); } }))
      : Response.json({ choices: [{ message: { content: "OK" } }] }));
    run.deps.resolveUserEndpoint = async () => ({
      provider: "own", baseUrl: "https://example.invalid", byok: true, apiKey: crypto.randomUUID(),
    });
    const answer = chatWithBudget(input, run);
    if (broken) await expect(answer).rejects.toThrow();
    else await answer;
    expect(run.calls[0].maximum).toBeGreaterThan(0);
    expect(run.calls.map(c => c.op)).toEqual(broken ? ["reserve_own"] : ["reserve_own", "record"]);
    if (!broken) expect(run.calls[1].own_estimate_usd).toBe(run.calls[0].maximum);
  }
});
