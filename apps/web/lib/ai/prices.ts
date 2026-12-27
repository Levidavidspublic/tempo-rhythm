// Model prices and capabilities for the Tempo AI provider (TRD §4.2).
// Prices are USD per 1,000 tokens. Only add a price you have checked on the
// provider's own price page. A model that is not listed uses the fallback
// price and is flagged with `known: false`, so the budget stays safe.

export type ModelInfo = {
  /** USD per 1,000 input tokens. */
  inPer1k: number;
  /** USD per 1,000 output tokens. */
  outPer1k: number;
  /** false when the model rejects `reasoning_effort`. Unknown models are tried with it. */
  reasoning?: boolean;
};

/** TRD §4.2: unknown price is treated as $0.002 per 1K tokens and flagged. */
export const FALLBACK_PER_1K = 0.002;

export const MODEL_INFO: Readonly<Record<string, ModelInfo>> = {
  fake: { inPer1k: 0, outPer1k: 0, reasoning: true },
  // DeepInfra, checked on 23 December 2026: $0.20 per million tokens in, $0.60 out.
  "deepseek-ai/DeepSeek-V4.1-Flash-1214": { inPer1k: 0.0002, outPer1k: 0.0006 },
};

export type PriceLookup = {
  inPer1k: number;
  outPer1k: number;
  known: boolean;
  reasoning: boolean;
};

export function priceFor(model: string): PriceLookup {
  const info = Object.hasOwn(MODEL_INFO, model) ? MODEL_INFO[model] : undefined;
  if (!info) {
    return { inPer1k: FALLBACK_PER_1K, outPer1k: FALLBACK_PER_1K, known: false, reasoning: true };
  }
  return {
    inPer1k: info.inPer1k,
    outPer1k: info.outPer1k,
    known: true,
    reasoning: info.reasoning !== false,
  };
}

/** Cost in USD, rounded to 4 decimals (matches `numeric(10,4)` in `ai_usage`). */
export function costOf(model: string, tokensIn: number, tokensOut: number): number {
  const p = priceFor(model);
  const raw = (tokensIn / 1000) * p.inPer1k + (tokensOut / 1000) * p.outPer1k;
  return Math.round(raw * 10_000) / 10_000;
}
