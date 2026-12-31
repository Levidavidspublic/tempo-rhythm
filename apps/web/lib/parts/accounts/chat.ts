import { available, type Choice } from "../../ai/answers";
import { BudgetError, type UsageRow } from "../../ai/budget";
import { ByokError, userEndpointResolver } from "../../ai/byok";
import { choiceFor, KeyFailure, savedEndpoint } from "../../ai/job-provider";
import { type ModelOption, shortModel } from "../../ai/models";
import { priceFor } from "../../ai/prices";
import { keyStop } from "../../ai/stops";
import type { ChatOutput, Endpoint, ProviderDeps } from "../../ai/provider";
import type { Rpc } from "../../server/ops/connect";
import type { AiKeyView } from "../../server/ops/ai-keys";
import { chatAccess } from "../../server/ops/parts/accounts";
import { metered } from "./hosted";

export type Receipt = {
  account: string;
  model: string;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  calls: number;
};

const missing = () => new KeyFailure(new ByokError("missing"));

async function personal(db: Rpc, u: string, env: ProviderDeps["env"], choice: Choice) {
  if (!choice.id || !choice.version) throw missing();
  if (available("chat", choice.provider, [choice.model]).includes(choice.model))
    return savedEndpoint(db, env, u, choice, "chat");
  // Legacy presets have a per-key model list instead of a shared catalog.
  // Pin the normal resolver to the selected row, even for duplicate model names.
  const resolve = userEndpointResolver(async () => {
    const { key } = await db("answer_settings", {
      u, op: "resolve", a: { id: choice.id, version: choice.version },
    });
    const row = key as AiKeyView | null;
    if (!row || row.id !== choice.id || row.provider !== choice.provider ||
        !row.models.includes(choice.model)) throw missing();
    return { key };
  }, env);
  const endpoint = await resolve(u, choice.model);
  if (!endpoint?.key) throw missing();
  endpoint.key.version = choice.version;
  return endpoint;
}

/** Only the saved choice pays. A key that is saved, or named by an older page, is not a choice. */
async function pick(db: Rpc, u: string, requested?: string): Promise<Choice | undefined> {
  const choice = await choiceFor(db, u, "chat");
  if (requested && (!choice || choice.provider === "tempo"))
    throw new KeyFailure(new ByokError("not_chosen"));
  return choice;
}

/** What the model menu shows: the one that answers, and nothing that would not. */
export async function chatChoice(db: Rpc, u: string): Promise<ModelOption | undefined> {
  const choice = await choiceFor(db, u, "chat");
  if (!choice || choice.provider === "tempo") return;
  if (choice.provider === "missing")
    return { id: choice.model, label: "Key removed or changed", byok: true };
  return { id: choice.model, label: shortModel(choice.model), byok: true };
}

function estimate(row: UsageRow) {
  if (!row.tokensIn || !row.priceKnown || row.provider !== "deepinfra") return null;
  const price = priceFor(row.model);
  if (!price.known) return null;
  return (price.inPer1k * row.tokensIn + price.outPer1k * row.tokensOut) / 1000;
}

/** One selection per question. Retry and tool calls still need fresh authority and holds. */
export function chatAccount(db: Rpc, u: string, provider: ProviderDeps, once: boolean, requested?: string) {
  let endpoint: Endpoint | undefined;
  let name = "Tempo";
  let receipt: Receipt | undefined;
  async function select() {
    if (once) return { intensity: "fast" as const };
    try {
      const choice = await pick(db, u, requested);
      if (!choice) return {};
      if (choice.provider === "tempo")
        return { intensity: choice.model === "deep" ? "think" as const : "fast" as const };
      const own = await personal(db, u, provider.env, choice);
      if (!own.key || !metered(own.provider, own.apiKey) || own.key.label.includes(own.apiKey) ||
          choice.model.includes(own.apiKey)) throw missing();
      const send = own.send ?? provider.fetch;
      endpoint = { ...own, async send(url, init) {
        const { key } = await db("answer_settings", {
          u, op: "resolve", a: { id: choice.id, version: choice.version },
        });
        if (!key) throw missing();
        return send(url, init);
      } };
      return { endpoint, model: choice.model };
    } catch (e) {
      throw e instanceof KeyFailure ? e : new KeyFailure(e);
    }
  }
  provider.select = select;

  async function check(maximum?: number) {
    const access = await chatAccess(db, u, endpoint?.key);
    if (!access || access.stop || (access.monthly !== undefined && (maximum ?? 0) * 100 > access.monthly))
      throw new BudgetError(true, !!endpoint, keyStop(access?.stop));
    if (endpoint?.key) {
      name = receipt?.account || access.name || endpoint.key.label || endpoint.provider;
      if (name.includes(endpoint.apiKey)) throw missing();
      endpoint.key.label = name;
    }
  }
  function record(row: UsageRow) {
    const known = row.tokensIn > 0 && row.provider !== "fake";
    const cost = estimate(row);
    const previous = receipt;
    receipt = {
      account: previous?.account ?? name, model: row.model, calls: (previous?.calls ?? 0) + 1,
      tokensIn: known && previous?.tokensIn !== null ? (previous?.tokensIn ?? 0) + row.tokensIn : null,
      tokensOut: known && previous?.tokensOut !== null ? (previous?.tokensOut ?? 0) + row.tokensOut : null,
      costUsd: cost === null || previous?.costUsd === null ? null : (previous?.costUsd ?? 0) + cost,
    };
  }
  function verify(result: ChatOutput) {
    const secret = endpoint?.apiKey;
    if (secret && (result.text.includes(secret) ||
      result.toolArguments?.some(value => value.includes(secret)))) throw missing();
    return result;
  }
  return { check, record, verify, receipt: () => receipt };
}
