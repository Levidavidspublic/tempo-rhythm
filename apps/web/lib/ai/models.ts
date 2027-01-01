// Model menu and intensity labels for the universal chat (contract P05, TRD §4.1).
// Client-safe: no env reads, no keys. The server sends the model list.

export type Intensity = "fast" | "think" | "super";
export const INTENSITY_ORDER: readonly Intensity[] = ["fast", "think", "super"];

/** The model id that means "Tempo's own default model" (TEMPO_DEFAULT_MODEL on the server). */
export const DEFAULT_MODEL_ID = "tempo-default";

export type ModelOption = {
  id: string;
  /** Short display name. The default model's name comes from i18n instead. */
  label: string;
  /** true when the user's own key answers for this model. */
  byok: boolean;
  /** The user's name for the key, when byok. */
  keyLabel?: string;
};

/** What each answer carries for its small label: model · intensity · "your key". */
export type AnswerKey = { id: string; version?: number; label: string };
export type AnswerMeta = { receipt?: import("../parts/accounts/chat").Receipt; key?: AnswerKey; model: string; intensity: Intensity; byok: boolean; provider?: string };

export function isIntensity(v: unknown): v is Intensity {
  return v === "fast" || v === "think" || v === "super";
}

/** The last part of a model id: "zai-org/GLM-4.6" → "GLM-4.6". Long names are cut. */
export function shortModel(id: string): string {
  const tail = id.split("/").filter(Boolean).pop() ?? id;
  return tail.length > 40 ? `${tail.slice(0, 39)}…` : tail;
}

/**
 * Built-in models first, then the models on the user's own keys.
 * A built-in model that is also on a key is marked byok, because the provider then uses the key.
 */
export function modelOptions(
  builtin: readonly string[],
  keys: readonly { label: string; models: readonly string[] }[]
): ModelOption[] {
  const out: ModelOption[] = [];
  const byId = new Map<string, ModelOption>();
  for (const id of builtin) {
    if (!id || byId.has(id)) continue;
    const option: ModelOption = { id, label: shortModel(id), byok: false };
    byId.set(id, option);
    out.push(option);
  }
  for (const key of keys) {
    for (const id of key.models) {
      if (!id) continue;
      const seen = byId.get(id);
      if (seen) {
        if (!seen.byok) Object.assign(seen, { byok: true, keyLabel: key.label });
        continue;
      }
      const option: ModelOption = { id, label: shortModel(id), byok: true, keyLabel: key.label };
      byId.set(id, option);
      out.push(option);
    }
  }
  return out;
}

export type LabelWords = Record<Intensity, string> & { yourKey: string; defaultModel: string };

/** The small line under an answer, e.g. "GLM-4.6 · Think · your key". */
export function answerLabel(meta: AnswerMeta, words: LabelWords): string {
  const model =
    meta.model === DEFAULT_MODEL_ID || !meta.model ? words.defaultModel : shortModel(meta.model);
  const parts = [model, words[meta.intensity]];
  if (meta.byok) parts.push(meta.key?.label || words.yourKey);
  return parts.join(" · ");
}
