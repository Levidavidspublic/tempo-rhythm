import type { Input } from "../../server/ops/connect";

const fields = new Set([
  "op", "provider", "job", "model", "models", "key", "id", "label", "baseUrl",
  "version", "turn", "once", "discover", "text",
]);

export function metered(provider: unknown, value: string) {
  if (/^(?:sk-ant-oat|sk-ant-sid|sess-|ya29\.|eyJ[^.]+\.|oauth|bearer|session|refresh_token)/i.test(value))
    return false;
  if (value.startsWith("tempo-practice-")) return true;
  if (provider === "anthropic") return value.startsWith("sk-ant-api");
  if (provider === "openai") return value.startsWith("sk-") && !value.startsWith("sk-ant-");
  return true;
}

export function accepts(input: Input) {
  if (Object.keys(input).some(field => !fields.has(field))) return false;
  if (input.key === undefined) return true;
  if (!["test", "add", "replace"].includes(String(input.op)) || typeof input.key !== "string")
    return false;
  const secret = input.key.trim();
  if (!metered(input.provider, secret)) return false;
  const models = Array.isArray(input.models) ? input.models : [input.models];
  return [input.id, input.once, input.label, input.baseUrl, input.model, ...models]
    .every(field => typeof field !== "string" || !field.includes(secret));
}
