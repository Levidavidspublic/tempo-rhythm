// Universal chat (contract P05; TRD §2 "chat.ts"): the model menu and one answer.
// Built-in calls go through the budget guard (P03). The user's own key answers when it lists the model (P04).
// History is sent by the browser for now; saving chats on InsForge is P06.
import type { NextRequest } from "next/server";
import { BudgetError, chatWithBudget, type Ledger, rpcLedger } from "../../ai/budget";
import { userEndpointResolver } from "../../ai/byok";
import {
  type AnswerMeta,
  DEFAULT_MODEL_ID,
  isIntensity,
  type ModelOption,
  modelOptions,
} from "../../ai/models";
import { type ChatMessage, type ProviderDeps, plainError } from "../../ai/provider";
import { readBodyLimited } from "../read-body";
import { owner, type Rpc, reply, rpc } from "./connect";

export const MAX_TURNS = 20;
export const MAX_CHARS = 8000;

const SYSTEM =
  "You are Tempo's coach for adults with ADHD. Answer in short, plain sentences. Be kind and practical. Never shame the person.";

export type ChatDeps = {
  db: Rpc;
  env: Record<string, string | undefined>;
  ledger?: Ledger;
  provider?: ProviderDeps;
};

export type ChatReply =
  | { models: ModelOption[] }
  | { text: string; meta: AnswerMeta; intensityApplied: boolean }
  | { error: string; code: "bad_input" | "bad_model" | "budget" | "provider" };

/** Built-in model first, then the models on the user's own keys. A failed key lookup keeps the built-in. */
export async function listModels(u: string, deps: ChatDeps): Promise<ModelOption[]> {
  const builtin = [deps.env.TEMPO_DEFAULT_MODEL?.trim() || DEFAULT_MODEL_ID];
  let keys: { label: string; models: string[] }[] = [];
  try {
    const out = await deps.db("ai_key", { u, op: "list", a: {} });
    if (Array.isArray(out.keys)) {
      keys = (out.keys as Record<string, unknown>[]).map((k) => ({
        label: String(k.label ?? ""),
        models: Array.isArray(k.models) ? k.models.map(String) : [],
      }));
    }
  } catch {
    keys = [];
  }
  return modelOptions(builtin, keys);
}

/** Past turns from the browser. Only user and assistant roles, newest 20, each cut to MAX_CHARS. */
export function parseHistory(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return [];
  const out: ChatMessage[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const { role, content } = item as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim())
      continue;
    out.push({ role, content: content.slice(0, MAX_CHARS) });
  }
  return out.slice(-MAX_TURNS);
}

function liveProvider(deps: ChatDeps): ProviderDeps {
  return {
    env: deps.env,
    fetch: (url, init) => fetch(url, init),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    resolveUserEndpoint: userEndpointResolver(deps.db, deps.env),
  };
}

/** One op for one signed-in user. Never returns a key value. */
export async function chatOp(
  u: string,
  a: Record<string, unknown>,
  deps: ChatDeps
): Promise<ChatReply> {
  if (a.op === "models") return { models: await listModels(u, deps) };
  if (a.op !== "ask") return { error: "Unknown request.", code: "bad_input" };

  const text = typeof a.text === "string" ? a.text.trim() : "";
  if (!text) return { error: "Write a message first.", code: "bad_input" };
  if (text.length > MAX_CHARS)
    return { error: "That message is too long. Try a shorter one.", code: "bad_input" };
  const intensity = isIntensity(a.intensity) ? a.intensity : "fast";
  const models = await listModels(u, deps);
  const pick =
    typeof a.model === "string" && a.model ? models.find((m) => m.id === a.model) : models[0];
  if (!pick)
    return { error: "That model is not on your list. Pick another one.", code: "bad_model" };

  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM },
    ...parseHistory(a.history),
    { role: "user", content: text },
  ];
  try {
    const out = await chatWithBudget(
      { userId: u, model: pick.id === DEFAULT_MODEL_ID ? undefined : pick.id, intensity, messages },
      { ledger: deps.ledger ?? rpcLedger(deps.db), deps: deps.provider ?? liveProvider(deps) }
    );
    const model = pick.id === DEFAULT_MODEL_ID ? DEFAULT_MODEL_ID : out.model;
    return {
      text: out.text,
      meta: { model, intensity, byok: out.byok },
      intensityApplied: out.intensityApplied,
    };
  } catch (e) {
    if (e instanceof BudgetError) return { error: e.message, code: "budget" };
    return { error: plainError(e), code: "provider" };
  }
}

const STATUS: Record<string, number> = {
  bad_input: 400,
  bad_model: 400,
  budget: 429,
  provider: 502,
};

/** POST /api/chat. Same guards as /api/ai-keys: Tempo session header, same site, JSON, signed in. */
export async function chatRoute(
  request: NextRequest,
  db: Rpc = rpc,
  identity = owner,
  deps?: Partial<ChatDeps>
) {
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({}, 403);
  try {
    const u = await identity(request);
    if (!u) return reply({}, 403);
    const raw = await readBodyLimited(request, 256 * 1024);
    if (!raw) return reply({}, 413);
    const a = JSON.parse(raw);
    if (!a || typeof a !== "object" || Array.isArray(a)) return reply({}, 400);
    const out = await chatOp(u, a, { db, env: process.env, ...deps });
    return reply(out, "code" in out ? (STATUS[out.code] ?? 400) : 200);
  } catch {
    return reply({}, 503);
  }
}
