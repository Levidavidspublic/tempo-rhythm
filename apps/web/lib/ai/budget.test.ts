import { acknowledgedAccounts } from "../../../../tests/unit/first-words-fixture";
acknowledgedAccounts();
import { describe, expect, mock, test } from "bun:test";
import {
  BUDGET_USED_UP,
  BudgetError,
  chatWithBudget,
  dailyCapUsd,
  estimateUsd,
  type Ledger,
  type UsageRow,
} from "./budget";
import type { ChatInput, ProviderDeps } from "./provider";

const KEY = "test-only-not-a-real-key";

function memoryLedger(spent: number): Ledger & { rows: UsageRow[] } {
  const rows: UsageRow[] = [];
  return {
    rows,
    spentToday: async () => spent,
    record: async (row) => {
      rows.push(row);
    },
  };
}

function okReply(): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1000, completion_tokens: 1000 } }),
    { status: 200 },
  );
}

const input: ChatInput = {
  userId: "00000000-0000-4000-8000-000000000001",
  model: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
  intensity: "fast",
  messages: [{ role: "user", content: "hi" }],
};

function liveDeps(env: Record<string, string>, fetchSpy: ProviderDeps["fetch"]): ProviderDeps {
  return { env, fetch: fetchSpy, sleep: async () => {} };
}

describe("budget guard", () => {
  test("an over-cap built-in call makes no fetch and gives the plain message", async () => {
    const spy = mock(async () => okReply());
    const ledger = memoryLedger(5);
    const err = await chatWithBudget(input, { ledger, deps: liveDeps({ DEEPINFRA_API_KEY: KEY }, spy) }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(BudgetError);
    expect((err as Error).message).toBe(BUDGET_USED_UP);
    expect(spy).toHaveBeenCalledTimes(0);
    expect(ledger.rows).toHaveLength(0);
  });

  test("an under-cap built-in call runs and is recorded with its cost", async () => {
    const spy = mock(async () => okReply());
    const ledger = memoryLedger(0);
    const out = await chatWithBudget(input, { ledger, deps: liveDeps({ DEEPINFRA_API_KEY: KEY }, spy) });
    expect(out.text).toBe("ok");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(ledger.rows).toHaveLength(1);
    expect(ledger.rows[0]?.costUsd).toBe(0.0008);
    expect(ledger.rows[0]?.byok).toBe(false);
  });

  test("BYOK calls are recorded at cost 0 and never blocked by the cap", async () => {
    const spy = mock(async () => okReply());
    const ledger = memoryLedger(1_000);
    const deps = liveDeps({ DEEPINFRA_API_KEY: KEY, TEMPO_AI_DAILY_BUDGET_USD: "1" }, spy);
    deps.resolveUserEndpoint = async () => ({
      provider: "custom",
      baseUrl: "https://llm.example.com/v1",
      apiKey: "user-key",
      byok: true,
    });
    const out = await chatWithBudget(input, { ledger, deps });
    expect(out.byok).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(ledger.rows[0]).toMatchObject({ byok: true, costUsd: 0, provider: "custom" });
  });

  test("an unknown model price uses the fallback and sets the flag", async () => {
    const ledger = memoryLedger(0);
    const out = await chatWithBudget({ ...input, model: "unpriced-model" }, {
      ledger,
      deps: { ...liveDeps({ DEEPINFRA_API_KEY: KEY }, async () => okReply()), resolveUserEndpoint: async () => ({ byok: true, baseUrl: "https://llm.example.com", provider: "custom", apiKey: KEY }) },
    });
    expect(out.priceKnown).toBe(false);
    expect(ledger.rows[0]?.priceKnown).toBe(false);
  });

  test("fake mode is recorded at cost 0 and never checks the cap", async () => {
    const ledger = memoryLedger(1_000);
    const out = await chatWithBudget(input, {
      ledger,
      deps: liveDeps({ AI_PROVIDER: "fake" }, async () => okReply()),
    });
    expect(out.provider).toBe("fake");
    expect(ledger.rows[0]?.costUsd).toBe(0);
  });

  test("the cap reads TEMPO_AI_DAILY_BUDGET_USD and defaults to 5", () => {
    expect(dailyCapUsd({})).toBe(5);
    expect(dailyCapUsd({ TEMPO_AI_DAILY_BUDGET_USD: "2.5" })).toBe(2.5);
    expect(dailyCapUsd({ TEMPO_AI_DAILY_BUDGET_USD: "lots" })).toBe(5);
  });
});

test("an answer with half a count costs all that was set aside", async () => {
  const ledger = memoryLedger(0);
  const reply = async () => Response.json({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1000 } });
  await chatWithBudget(input, { ledger, deps: liveDeps({ DEEPINFRA_API_KEY: KEY }, reply) });
  expect(ledger.rows[0].costUsd).toBe(estimateUsd(input, input.model!));
});
test("a stopped practice question is not written down", async () => {
  const ledger = memoryLedger(0);
  await expect(chatWithBudget({ ...input, signal: AbortSignal.abort() }, { ledger, deps: liveDeps({ AI_PROVIDER: "fake" }, async () => okReply()) })).rejects.toMatchObject({ name: "AbortError" });
  expect(ledger.rows).toHaveLength(0);
});

test("unpriced built-in picks and defaults never reach the provider", async () => {
  for (const model of ["unlisted", "fake", undefined]) {
    const spy = mock(async () => okReply());
    const deps = liveDeps({ DEEPINFRA_API_KEY: KEY, TEMPO_DEFAULT_MODEL: "unlisted" }, spy);
    await expect(chatWithBudget({ ...input, model }, { ledger: memoryLedger(0), deps })).rejects.toMatchObject({ code: "no_provider" });
    expect(spy).toHaveBeenCalledTimes(0);
  }
});
