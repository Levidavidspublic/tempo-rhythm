// Site period and daily budget guard and usage ledger for Tempo model calls (TRD §4.2).
// Every op calls `chatWithBudget`, never `chat` directly:
// Without a configured period, TEMPO_AI_DAILY_BUDGET_USD (default 5) still applies.
// Personal keys have their own estimates and optional day and month ceilings.
import { answerRequest, jobAccess, KeyFailure, sourceOf } from "./job-provider";
import { allowed, NoticeRequired } from "../server/first-words";
import { agentSession } from "../access/visit";
import { withoutMedicineIn } from "./dose";
import { HELP_MARK, markOf, MarkError, stampDose } from "./dose-lines";
import { FALLBACK_PER_1K, priceFor } from "./prices";
import { keyStop, type Stop, stopOf } from "./stops";
import {
  buildChatBody,
  type ChatInput,
  type ChatOutput,
  type Endpoint,
  chat,
  INTENSITY_SETTINGS,
  isFakeMode,
  ProviderError,
  type ProviderDeps,
} from "./provider";

export const BUDGET_USED_UP = "Today's built-in AI budget is used up. Add your own key or try tomorrow.";
export const DEFAULT_DAILY_BUDGET_USD = 5;

export class BudgetError extends Error {
  readonly code = "budget" as const;
  constructor(period = false, personal = false, readonly stop?: Stop) {
    super(stop ? stop.text : personal
      ? "Coach is resting. Your personal key limit cannot cover this answer. Nothing is lost."
      : period
        ? "Coach is resting. Nothing is lost. Lists, reminders, focus, calm and crisis help still work."
        : BUDGET_USED_UP);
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
  /** Site charge only. A null personal estimate means the price is unknown. */
  costUsd: number;
  ownEstimateUsd?: number | null;
  byok: boolean;
  priceKnown: boolean;
  /** What counts toward the limits of the key, also when its price is not known. */
  countedUsd?: number;
};
/** The key that pays, and the most this call counts toward its limits. */
export type PayingKey = { id: string; version?: number; usd: number };

/** `ok: false` means there is no room left today, on the site or for an agent account. `hold` is the money set aside. */
export type Room = { ok: boolean; hold: string | null; period?: boolean; why?: unknown };
type Site = { app: string; cap: number; maximum?: number; feature?: string };
export type Ledger = {
  /** The offline budget proof has a synthetic account as well as a synthetic balance. */
  readReceipt?: (u: string) => Promise<Record<string, unknown>>;
  spentToday(app: string): Promise<number>;
  /** `estimate` is for the fake model: check the agent account's own limit and record, in one step. */
  record(row: UsageRow, extra?: { hold?: string | null; estimate?: number; monthly?: true }): Promise<{ ok: boolean } | void>;
  /** Checks the site's limit (`cap`) and an agent account's own, and sets the money aside, in one step for both. */
  reserve?(userId: string, usd: number, site: Site): Promise<Room>;
  reserveOwn?(userId: string, app: string, provider: string, model: string, maximum?: number, key?: PayingKey): Promise<Room>;
  release?(hold: string, personal?: boolean): Promise<void>;
};

type Rpc = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

// Only the server sees push targets. The persistent notices are also in the admin view.
export async function budgetRpc(db: Rpc, op: string, a: Record<string, unknown>) {
  const { alerts, ...result } = await db("ai_budget", { op, a });
  if (Array.isArray(alerts) && alerts.length) {
    const { tellAdmins } = await import("../access/session");
    await Promise.all(alerts.map(alert => tellAdmins(alert, db)));
  }
  return result;
}

/** Integer nanodollars per token. Avoid the daily ledger's four-place rounding on small answers. */
function priced(model: string, input: number, output: number) {
  const p = priceFor(model);
  if (!p.known || !p.inPer1k || !p.outPer1k) return undefined;
  return (input * Math.round(p.inPer1k * 1e6) + output * Math.round(p.outPer1k * 1e6)) / 1e9;
}

/** TRD §4.2: a model without a checked price counts $0.002 for 1,000 tokens. Rounded up, never nothing. */
export const roughUsd = (input: number, output: number) =>
  // The small step back keeps 26.000000001 from becoming 27.
  Math.max(1, Math.ceil((input + output) * FALLBACK_PER_1K * 1000 - 1e-6)) / 1e6;
const accountsOn = () => process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";

// The database resolves the current tier while holding the person's lock.
async function planLimits(userId: string) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_PLANS !== "1") return {};
  const { benefits } = await import("../server/ops/parts/plans");
  return { plans: {
    boss: userId === process.env.TEMPO_PLANS_OWNER_ID,
    paid: process.env.TEMPO_PLANS_CHARGING === "sandbox",
    essential: benefits("essential", process.env).monthlyAiCents,
    voice: benefits("voice", process.env).monthlyAiCents,
  } };
}

