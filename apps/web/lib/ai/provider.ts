// One provider module for every Tempo model call (TRD §4.1).
// Native fetch to OpenAI-compatible endpoints. No vendor SDK (HARD_RULES §2).
// Order: the user's own key for the chosen model (BYOK, P04), else built-in.
// Tests and e2e use the fake provider (AI_PROVIDER=fake or NODE_ENV=test).
import type { AnswerKey } from "./models";
import { pictureModels } from "../guide/models";
import { EMBED_DIM, fakeChat, fakeEmbed } from "./fake-provider";
import { markOf } from "./dose-lines";
import { wholeSentences } from "./cut";
import { costOf, priceFor } from "./prices";

export type Intensity = "fast" | "think" | "super";
export const INTENSITIES: readonly Intensity[] = ["fast", "think", "super"];

export type Picture = { type: "image/png" | "image/jpeg" | "image/webp"; data: string };
/** `own`: the person's words in `content` that route() let through (dose.ts). They go out as typed, and `own` itself is never sent. */
export type ChatMessage =
  | { role: "system" | "user" | "assistant"; content: string; own?: string; picture?: never }
  | { role: "user"; content: string; own?: string; picture: Picture };

const hasPicture = (input: ChatInput) => input.messages.some((m) => m.picture !== undefined);


export type ChatInput = {
  userId: string;
  /** Model id. Defaults to TEMPO_DEFAULT_MODEL. */
  model?: string;
  intensity: Intensity;
  messages: ChatMessage[];
  json?: boolean;
  /** A short, fixed-format answer on a model that supports disabling thinking. */
  directAnswer?: boolean;
  /** The caller owns the retry budget. No extra sends, including failover. */
  singleAttempt?: boolean;
  tool?: { name: string; description: string; parameters: object };
  /** Pin the provider and intensity. Only a tool follow-up allows a transient retry. */
  once?: Pick<ChatOutput, "provider" | "intensityApplied">;
  maxTokens?: number;
  signal?: AbortSignal;
};

export type ChatOutput = {
  toolArguments?: string[];
  text: string;
  model: string;
  provider: string;
  tokensIn: number;
  tokensOut: number;
  /** Cost to Amit in USD. Always 0 for BYOK calls. */
  costUsd: number;
  byok: boolean;
  key?: AnswerKey;
  /** false when the endpoint could not take the intensity field. */
  intensityApplied: boolean;
  /** false when the price came from the fallback in prices.ts. */
  priceKnown: boolean;
  /** The model ran out of room. A plain answer then ends at its last whole sentence; JSON is left as it came. */
  cut?: boolean;
};

export type IntensitySettings = {
  reasoningEffort: "low" | "medium" | "high";
  maxTokens: number;
  timeoutMs: number;
};

/** TRD §4.1 intensity mapping. */
export const INTENSITY_SETTINGS: Readonly<Record<Intensity, IntensitySettings>> = {
  fast: { reasoningEffort: "low", maxTokens: 1_800, timeoutMs: 60_000 },
  think: { reasoningEffort: "medium", maxTokens: 2_000, timeoutMs: 180_000 },
  super: { reasoningEffort: "high", maxTokens: 8_000, timeoutMs: 600_000 },
};

export type Endpoint = {
  provider: string;
  baseUrl: string;
  apiKey: string;
  byok: boolean;
  key?: AnswerKey;
  /** How to reach it, when a plain fetch is not safe enough (byok.ts, a custom address). Only used with byok. */
  send?: (url: string, init: RequestInit) => Promise<Response>;
};

/** Built-in providers, by env name only. The key value never leaves the server. */
export const BUILTIN_PROVIDERS: readonly { provider: string; baseUrl: string; keyName: string }[] = [
  { provider: "deepinfra", baseUrl: "https://api.deepinfra.com/v1/openai", keyName: "DEEPINFRA_API_KEY" },
  { provider: "together", baseUrl: "https://api.together.xyz/v1", keyName: "TOGETHER_API_KEY" },
];

export const EMBED_MODEL = "Qwen/Qwen3-Embedding-8B";

export type ProviderErrorCode =
  | "no_provider"
  | "rate_limited"
  | "unavailable"
  | "timeout"
  | "auth"
  | "bad_request"
  | "bad_response";

const PLAIN: Readonly<Record<ProviderErrorCode, string>> = {
  no_provider: "No AI model is set up yet.",
  rate_limited: "The AI service is busy. Try again in a minute.",
  unavailable: "The AI service is not answering right now. Try again soon.",
  timeout: "The AI took too long to answer. Try again, or pick Fast.",
  auth: "The AI key was not accepted. Check it in Settings.",
  bad_request: "The AI could not take this request.",
  bad_response: "The AI sent back something we could not read. Try again.",
};

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly status?: number;
  constructor(code: ProviderErrorCode, status?: number) {
    super(PLAIN[code]);
    this.name = "ProviderError";
    this.code = code;
    this.status = status;
  }
}

