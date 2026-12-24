// Daily budget guard and usage ledger for Tempo model calls (TRD §4.2).
// Every op calls `chatWithBudget`, never `chat` directly:
// built-in calls are refused above TEMPO_AI_DAILY_BUDGET_USD (default 5),
// BYOK calls are recorded at cost 0 and never blocked.
import { agentSession } from "../access/visit";
import { priceFor } from "./prices";
import {
  type ChatInput,
  type ChatOutput,
  chat,
  INTENSITY_SETTINGS,
  isFakeMode,
  type ProviderDeps,
} from "./provider";

export const BUDGET_USED_UP = "Today's built-in AI budget is used up. Add your own key or try tomorrow.";
export const DEFAULT_DAILY_BUDGET_USD = 5;

export class BudgetError extends Error {
  readonly code = "budget" as const;
  constructor() {
    super(BUDGET_USED_UP);
    this.name = "BudgetError";
  }
}

export type UsageRow = {
  userId: string | null;
  app: string;
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  byok: boolean;
  priceKnown: boolean;
};

/** `ok: false` means an agent account has no room left today. `hold` is the money set aside for one call. */
export type Room = { ok: boolean; hold: string | null };
export type Ledger = {
  spentToday(app: string): Promise<number>;
  /** `estimate` is for the fake model: check the agent account's own limit and record, in one step. */
  record(row: UsageRow, extra?: { hold?: string | null; estimate?: number }): Promise<{ ok: boolean } | void>;
  /** Checks an agent account's own limit and sets the money aside, in one step. Everyone else always has room. */
  reserve?(userId: string, usd: number): Promise<Room>;
  release?(hold: string): Promise<void>;
};

type Rpc = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

/** The ledger backed by the `ai_budget` database function (service role only). */
export function rpcLedger(db: Rpc, session: () => Promise<string | null> = agentSession): Ledger {
  // The visit of an agent account that asks. It pays, also when another device is busy at the same moment.
  const visit = async () => {
    const hash = await session();
    return hash ? { session: hash } : {};
  };
  return {
    async spentToday(app) {
      const out = await db("ai_budget", { op: "spent_today", a: { app } });
      const usd = Number(out.usd);
      return Number.isFinite(usd) ? usd : 0;
    },
    async reserve(userId, usd) {
      const out = await db("ai_budget", { op: "reserve", a: { user_id: userId, usd, ...(await visit()) } });
      return { ok: out.ok === true, hold: typeof out.hold === "string" ? out.hold : null };
    },
    async release(hold) {
      await db("ai_budget", { op: "release", a: { hold } });
    },
    async record(row, extra = {}) {
      const out = await db("ai_budget", {
        op: "record",
        a: {
          user_id: row.userId ?? "",
          app: row.app,
          provider: row.provider,
          model: row.model,
          tokens_in: row.tokensIn,
          tokens_out: row.tokensOut,
          cost_usd: row.costUsd,
          byok: row.byok,
          price_known: row.priceKnown,
          ...(extra.hold && { hold: extra.hold }),
          ...(extra.estimate !== undefined && { estimate: extra.estimate, ...(await visit()) }),
        },
      });
      return { ok: out.ok !== false };
    },
  };
}

export function dailyCapUsd(env: Record<string, string | undefined>): number {
  const raw = env.TEMPO_AI_DAILY_BUDGET_USD;
  if (raw === undefined || raw.trim() === "") return DEFAULT_DAILY_BUDGET_USD;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_DAILY_BUDGET_USD;
}

/** Added to every prompt for what the provider wraps around the messages. */
const MESSAGE_OVERHEAD = 200;
/**
 * An upper bound of the prompt in tokens: one for each two characters. Letters outside plain English often take a
 * token each, so size in bytes is counted, which is the same thing for English and more for the rest.
 */
const promptTokens = (input: ChatInput) =>
  Math.ceil(input.messages.reduce((n, m) => n + Buffer.byteLength(m.content), 0) / 2) + MESSAGE_OVERHEAD;

/** The most this call can cost: that prompt in, and all the tokens the answer may use. Rounded up, never down. */
export function estimateUsd(input: ChatInput, model: string): number {
  const price = priceFor(model);
  const outTokens = input.maxTokens ?? INTENSITY_SETTINGS[input.intensity].maxTokens;
  const usd = (promptTokens(input) * price.inPer1k + outTokens * price.outPer1k) / 1000;
  // The small step back keeps 40.000000001 from becoming 41.
  return Math.ceil(usd * 10_000 - 1e-6) / 10_000;
}

export type BudgetOptions = {
  ledger: Ledger;
  deps?: ProviderDeps;
  app?: string;
};

const liveEnvDeps = (): ProviderDeps => ({
  env: process.env,
  fetch: (url, init) => fetch(url, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

export async function chatWithBudget(input: ChatInput, options: BudgetOptions): Promise<ChatOutput> {
  const deps = options.deps ?? liveEnvDeps();
  const app = options.app ?? "tempo";
  const model = input.model ?? deps.env.TEMPO_DEFAULT_MODEL ?? "fake";
  const fake = isFakeMode(deps.env);
  let routed = deps;
  let hold: string | null = null;
  if (!fake) {
    const own = deps.resolveUserEndpoint ? await deps.resolveUserEndpoint(input.userId, model) : null;
    // Resolve once, so the guard and the call agree on BYOK.
    routed = { ...deps, resolveUserEndpoint: async () => own };
    if (!own) {
      const estimate = estimateUsd(input, model);
      const spent = await options.ledger.spentToday(app);
      if (spent + estimate > dailyCapUsd(deps.env)) throw new BudgetError();
      // An agent account's own limit, on top of the site's. Two calls at one moment cannot both take the last cent.
      if (input.userId && options.ledger.reserve) {
        const room = await options.ledger.reserve(input.userId, estimate);
        if (!room.ok) throw new BudgetError();
        hold = room.hold;
      }
    }
  }
  if (fake) {
    // Nothing is spent, so the check and the row are one step, before the answer is made. The tokens are the estimate's,
    // and an agent account is charged the price of an unknown model, so its limit can be tried.
    const row = { userId: input.userId || null, app, provider: "fake", model: input.model ?? "fake" };
    const recorded = await options.ledger.record(
      { ...row, tokensIn: promptTokens(input), tokensOut: 0, costUsd: 0, byok: false, priceKnown: true },
      { estimate: estimateUsd(input, "practice") }
    );
    if (recorded && !recorded.ok) throw new BudgetError();
    return chat(input, routed);
  }
  let out: ChatOutput;
  try {
    out = await chat(input, routed);
  } catch (error) {
    // If this fails too, the money stays set aside until the day ends.
    if (hold) await options.ledger.release?.(hold).catch(() => {});
    throw error;
  }
  await options.ledger.record(
    {
      userId: input.userId || null,
      app,
      provider: out.provider,
      model: out.model,
      tokensIn: out.tokensIn,
      tokensOut: out.tokensOut,
      costUsd: out.byok ? 0 : out.costUsd,
      byok: out.byok,
      priceKnown: priceFor(out.model).known,
    },
    hold ? { hold } : undefined
  );
  return out;
}