// Chat supplies its own gated ledger. Only direct RPC ledgers need the job checks here.
const direct = new WeakMap<Ledger, Rpc>();

/** The ledger backed by the `ai_budget` database function (service role only). */
export function rpcLedger(db: Rpc, session: () => Promise<string | null> = agentSession): Ledger {
  // The visit of an agent account that asks. It pays, also when another device is busy at the same moment.
  const visit = async () => {
    const hash = await session();
    return hash ? { session: hash } : {};
  };
  const ledger: Ledger = {
    async spentToday(app) {
      const out = await db("ai_budget", { op: "spent_today", a: { app } });
      const usd = Number(out.usd);
      return Number.isFinite(usd) ? usd : 0;
    },
    async reserve(userId, usd, { app, cap, maximum, feature }) {
      const args = { user_id: userId, usd, app, cap, maximum, feature, ...(await visit()) };
      const monthly = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" && feature !== "jobs" && feature !== "rooms";
      const out = await budgetRpc(db, "reserve", monthly ? { ...args, meter: "monthly",
        ...(await planLimits(userId)) } : args);
      const hold = typeof out.hold === "string" ? out.hold : null;
      return { ok: out.ok === true && hold !== null, hold, period: out.period === true };
    },
    async reserveOwn(userId, app, provider, model, maximum, key) {
      const out = await budgetRpc(db, "reserve_own", { user_id: userId, app, provider, model, maximum, ...(key && { key }) });
      const hold = typeof out.hold === "string" ? out.hold : null;
      return { ok: out.ok === true && hold !== null, hold, ...(out.why !== undefined && { why: out.why }) };
    },
    async release(hold, personal) {
      await budgetRpc(db, personal ? "release_own" : "release", { hold });
    },
    async record(row, extra = {}) {
      const out = await budgetRpc(db, "record", {
        user_id: row.userId ?? "",
        app: row.app,
        provider: row.provider,
        model: row.model,
        tokens_in: row.tokensIn,
        tokens_out: row.tokensOut,
        cost_usd: row.costUsd,
        own_estimate_usd: row.ownEstimateUsd,
        ...(row.countedUsd !== undefined && { counted_usd: row.countedUsd }),
        ...(extra.monthly && { meter: "monthly" }),
        exact_usd: row.tokensIn > 0 ? priced(row.model, row.tokensIn, row.tokensOut) : undefined,
        byok: row.byok,
        price_known: row.priceKnown,
        ...(extra.hold && { hold: extra.hold }),
        ...(extra.estimate !== undefined && { estimate: extra.estimate, ...(await visit()) }),
      });
      return { ok: out.ok !== false };
    },
  };
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" || process.env.NEXT_PUBLIC_TEMPO_PART_CONTROLS === "1")
    direct.set(ledger, db);
  return ledger;
}

export function dailyCapUsd(env: Record<string, string | undefined>): number {
  const raw = env.TEMPO_AI_DAILY_BUDGET_USD;
  if (raw === undefined || raw.trim() === "") return DEFAULT_DAILY_BUDGET_USD;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_DAILY_BUDGET_USD;
}

/** What is really sent. Every call to a model goes through chatWithBudget, so every one has the medicine rule (dose.ts). */
const withRule = (input: ChatInput): ChatInput => ({ ...input, messages: stampDose(input.messages) });
/** The prompt in tokens, at most: one for each byte of everything that is sent. A token is never less than a byte. */
const promptTokens = (input: ChatInput, model: string) =>
  Buffer.byteLength(JSON.stringify(buildChatBody(withRule(input), model, true)));

/** The most one call can cost: that prompt in, and all the tokens the answer may use. Rounded up, never down. */
export function estimateUsd(input: ChatInput, model: string): number {
  const price = priceFor(model);
  const outTokens = input.maxTokens ?? INTENSITY_SETTINGS[input.intensity].maxTokens;
  const usd = (promptTokens(input, model) * price.inPer1k + outTokens * price.outPer1k) / 1000;
  // The small step back keeps 40.000000001 from becoming 41.
  return Math.ceil(usd * 10_000 - 1e-6) / 10_000;
}