/** A short plain sentence for the UI. Never includes request or key details. */
export function plainError(e: unknown): string {
  if (e instanceof ProviderError) return e.message;
  return PLAIN.unavailable;
}

export type ProviderDeps = {
  select?: (userId: string, defaultIntensity?: Intensity) => Promise<{ model?: string; intensity?: Intensity; endpoint?: Endpoint }>;
  env: Record<string, string | undefined>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
  prepare?: (init: RequestInit) => Promise<RequestInit>;
  reserved?: boolean;
  /** BYOK lookup (P04). Returns the user's own endpoint for this model, or null. */
  resolveUserEndpoint?: (userId: string, model: string) => Promise<Endpoint | null>;
};

const liveDeps: ProviderDeps = {
  env: process.env,
  fetch: (url, init) => fetch(url, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export function isFakeMode(env: Record<string, string | undefined>): boolean {
  return env.AI_PROVIDER === "fake" || env.NODE_ENV === "test";
}

export function builtinEndpoints(env: Record<string, string | undefined>): Endpoint[] {
  const out: Endpoint[] = [];
  for (const p of BUILTIN_PROVIDERS) {
    const apiKey = env[p.keyName];
    if (apiKey) out.push({ provider: p.provider, baseUrl: p.baseUrl, apiKey, byok: false });
  }
  return out;
}

const directFlash = (input: ChatInput, model: string, provider: string) =>
  input.directAnswer === true && provider === "deepinfra" && model === "deepseek-ai/DeepSeek-V4.1-Flash-1214";

/** The request body for one chat call. Exported for tests. */
export function buildChatBody(
  input: ChatInput,
  model: string,
  withReasoning: boolean,
  provider = "deepinfra",
): Record<string, unknown> {
  const s = INTENSITY_SETTINGS[input.intensity];
  const body: Record<string, unknown> = {
    model,
    messages: input.messages.map(({ role, content, picture }) => {
      if (!picture) return { role, content };
      if (role !== "user" || !["image/jpeg", "image/png", "image/webp"].includes(picture.type) ||
          !picture.data || /[^A-Za-z0-9+/=]/.test(picture.data)) throw new ProviderError("bad_request");
      return { role, content: [
        { type: "text", text: content },
        { type: "image_url", image_url: { url: `data:${picture.type};base64,${picture.data}` } },
      ] };
    }),
    max_tokens: input.maxTokens ?? s.maxTokens,
  };
  if (input.tool && !input.once) body.tools = [{ type: "function", function: input.tool }];
  if (withReasoning) body.reasoning_effort = directFlash(input, model, provider) ? "none" : s.reasoningEffort;
  if (input.json) body.response_format = { type: "json_object" };
  return body;
}

function errorFor(status: number): ProviderError {
  if (status === 429) return new ProviderError("rate_limited", status);
  if (status === 401 || status === 403) return new ProviderError("auth", status);
  if (status === 400 || status === 404 || status === 422) return new ProviderError("bad_request", status);
  return new ProviderError("unavailable", status);
}

function retryable(e: ProviderError): boolean {
  return e.code === "rate_limited" || e.code === "timeout" || (e.code === "unavailable" && e.status === 503);
}

type Sent = { ok: true; json: unknown } | { ok: false; error: ProviderError; detail: string };

// Count bytes as they arrive, including for responses without a length header.
const MAX_REPLY_BYTES = 5 * 1024 * 1024;
async function readReply(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let left = response.ok ? MAX_REPLY_BYTES : 2048;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      if (value.byteLength > left || (!response.ok && value.byteLength === left)) {
        void reader.cancel().catch(() => {});
        if (response.ok) throw new ProviderError("bad_response");
        return text + decoder.decode(value.subarray(0, left));
      }
      left -= value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

async function postOnce(
  deps: ProviderDeps,
  ep: Endpoint,
  path: string,
  body: unknown,
  timeoutMs: number,
  signal?: AbortSignal,
  picture = false,
): Promise<Sent> {
  // Stopped before it went out, or in the wait before a second try.
  signal?.throwIfAborted();
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  const onStop = () => ctrl.abort();
  signal?.addEventListener("abort", onStop, { once: true });
  try {
    // Tempo's own keys always go through deps.fetch, where the budget guard counts them.
    const send = (ep.byok && ep.send) || deps.fetch;
    // Direct live calls (including unpriced embeddings) have no reservation.
    if (!ep.byok && !deps.reserved && BUILTIN_PROVIDERS.some(
      p => p.provider === ep.provider && process.env[p.keyName] === ep.apiKey
    )) {
      const { accessRpc } = await import("../access/db");
      const policy = await accessRpc("ai_budget", { op: "enabled", a: {} });
      if (policy.enabled !== false) throw new ProviderError("no_provider");
    }
    const init: RequestInit = {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${ep.apiKey}` },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      redirect: "error",
      cache: "no-store",
    };
    const res = await send(`${ep.baseUrl}${path}`, deps.prepare ? await deps.prepare(init) : init);
    if (!res.ok) {
      if (picture) {
        void res.body?.cancel().catch(() => {});
        return { ok: false, error: errorFor(res.status), detail: "" };
      }
      const detail = await readReply(res).catch(() => "");
      return { ok: false, error: errorFor(res.status), detail: detail.slice(0, 500) };
    }
    try {
      return { ok: true, json: JSON.parse(await readReply(res)) };
    } catch (e) {
      // Stopped, or too slow, in the middle of the answer.
      if (ctrl.signal.aborted) throw e;
      return { ok: false, error: new ProviderError("bad_response", res.status), detail: "" };
    }
  } catch (e) {
    if (signal?.aborted && !picture) throw e;
    if (timedOut) return { ok: false, error: new ProviderError("timeout"), detail: "" };
    return { ok: false, error: new ProviderError("unavailable"), detail: "" };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onStop);
  }
}

/** One call, retried once after 500 ms on 429, 503 or timeout (TRD §4.1). */
async function postWithRetry(
  deps: ProviderDeps,
  ep: Endpoint,
  path: string,
  body: unknown,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Sent> {
  const first = await postOnce(deps, ep, path, body, timeoutMs, signal);
  if (first.ok || !retryable(first.error)) return first;
  await deps.sleep(500);
  return postOnce(deps, ep, path, body, timeoutMs, signal);
}

type Completion = {
  choices?: { message?: { content?: unknown; tool_calls?: { function?: { name?: string; arguments?: unknown } }[] }; finish_reason?: unknown }[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
};

const MAX_ANSWER_CHARS = 40_000;
function readCompletion(json: unknown, tool?: string) {
  const c = json as Completion;
  const choice = c?.choices?.[0];
  // Thinking can use up all the room. That answer is empty, not broken.
  const cut = choice?.finish_reason === "length";
  const calls = choice?.message?.tool_calls;
  const args = !cut && tool && Array.isArray(calls) ? calls.flatMap(call =>
    call?.function?.name === tool && typeof call.function.arguments === "string" ? [call.function.arguments] : []) : [];
  const content = choice?.message?.content ?? (cut || args.length ? "" : undefined);
  if (typeof content !== "string") throw new ProviderError("bad_response");
  const [tin, tout] = [c.usage?.prompt_tokens, c.usage?.completion_tokens].map((n) => Number(n ?? Number.NaN));
  // Half a count is no count: the budget then charges all that was set aside.
  const counted = Number.isSafeInteger(tin) && tin > 0 && Number.isSafeInteger(tout) && tout >= 0;
  return {
    ...(args.length > 0 && { toolArguments: args }),
    text: content.slice(0, MAX_ANSWER_CHARS),
    tokensIn: counted ? tin : 0,
    tokensOut: counted ? tout : 0,
    ...((cut || content.length > MAX_ANSWER_CHARS) && { cut: true }),
  };
}

async function chatOn(deps: ProviderDeps, ep: Endpoint, input: ChatInput, model: string): Promise<ChatOutput> {
  const price = priceFor(model);
  const timeoutMs = Math.min(INTENSITY_SETTINGS[input.intensity].timeoutMs, ep.provider === "custom" ? 12_000 : Infinity);
  const direct = directFlash(input, model, ep.provider);
  let withReasoning = (!ep.byok || direct) && price.reasoning && input.once?.intensityApplied !== false;
  const picture = hasPicture(input);
  const body = buildChatBody(input, model, withReasoning, ep.provider);
  if (ep.provider === "openai") {
    body.max_completion_tokens = body.max_tokens;
    delete body.max_tokens;
  }
  let sent = picture || input.singleAttempt || (input.once && !input.tool)
    ? await postOnce(deps, ep, "/chat/completions", body, timeoutMs, input.signal, picture)
    : await postWithRetry(deps, ep, "/chat/completions", body, timeoutMs, input.signal);
  if (picture && (!sent.ok || input.signal?.aborted))
    throw sent.ok ? new ProviderError("unavailable") : sent.error;
  if (input.singleAttempt && !sent.ok) throw sent.error;
  // The endpoint refused the intensity field: drop it once and say so on the answer.
  if (!input.once && !sent.ok && withReasoning && sent.error.code === "bad_request" && /reasoning/i.test(sent.detail)) {
    withReasoning = false;
    delete body.reasoning_effort;
    sent = await postWithRetry(deps, ep, "/chat/completions", body, timeoutMs, input.signal);
  }
  if (!sent.ok && input.tool && !input.once && sent.error.code === "bad_request") {
    delete body.tools;
    sent = await postOnce(deps, ep, "/chat/completions", body, timeoutMs, input.signal);
  }
  if (!sent.ok) throw sent.error;
  const out = readCompletion(sent.json, input.tool?.name);
  return {
    ...out,
    text: out.cut && !input.json ? markOf(out.text) ?? wholeSentences(out.text) : out.text,
    model,
    provider: ep.provider,
    costUsd: ep.byok ? 0 : costOf(model, out.tokensIn, out.tokensOut),
    byok: ep.byok,
    ...(ep.key && { key: ep.key }),
    intensityApplied: withReasoning,
    priceKnown: price.known,
  };
}

export async function chat(input: ChatInput, deps: ProviderDeps = liveDeps): Promise<ChatOutput> {
  if (isFakeMode(deps.env)) return fakeChat(input);
  const model = input.model ?? deps.env.TEMPO_DEFAULT_MODEL;
  if (!model) throw new ProviderError("no_provider");
  const own = deps.resolveUserEndpoint ? await deps.resolveUserEndpoint(input.userId, model) : null;
  // Pictures never enter the retry, fallback or custom-endpoint paths.
  if (hasPicture(input)) {
    const endpoint = builtinEndpoints(deps.env).find((ep) => ep.provider === "deepinfra");
    if (own || !endpoint || !pictureModels.includes(model)) throw new ProviderError("no_provider");
    if (input.signal?.aborted) throw new ProviderError("unavailable");
    return chatOn(deps, endpoint, input, model);
  }
  const wrongPlace = (ep: Endpoint) => input.once !== undefined && ep.provider !== input.once.provider;
  if (own && wrongPlace(own)) throw new ProviderError("no_provider");
  // BYOK: the user's own key only, never a silent switch to Amit's keys.
  if (own) return chatOn(deps, own, input, model);
  const endpoints = builtinEndpoints(deps.env).filter((ep) => !wrongPlace(ep));
  if (endpoints.length === 0) throw new ProviderError("no_provider");
  if (input.singleAttempt) return chatOn(deps, endpoints[0], input, model);
  let last: unknown = null;
  for (const ep of endpoints) {
    try {
      return await chatOn(deps, ep, input, model);
    } catch (e) {
      // Fail over to the next built-in provider only when this one is down.
      if (e instanceof ProviderError && (retryable(e) || e.code === "unavailable")) {
        last = e;
        continue;
      }
      throw e;
    }
  }
  throw last instanceof ProviderError ? last : new ProviderError("unavailable");
}

function unitSlice(v: readonly number[]): number[] {
  const cut = v.slice(0, EMBED_DIM);
  const norm = Math.sqrt(cut.reduce((s, n) => s + n * n, 0));
  return norm > 0 ? cut.map((n) => n / norm) : cut;
}

/** Embeddings cut to 1,024 numbers and re-normalised (TRD §3.6). */
export async function embed(texts: string[], deps: ProviderDeps = liveDeps): Promise<number[][]> {
  if (texts.length === 0) return [];
  if (isFakeMode(deps.env)) return fakeEmbed(texts);
  const ep = builtinEndpoints(deps.env).find((e) => e.provider === "deepinfra");
  if (!ep) throw new ProviderError("no_provider");
  const sent = await postWithRetry(
    deps,
    ep,
    "/embeddings",
    { model: EMBED_MODEL, input: texts, encoding_format: "float" },
    INTENSITY_SETTINGS.fast.timeoutMs,
  );
  if (!sent.ok) throw sent.error;
  const data = (sent.json as { data?: { embedding?: unknown; index?: unknown }[] })?.data;
  if (!Array.isArray(data) || data.length !== texts.length) throw new ProviderError("bad_response");
  const ordered = [...data].sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));
  return ordered.map((d) => {
    if (!Array.isArray(d.embedding) || d.embedding.length < EMBED_DIM) throw new ProviderError("bad_response");
    return unitSlice(d.embedding as number[]);
  });
}
