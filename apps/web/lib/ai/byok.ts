// Bring your own AI key (TRD §4.3). Server only: never import this from a client component.
// The key is sealed with AES-256-GCM under BYOK_ENCRYPTION_KEY (32 bytes, base64).
// Only the last 4 characters ever leave the server. No gateways (OpenRouter is not offered).
import type { Endpoint } from "./provider";

export type Preset = { id: string; name: string; baseUrl: string };

/** Presets with their OpenAI-compatible base URLs. "custom" takes the user's own https URL. */
export const PRESETS: readonly Preset[] = [
  { id: "deepinfra", name: "DeepInfra", baseUrl: "https://api.deepinfra.com/v1/openai" },
  { id: "together", name: "Together", baseUrl: "https://api.together.xyz/v1" },
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1" },
  // Anthropic's OpenAI-compatible endpoint. No @anthropic-ai/sdk (HARD_RULES §2).
  { id: "anthropic", name: "Anthropic", baseUrl: "https://api.anthropic.com/v1" },
  { id: "google", name: "Google", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "mistral", name: "Mistral", baseUrl: "https://api.mistral.ai/v1" },
  { id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1" },
  { id: "custom", name: "Custom (OpenAI-compatible)", baseUrl: "" },
];

/** Hosts that are gateways or resellers. TRD 5 Oct bans them. */
const BANNED_HOSTS = /(^|\.)openrouter\.ai$/i;

export type ByokErrorCode = "no_server_key" | "bad_url" | "bad_input" | "sealed_broken";

const PLAIN: Readonly<Record<ByokErrorCode, string>> = {
  no_server_key: "Your own keys can't be saved yet. The server key is not set up.",
  bad_url: "That address can't be used. Use a public address that starts with https://.",
  bad_input: "Something in the form is missing or too long.",
  sealed_broken: "This saved key can't be opened. Remove it and add it again.",
};

export class ByokError extends Error {
  readonly code: ByokErrorCode;
  constructor(code: ByokErrorCode) {
    super(PLAIN[code]);
    this.name = "ByokError";
    this.code = code;
  }
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(Buffer.from(text, "base64"));
}
function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  return Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64");
}

/** The server key. Fails closed: no key, or not 32 bytes, means nothing is sealed or opened. */
export async function serverKey(env: Record<string, string | undefined>): Promise<CryptoKey> {
  const raw = env.BYOK_ENCRYPTION_KEY?.trim();
  if (!raw) throw new ByokError("no_server_key");
  const bytes = fromBase64(raw);
  if (bytes.length !== 32) throw new ByokError("no_server_key");
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** Binds a sealed secret to its owner and row, so a copied ciphertext opens nowhere else. */
function aad(userId: string, keyId: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new TextEncoder().encode(`tempo-ai-key:v1:${userId}:${keyId}`));
}

export async function seal(key: CryptoKey, userId: string, keyId: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad(userId, keyId) },
    key,
    new TextEncoder().encode(secret),
  );
  return `v1.${toBase64(iv)}.${toBase64(ct)}`;
}

export async function open(key: CryptoKey, userId: string, keyId: string, sealed: string): Promise<string> {
  const [v, iv, ct] = sealed.split(".");
  if (v !== "v1" || !iv || !ct) throw new ByokError("sealed_broken");
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(iv), additionalData: aad(userId, keyId) },
      key,
      fromBase64(ct),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new ByokError("sealed_broken");
  }
}

/** The last 4 characters, the only part of a key that is ever shown. */
export function hintOf(secret: string): string {
  return secret.trim().slice(-4);
}

const PRIVATE_V4 = /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

/**
 * A base URL the server may call: https, no credentials, no IP literal, no local or internal name,
 * no gateway. DNS checks after resolution come with link fetching (P08); UNKNOWN until then.
 */
export function checkBaseUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new ByokError("bad_url");
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new ByokError("bad_url");
  }
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    !host.includes(".") ||
    host.startsWith("[") ||
    /^\d+(\.\d+){3}$/.test(host) ||
    PRIVATE_V4.test(host) ||
    BANNED_HOSTS.test(host)
  ) {
    throw new ByokError("bad_url");
  }
  return url.toString().replace(/\/+$/, "");
}

/** The base URL for a preset, or the checked custom URL. */
export function baseUrlFor(provider: string, customUrl?: string): string {
  const preset = PRESETS.find((p) => p.id === provider);
  if (!preset) throw new ByokError("bad_input");
  if (preset.id === "custom") return checkBaseUrl(customUrl ?? "");
  return preset.baseUrl;
}

/** Model ids from a comma or newline list: trimmed, unique, 1 to 50, each up to 200 characters. */
export function parseModels(input: unknown): string[] {
  const list = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[,\n]/) : [];
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") throw new ByokError("bad_input");
    const id = item.trim();
    if (!id) continue;
    if (id.length > 200) throw new ByokError("bad_input");
    if (!out.includes(id)) out.push(id);
  }
  if (out.length === 0 || out.length > 50) throw new ByokError("bad_input");
  return out;
}

export type StoredKey = { id: string; provider: string; base_url: string; models: string[]; sealed: string | null };

type Rpc = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

/**
 * The BYOK lookup for provider.chat: the user's newest key whose model list has this model.
 * Returns null when there is none, or when the server key is missing (then built-in is used,
 * and the budget guard applies as usual).
 */
export function userEndpointResolver(db: Rpc, env: Record<string, string | undefined>) {
  return async (userId: string, model: string): Promise<Endpoint | null> => {
    if (!userId) return null;
    const out = await db("ai_key", { u: userId, op: "resolve", a: { model } });
    const k = out.key as StoredKey | null | undefined;
    if (!k?.sealed) return null;
    let key: CryptoKey;
    try {
      key = await serverKey(env);
    } catch {
      return null;
    }
    const apiKey = await open(key, userId, k.id, k.sealed);
    return { provider: k.provider, baseUrl: k.base_url, apiKey, byok: true };
  };
}

export type TestResult = { ok: true } | { ok: false; reason: "auth" | "model" | "unreachable" };

/** The Test button: one 1-token request. Never returns the key or the provider's reply text. */
export async function testEndpoint(
  ep: Endpoint,
  model: string,
  doFetch: (url: string, init: RequestInit) => Promise<Response> = (u, i) => fetch(u, i),
): Promise<TestResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await doFetch(`${ep.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${ep.apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: "user", content: "Hi" }], max_tokens: 1 }),
      signal: ctrl.signal,
      redirect: "error",
      cache: "no-store",
    });
    if (res.ok) return { ok: true };
    if (res.status === 401 || res.status === 403) return { ok: false, reason: "auth" };
    if (res.status === 400 || res.status === 404 || res.status === 422) return { ok: false, reason: "model" };
    return { ok: false, reason: "unreachable" };
  } catch {
    return { ok: false, reason: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}