export type BudgetOptions = {
  ledger: Ledger;
  deps?: ProviderDeps;
  app?: string;
  feature?: string;
  /** Static operation names only. Never derive a log label from messages. */
  tag?: "hobby-path" | "hobby-week" | "suggest-day" | "plan-day";
  ownOnly?: boolean;
  /** Only for a job. */
  keepsMedicine?: true;
  /** Told of a mark the moment the model gives it. The error itself comes after the usage is written. */
  marked?: (error: MarkError) => void;
};

const liveEnvDeps = (): ProviderDeps => ({
  env: process.env,
  fetch: (url, init) => fetch(url, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

/** The connection was never made, so nobody can have answered. After any other failure someone may have. */
const NEVER_SENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ConnectionRefused"]);
function neverSent(error: unknown): boolean {
  const { code, cause } = (error ?? {}) as { code?: unknown; cause?: { code?: unknown } };
  return NEVER_SENT.has(String(code)) || NEVER_SENT.has(String(cause?.code));
}

function jobChecks(input: ChatInput, options: BudgetOptions) {
  const db = direct.get(options.ledger);
  const feature = options.feature;
  // Agent work checks only the key that pays for it.
  const agents = feature === "jobs" || feature === "rooms";
  if (!db || (agents && !accountsOn())) return;
  return async (own: Endpoint | null, maximum?: number) => {
    if (agents && !own) return;
    try {
      if (accountsOn()) {
        const access = await jobAccess(db, input.userId, own, maximum);
        if (access !== true) throw new BudgetError(true, !!own, keyStop(access ?? (agents && "removed")));
      }
      if (agents || process.env.NEXT_PUBLIC_TEMPO_PART_CONTROLS !== "1") return;
      const { authorize, unpriced } = await import("../server/ops/parts/controls");
      const { callers } = await import("../parts/controls/table");
      const code = feature === undefined ? (input.once ? "COACH" : "WRITE")
        : callers[`server/ops/flow/${feature}` as keyof typeof callers];
      if (!code) throw new BudgetError(true);
      // authorize checks consent and targets before reserving. Bind its versioned
      // reservation to this attempt's actual maximum instead of the example cent.
      const charge: Rpc = async (name, args) => {
        if (args.op === "reserve") {
          const cents = Math.max(1, Math.ceil((maximum ?? 0) * 100));
          return db(name, { ...args, a: { ...(args.a as object), cents } });
        }
        const row = await db(name, args);
        if (maximum === undefined && row.values) unpriced(row.values as Record<string, string>, code);
        return row;
      };
      const sources = new Set<string>();
      if (code === "SCREEN") sources.add("files I add");
      if (code === "WRITE" && !feature) sources.add("pages");
      for (const m of input.messages) {
        if (m.role === "assistant") sources.add("memory");
        if (m.role !== "system") continue;
        if (/^(<<<TASKS|Between the DAY|Between the MEMORY)|Projects the person already has/.test(m.content))
          sources.add("tasks");
        if (/^(Between the DAY|Checked calendar facts)/.test(m.content)) sources.add("calendar");
        if (m.content.startsWith("<<<TODAY")) {
          if (/^(Calendar |All day: |FREE )/m.test(m.content)) sources.add("calendar");
          if (/^Planned /m.test(m.content)) sources.add("tasks");
          if (/^Mood: /m.test(m.content)) sources.add("habits and goals");
        }
        if (m.content.startsWith("Between the MEMORY") && /^Page: /m.test(m.content)) sources.add("pages");
        if (/^(<<<MEMORY|<<<SKILLS|Between the WORDS|Between the MEMORY)/.test(m.content)) sources.add("memory");
      }
      await authorize(charge, input.userId, code, {
        input, sources: [...sources], remember: false,
        action: ["PLAN", "DUMP", "WRITE"].includes(code) ? "propose" : "answer",
      });
    } catch (error) {
      throw refusedBy(options.ledger, own, true, stopOf(error));
    }
  };
}

/**
 * Lists, plans, jobs and rooms can take Tempo for one time when a key cannot pay, so there it is a failure of the key.
 * The chat has a ledger of its own, and a button for the setting.
 */
function refusedBy(ledger: Ledger, own: Endpoint | null, period?: boolean, stop?: Stop) {
  return own && stop && stop.place !== "controls" && direct.has(ledger)
    ? new KeyFailure({ stop }) : new BudgetError(period, !!own, stop);
}

/**
 * One question can be sent more than once: again after a timeout, or to the next provider. So the money is set aside
 * here, for each time, just before it goes out. A refused one is never sent.
 */
function payFirst(deps: ProviderDeps, ledger: Ledger, userId: string, app: string, usd: number, feature: string, own: Endpoint | null,
  check: ReturnType<typeof jobChecks>) {
  const cap = dailyCapUsd(deps.env);
  const state: { refused: unknown; hold: string | null; maximum?: number } = { refused: null, hold: null };
  async function free() {
    // If release fails, the full reservation continues to count.
    if (state.hold) await ledger.release?.(state.hold, !!own).catch(() => {});
    state.hold = null;
  }
  const send: ProviderDeps["fetch"] = async (url, init) => {
    // The provider code takes any error for a server that is down, and tries the next one.
    if (state.refused) throw state.refused;
    // An earlier send that may have been answered keeps its money.
    state.hold = null;
    try {
      if (own || ledger.reserve) {
        // Measure the final wire body after clock refresh on every attempt.
        // Personal estimates use the model table. Site holds require the checked DeepInfra endpoint.
        const wire = String(init.body);
        const body = JSON.parse(wire);
        // A small compressed picture can still use the full guide image allowance.
        const pictures = body.messages.filter((m: { content: unknown }) => Array.isArray(m.content)).length;
        const maximum = (own || url.startsWith("https://api.deepinfra.com/")) &&
          Number.isSafeInteger(body.max_tokens) && body.max_tokens > 0
          ? priced(body.model, Buffer.byteLength(wire) + pictures * 3000, body.max_tokens) : undefined;
        state.maximum = maximum;
        const most = Number(body.max_tokens ?? body.max_completion_tokens);
        const key = accountsOn() && own?.key ? { id: own.key.id, version: own.key.version,
          usd: maximum ?? roughUsd(Buffer.byteLength(wire) + pictures * 3000, most > 0 ? most : 8000) } : undefined;
        await check?.(own, own ? maximum : maximum ?? usd);
        // Offline ledgers may only collect rows. The RPC ledger always reserves.
        if (!own || ledger.reserveOwn) {
          const room = own
            ? await ledger.reserveOwn!(userId, app, own.provider, body.model, maximum, key)
            : await ledger.reserve!(userId, usd, { app, cap, maximum, feature });
          if (!room.ok || !room.hold) throw refusedBy(ledger, own, room.period, keyStop(room.why));
          state.hold = room.hold;
        }
      } else if ((await ledger.spentToday(app)) + usd > cap) throw new BudgetError();
    } catch (error) {
      // No room, or a ledger that did not answer.
      state.refused = error;
      throw error;
    }
    if (init.signal?.aborted) {
      // Stopped while the money was set aside. It never went out, so it costs nothing.
      await free();
      init.signal.throwIfAborted();
    }
    let response: Response;
    try {
      response = await (own?.send ?? deps.fetch)(url, init);
    } catch (error) {
      if (neverSent(error)) await free();
      throw error;
    }
    // The provider said no. That costs nothing.
    if (!response.ok) await free();
    return response;
  };
  return { state, send };
}

function markIn(out: ChatOutput): MarkError | null {
  const mark = markOf(out.text);
  return mark && new MarkError(mark === HELP_MARK ? "help" : "medicine");
}
/** The second layer: the model says that this is about a medicine. It was paid for, and nobody gets the answer. */
function unmarked(out: ChatOutput): ChatOutput {
  const mark = markIn(out);
  if (mark) throw mark;
  return out;
}

/** Every prompt passes here, so here is the one wall: a model does not see a medicine (dose.ts). */
export async function chatWithBudget(given: ChatInput, options: BudgetOptions): Promise<ChatOutput> {
  const receipt = await allowed(given.userId, options.ledger.readReceipt).catch(() => null);
  if (receipt === null) throw new ProviderError("unavailable");
  if (!receipt) throw new NoticeRequired();
  const deps = options.deps ?? liveEnvDeps();
  const pick = !isFakeMode(deps.env) && deps.select ? await deps.select(given.userId, given.intensity) : undefined;
  if (pick?.model || pick?.intensity) {
    const original = given;
    given = { ...original, model: pick.model, intensity: pick.intensity ?? original.intensity,
      get messages() { return original.messages; } };
  }
  // Read the caller's current messages each time. Reuse this call's filtered
  // snapshot only while the messages are unchanged, including across awaits.
  let snapshot: ChatInput["messages"] = [];
  let filtered: ChatInput["messages"] | undefined;
  const input: ChatInput = options.keepsMedicine ? given : {
    ...given,
    get messages() {
      const current = given.messages;
      if (!filtered || snapshot.length !== current.length || snapshot.some((m, i) =>
        m.role !== current[i].role || m.content !== current[i].content || m.own !== current[i].own || m.picture !== current[i].picture
      )) {
        snapshot = current.map(m => ({ ...m }));
        filtered = withoutMedicineIn(snapshot);
      }
      return filtered;
    },
  };
  const app = options.app ?? "tempo";
  const model = input.model ?? deps.env.TEMPO_DEFAULT_MODEL ?? "fake";
  const check = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" || process.env.NEXT_PUBLIC_TEMPO_PART_CONTROLS === "1"
    ? jobChecks(input, options) : undefined;
  if (isFakeMode(deps.env)) {
    input.signal?.throwIfAborted();
    // Nothing is spent, so the check and the row are one step, before the answer is made. The tokens are the estimate's,
    // and an agent account is charged the price of an unknown model, so its limit can be tried.
    const row = { userId: input.userId || null, app, provider: "fake", model: input.model ?? "fake" };
    await check?.(null, 0.01);
    const recorded = await options.ledger.record(
      { ...row, tokensIn: promptTokens(input, model), tokensOut: 0, costUsd: 0, byok: false, priceKnown: true },
      { estimate: estimateUsd(input, "practice") }
    );
    if (recorded && !recorded.ok) throw new BudgetError();
    return unmarked(await chat(withRule(input), deps));
  }
  const own = pick ? pick.endpoint ?? null : deps.resolveUserEndpoint ? await deps.resolveUserEndpoint(input.userId, model) : null;
  if ((options.ownOnly && !own) || (own && !own.byok)) throw new ProviderError("no_provider");
  const most = estimateUsd(input, model);
  const paid = payFirst(deps, options.ledger, input.userId, app, most, options.feature ?? "coach", own, check);
  const started = Date.now();
  let out: ChatOutput;
  try {
    // The own key is resolved once, so the guard and the call agree on it.
    out = await chat(withRule(input), {
      ...deps,
      resolveUserEndpoint: async () => own && { ...own, send: paid.send },
      fetch: paid.send,
      reserved: !!options.ledger.reserve,
    });
  } catch (error) {
    if (paid.state.refused) throw paid.state.refused;
    if (pick?.endpoint && !input.signal?.aborted) throw new KeyFailure(error);
    throw error;
  }
  if (out.cut && input.json) {
    console.warn(JSON.stringify({
      feature: options.feature ?? "coach", tag: options.tag ?? "json", event: "cut",
      tokensOut: out.tokensOut, ms: Date.now() - started,
    }));
  }
  const mark = markIn(out);
  if (mark) options.marked?.(mark);
  // An answer always has a cost. When the provider does not count it, all that was set aside is charged.
  const uncounted = out.tokensIn + out.tokensOut === 0;
  const hold = paid.state.hold;
  const personal = uncounted ? paid.state.maximum : priced(out.model, out.tokensIn, out.tokensOut);
  const monthly = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" && !out.byok &&
    options.feature !== "jobs" && options.feature !== "rooms";
  const saved = await options.ledger.record(
    {
      userId: input.userId || null,
      app,
      provider: out.provider,
      model: out.model,
      tokensIn: out.tokensIn,
      tokensOut: out.tokensOut,
      costUsd: out.byok ? 0 : uncounted ? most : out.costUsd,
      ...(out.byok && { ownEstimateUsd: personal ?? null }),
      ...(out.byok && accountsOn() && !uncounted && { countedUsd: personal ?? roughUsd(out.tokensIn, out.tokensOut) }),
      byok: out.byok,
      priceKnown: out.byok ? personal !== undefined : priceFor(out.model).known,
    },
    hold ? { hold, ...(monthly && { monthly: true as const }) } : undefined
  );
  if (mark) throw mark;
  if (out.byok && saved && !saved.ok) throw new BudgetError(false, true);
  // Half a JSON is no answer, also when it can be read. It was paid for all the same.
  if (out.cut && input.json) throw new ProviderError("bad_response");
  const request = answerRequest.getStore();
  if (request) request.source = sourceOf(out, input.intensity);
  return out;
}
