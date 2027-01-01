import { AsyncLocalStorage } from "node:async_hooks";
import type { Rpc } from "../server/ops/connect";
import { answerName, available, type Choice, type Choices, type Job } from "./answers";
import { baseUrlFor, ByokError, checkAddress, open, sendTo, serverKey, type StoredKey } from "./byok";
import { type KeyStop, type Stop, stopOf } from "./stops";
import { ProviderError, type ChatOutput, type Endpoint, type Intensity, type ProviderDeps } from "./provider";

export function sourceOf(out: Pick<ChatOutput, "provider" | "model" | "key" | "byok">, intensity?: Intensity) {
  const { provider, model, key } = out;
  const label = out.byok
    ? [answerName(provider, model), key?.label].filter(Boolean).join(" · ")
    : answerName("tempo", intensity === "fast" ? "quick" : "deep");
  return { provider, model, label, ...(key && { key }) };
}

export type AnswerContext = { tempo: boolean; source?: ReturnType<typeof sourceOf>; work?: { id: string; lease: string } };
export const answerRequest = new AsyncLocalStorage<AnswerContext>();

/** Attach only the successful response's public metadata, in the same transaction as its content. */
export function withSource(db: Rpc, source?: AnswerContext["source"]): Rpc {
  return source ? (target, args) => db("answer_write", { ...args, target, source }) : db;
}

export class KeyFailure extends Error {
  readonly code = "own_key";
  readonly stop: Stop | undefined;
  constructor(error: unknown) {
    const status = error instanceof ProviderError ? error.status : null;
    const stop = stopOf(error);
    super(stop ? stop.text : error instanceof ByokError ? error.message :
      status === 401 || status === 403 ? "The provider refused your key." :
      status === 402 ? "Your key is out of credit." :
      status === 429 || status === 503 ? "Your provider is busy or at its limit." :
      status === 400 || status === 404 || status === 422 ? "This model may be gone or unavailable to your key." :
      "Your provider didn’t answer. Check your key and try again.");
    this.stop = stop;
  }
}

export async function savedEndpoint(db: Rpc, env: ProviderDeps["env"], u: string, choice: Choice, job: Job): Promise<Endpoint> {
  const { key } = await db("answer_settings", { u, op: "resolve", a: { id: choice.id, version: choice.version } });
  const k = key as StoredKey | null;
  if (!k?.sealed || k.provider !== choice.provider) throw new ByokError("missing");
  if (!available(job, k.provider, k.models).includes(choice.model)) throw new ProviderError("bad_request", 404);
  const baseUrl = baseUrlFor(k.provider, k.base_url);
  const apiKey = await open(await serverKey(env), u, k.id, k.sealed);
  const ep = { provider: k.provider, baseUrl, apiKey, byok: true,
    key: { id: k.id, label: k.label ?? "", version: choice.version ?? undefined } };
  if (k.provider !== "custom") return ep;
  const address = await checkAddress(baseUrl);
  if (!address) throw new ByokError("bad_url");
  return { ...ep, send: sendTo(address) };
}

export async function choiceFor(db: Rpc, u: string, job: Job) {
  const work = job === "agents" ? answerRequest.getStore()?.work : undefined;
  const { choices } = await db("answer_settings", { u, op: work ? "claim_choice" : "list", a: work ?? {} });
  if (!choices || typeof choices !== "object") throw new Error("Settings unavailable");
  return (choices as Choices)[job];
}

/** Called inside the consent and budget boundary. Never route a Tempo choice by model name. */
export function jobProvider(db: Rpc, env: ProviderDeps["env"], job: Job, once = false): ProviderDeps {
  return {
    env, fetch: (url, init) => fetch(url, init),
    sleep: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
    async select(userId) {
      const request = answerRequest.getStore();
      const choice = once || request?.tempo ? { provider: "tempo", model: "quick" } as const : await choiceFor(db, userId, job);
      if (request) request.source = undefined;
      if (!choice) return {};
      if (choice.provider === "tempo") return { intensity: choice.model === "deep" ? "think" : "fast" };
      try {
        if (!("id" in choice)) throw new ByokError("missing");
        return { model: choice.model, endpoint: await savedEndpoint(db, env, userId, choice, job) };
      } catch (error) {
        throw new KeyFailure(error);
      }
    },
  };
}

/** Check the payer actually selected for this attempt. A missing personal choice never buys a site call. */
export async function jobAccess(db: Rpc, userId: string, own: Endpoint | null, maximum?: number): Promise<true | KeyStop | null> {
  const { chatAccess } = await import("../server/ops/parts/accounts");
  if (own) {
    const { metered } = await import("../parts/accounts/hosted");
    if (!own.key || !metered(own.provider, own.apiKey)) return null;
    if (own.key.version !== undefined) {
      const { key } = await db("answer_settings", {
        u: userId, op: "resolve", a: { id: own.key.id, version: own.key.version },
      });
      if (!key) return "removed";
    }
  }
  const access = await chatAccess(db, userId, own?.key);
  if (access?.stop) return access.stop;
  return access && (access.monthly === undefined || (maximum ?? 0) * 100 <= access.monthly) ? true : null;
}
