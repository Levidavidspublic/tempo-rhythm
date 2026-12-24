// Daily budget guard and usage ledger for Tempo model calls (TRD §4.2).
// Every op calls `chatWithBudget`, never `chat` directly:
// built-in calls are refused above TEMPO_AI_DAILY_BUDGET_USD (default 5),
// BYOK calls are recorded at cost 0 and never blocked.
import { costOf, priceFor } from "./prices";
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
export function rpcLedger(db: Rpc): Ledger {
  return {
    async spentToday(app) {
      const out = await db("ai_budget", { op: "spent_today", a: { app } });
      const usd = Number(out.usd);
      return Number.isFinite(usd) ? usd : 0;
    },
    async reserve(userId, usd) {
      const out = await db("ai_budget", { op: "reserve", a: { user_id: userId, usd } });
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
          ...(extra.estimate !== undefined && { estimate: extra.estimate }),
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

/** A safe upper estimate: the whole prompt in, the intensity's max tokens out. */
export function estimateUsd(input: ChatInput, model: string): number {
  const promptTokens = Math.ceil(input.messages.reduce((n, m) => n + m.content.length, 0) / 4);
  const outTokens = input.maxTokens ?? INTENSITY_SETTINGS[input.intensity].maxTokens;
  return costOf(model, promptTokens, outTokens);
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
  let out: ChatOutput;
  try {
    out = await chat(input, routed);
  } catch (error) {
    // If this fails too, the money stays set aside until the day ends.
    if (hold) await options.ledger.release?.(hold).catch(() => {});
    throw error;
  }
  const recorded = await options.ledger.record(
    {
      userId: input.userId || null,
      app,
      provider: out.provider,
      model: out.model,
      tokensIn: out.tokensIn,
      tokensOut: out.tokensOut,
      costUsd: out.byok ? 0 : out.costUsd,
      byok: out.byok,
      priceKnown: out.provider === "fake" ? true : priceFor(out.model).known,
    },
    // The fake model costs nothing to ask, so its answer waits for the check. The price is the one of an unknown model.
    fake ? { estimate: estimateUsd(input, "practice") } : hold ? { hold } : undefined
  );
  if (recorded && !recorded.ok) throw new BudgetError();
  return out;
}
