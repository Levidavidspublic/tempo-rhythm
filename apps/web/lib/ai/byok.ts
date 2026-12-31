// Bring your own AI key (TRD §4.3). Server only: never import this from a client component.
// The key is sealed with AES-256-GCM under BYOK_ENCRYPTION_KEY (32 bytes, base64).
// Only the last 4 characters ever leave the server. No gateways (OpenRouter is not offered).
import { request } from "node:https";
import { isBlockedAddress, type Resolver, resolveHost } from "../sources/fetch-link";
import type { Endpoint } from "./provider";

export type Preset = { id: string; name: string; baseUrl: string };

/** Presets with their OpenAI-compatible base URLs. "custom" takes the user's own https URL. */
export const PRESETS: readonly Preset[] = [
  { id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com" },
  { id: "deepinfra", name: "DeepInfra", baseUrl: "https://api.deepinfra.com/v1/openai" },
  { id: "together", name: "Together", baseUrl: "https://api.together.xyz/v1" },
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1" },
  // Anthropic's OpenAI-compatible endpoint. No @anthropic-ai/sdk (HARD_RULES §2).
  { id: "anthropic", name: "Anthropic", baseUrl: "https://api.anthropic.com/v1" },
  { id: "google", name: "Google", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "mistral", name: "Mistral", baseUrl: "https://api.mistral.ai/v1" },
  { id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1" },
  // Each address below was read in the provider's own documents on 24 December 2026
  // (docs/specs/tempo-wave/keys.md has the pages).
  { id: "xai", name: "xAI", baseUrl: "https://api.grok.com/v1" },
  { id: "kimi", name: "Kimi", baseUrl: "https://api.moonshot.ai/v1" },
  { id: "minimax", name: "MiniMax", baseUrl: "https://api.minimax.io/v1" },
  { id: "zai", name: "Z.ai", baseUrl: "https://api.z.ai/api/paas/v4" },
  { id: "meta", name: "Meta", baseUrl: "https://api.meta.ai/v1" },
  { id: "ollama", name: "Ollama Cloud", baseUrl: "https://ollama.com/v1" },
  { id: "custom", name: "Custom (OpenAI-compatible)", baseUrl: "" },
];

/** Hosts that are gateways or resellers. TRD 5 Oct bans them. */
const BANNED_HOSTS = /(^|\.)openrouter\.ai$/i;

export type ByokErrorCode = "no_server_key" | "bad_url" | "bad_input" | "sealed_broken" | "missing" | "stale" | "changed" | "not_chosen";

const PLAIN: Readonly<Record<ByokErrorCode, string>> = {
  no_server_key: "Your own keys can't be saved yet. The server key is not set up.",
  bad_url: "That address can't be used. Use a public address that starts with https://.",
  bad_input: "Something in the form is missing or too long.",
  sealed_broken: "This saved key can't be opened. Remove it and add it again.",
  missing: "That key is no longer here.",
  stale: "This key changed since you opened it. Look at it again, then try once more.",
  not_chosen: "This key isn’t chosen for Chat. Choose it in Settings, Who answers?, and save.",
  changed: "What this form saved before was changed since. Nothing was saved now.",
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

function serverBytes(env: Record<string, string | undefined>): Uint8Array<ArrayBuffer> {
  const raw = env.BYOK_ENCRYPTION_KEY?.trim();
  if (!raw) throw new ByokError("no_server_key");
  const bytes = fromBase64(raw);
  if (bytes.length !== 32) throw new ByokError("no_server_key");
  return bytes;
}

/** The server key. Fails closed: no key, or not 32 bytes, means nothing is sealed or opened. */
export async function serverKey(env: Record<string, string | undefined>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", serverBytes(env), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/**
 * The mark of what one form held, so the database can tell the same form sent twice from a changed one. The sealed
 * key can't: it is different each time. Made with the server key, so the mark alone tells nobody anything.
 */
export async function markOf(
  env: Record<string, string | undefined>,
  userId: string,
  keyId: string,
  content: unknown[],
): Promise<string> {
  const key = await crypto.subtle.importKey("raw", serverBytes(env), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const words = new TextEncoder().encode(JSON.stringify(["tempo-ai-key-mark:v1", userId, keyId, ...content]));
  return Buffer.from(await crypto.subtle.sign("HMAC", key, words)).toString("hex");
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
 * no gateway. `checkAddress` also looks the name up, just before each use.
 */
export function checkBaseUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new ByokError("bad_url");
  }
  // A dot at the end is the same host: "localhost." and "openrouter.ai." too.
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new ByokError("bad_url");
  }
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host.endsWith(".lan") ||
    !host.includes(".") ||
    host.startsWith("[") ||
    /^\d+(\.\d+){3}$/.test(host) ||
    PRIVATE_V4.test(host) ||
    BANNED_HOSTS.test(host)
  ) {
    throw new ByokError("bad_url");
  }
  const address = url.toString().replace(/\/+$/, "");
  // The table takes 300 characters.
  if (address.length > 300) throw new ByokError("bad_url");
  return address;
}

/**
 * The person's own address, looked up just before each use: a public name can point at a private address, or
 * start to do so later. Refuses when any of its addresses is not public. False when the name has no address now.
 * Otherwise the one address to connect to, with `sendTo`: the name is not looked up a second time.
 */
export async function checkAddress(baseUrl: string, resolve: Resolver = resolveHost): Promise<string | false> {
  const host = new URL(checkBaseUrl(baseUrl)).hostname;
  let addresses: string[];
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      addresses = await Promise.race([resolve(host), new Promise<string[]>((done) => {
        timer = setTimeout(() => done([]), 3000);
      })]);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
  if (addresses.some(isBlockedAddress)) throw new ByokError("bad_url");
  // The older kind first: not every server has a way out for the newer one.
  return addresses.find((a) => !a.includes(":")) ?? addresses[0] ?? false;
}

export type Send = NonNullable<Endpoint["send"]>;

/**
 * A sender that connects to this one address and to nothing else. The name in the link stays for the certificate and
 * the Host header. It never looks a name up and never follows a redirect. Otherwise it answers as fetch does: the
 * body comes in as it is sent, and `signal` stops it at any moment.
 */
export function sendTo(address: string): Send {
  return (link, init) =>
    new Promise((resolve, reject) => {
      const url = new URL(link);
      const signal = init.signal;
      if (signal?.aborted) return reject(signal.reason);
      const headers = Object.fromEntries(new Headers(init.headers));
      const body = Buffer.from(String(init.body ?? ""));
      let fail: (error: unknown) => void = reject;
      const req = request({
        host: address,
        port: url.port || 443,
        servername: url.hostname.replace(/\.+$/, ""),
        path: url.pathname + url.search,
        method: init.method,
        headers: { ...headers, host: url.host, "accept-encoding": "identity", "content-length": body.length },
        // Its own connection, never one that was opened for another name.
        agent: false,
      });
      const stop = () => end(signal?.reason);
      const over = () => signal?.removeEventListener("abort", stop);
      function end(error: unknown) {
        over();
        fail(error);
        req.destroy();
      }
      signal?.addEventListener("abort", stop, { once: true });
      req.on("error", end);
      req.on("response", (res) => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status > 599 || (status >= 300 && status < 400)) return end(new TypeError("redirect"));
        let open = true;
        const stream = new ReadableStream<Uint8Array>({
          start(out) {
            const once = (last: () => void) => {
              if (open) last();
              open = false;
              // Not before: a stop has to work until the last word is in.
              over();
            };
            fail = (error) => once(() => out.error(error));
            res.on("data", (part: Uint8Array) => open && out.enqueue(new Uint8Array(part)));
            res.on("end", () => (res.complete ? once(() => out.close()) : fail(new TypeError("cut off"))));
            res.on("error", end);
            res.on("close", () => fail(new TypeError("cut off")));
          },
          cancel() {
            open = false;
            over();
            req.destroy();
          },
        });
        const empty = status === 204 || status === 205;
        if (empty) {
          over();
          res.resume();
        }
        resolve(new Response(empty ? null : stream, { status, headers: { "content-type": res.headers["content-type"] ?? "" } }));
      });
      req.end(body);
    });
}

/** Nothing to connect to: the name has no address now. */
const nowhere: Send = () => Promise.reject(new TypeError("no address"));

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

export type StoredKey = { label?: string; id: string; provider: string; base_url: string; models: string[]; sealed: string | null };

type Rpc = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

/**
 * The BYOK lookup for provider.chat: the user's newest key whose model list has this model.
 * Returns null only when there is none (then built-in is used, and the budget guard applies as usual).
 * A saved key that cannot be opened is an error: the words never move to Tempo's own provider without a word.
 */
export function userEndpointResolver(
  db: Rpc,
  env: Record<string, string | undefined>,
  resolve: Resolver = resolveHost,
  connect: (address: string) => Send = sendTo,
) {
  return async (userId: string, model: string): Promise<Endpoint | null> => {
    if (!userId) return null;
    const out = await db("ai_key", { u: userId, op: "resolve", a: { model } });
    const k = out.key as StoredKey | null | undefined;
    if (k == null) return null;
    if (!k.sealed) throw Error("Unavailable");
    const apiKey = await open(await serverKey(env), userId, k.id, k.sealed);
    const endpoint = { provider: k.provider, baseUrl: k.base_url, apiKey, byok: true,
      key: { id: k.id, label: k.label ?? "" } };
    if (k.provider !== "custom") return endpoint;
    // Refused: the answer fails. It never moves to Tempo's own key without a word.
    const address = await checkAddress(k.base_url, resolve);
    return { ...endpoint, send: address ? connect(address) : nowhere };
  };
}

/** Why a test failed. The screen has its own words for each; the provider's text never leaves this file. */
export type TestReason = "auth" | "model" | "limit" | "address" | "unclear" | "unreachable";
export type TestResult = { ok: true } | { ok: false; reason: TestReason };

const MOST = 64_000;
/** The whole answer, or null when it is longer than a one-word answer can be. */
export async function whole(res: Response, limit = MOST): Promise<string | null> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    text += decoder.decode(value, { stream: true });
    if (text.length > limit) break;
  }
  await reader.cancel().catch(() => {});
  return null;
}

export function reasonFor(status: number, text: string): TestReason {
  if (status === 401) return "auth";
  // xAI and Google answer 400 to a wrong key.
  if (status === 400 && /api[ _-]?key|credential|unauthenticated/i.test(text)) return "auth";
  if (status === 402 || status === 429) return "limit";
  if ([400, 403, 404, 422].includes(status)) return "model";
  return "unreachable";
}

/** An error inside an answer that says 200: by its number when it has one, else by its words. */
function reasonIn(error: unknown): TestReason {
  const text = JSON.stringify(error);
  const { code, status } = (typeof error === "object" && error ? error : {}) as { code?: unknown; status?: unknown };
  const number = [code, status].map(Number).find((n) => n >= 400 && n < 600);
  if (number) return reasonFor(number, text);
  if (/quota|rate.?limit|too many|billing|balance|credits?\b/i.test(text)) return "limit";
  if (/model/i.test(text) && /access|exist|not.?found|permission|support/i.test(text)) return "model";
  if (/api[ _-]?key|credential|unauthenticated|unauthori[sz]ed|authentication/i.test(text)) return "auth";
  return /model|permission/i.test(text) ? "model" : "unclear";
}

/** Yes only for an answer that a chat can read (readCompletion in provider.ts). An empty text is a real answer. */
function read(text: string | null): TestResult {
  const no = (reason: TestReason): TestResult => ({ ok: false, reason });
  if (text === null) return no("unclear");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // A web page that says 200 is not an AI provider. An answer that was cut is not a yes.
    return no(/^\s*[{[]/.test(text) ? "unclear" : "address");
  }
  // Google puts its errors in a list.
  const { error, choices } = ((Array.isArray(json) ? json[0] : json) ?? {}) as { error?: unknown; choices?: unknown };
  const first = Array.isArray(choices) ? choices[0] : null;
  const wrong = error ?? first?.error;
  if (wrong !== undefined && wrong !== null) return no(reasonIn(wrong));
  const readable = typeof first?.message?.content === "string" || (first?.finish_reason === "length" && (first.message?.content ?? null) === null);
  return !Array.isArray(json) && readable ? { ok: true } : no("unclear");
}

/** The Test button: one 1-token request. Never returns the key or the provider's reply text. */
export async function testEndpoint(
  ep: Endpoint,
  model: string,
  send: Send = ep.send ?? ((u, i) => fetch(u, i)),
): Promise<TestResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await send(`${ep.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${ep.apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: "user", content: "Hi" }], [ep.provider === "openai" ? "max_completion_tokens" : "max_tokens"]: 1 }),
      signal: ctrl.signal,
      redirect: "error",
      cache: "no-store",
    });
    const text = await whole(res);
    return res.ok ? read(text) : { ok: false, reason: reasonFor(res.status, text ?? "") };
  } catch {
    return { ok: false, reason: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

/** Discover only public model identifiers. Never relay response bodies or redirects. */
export async function discover(base: string, secret: string, resolve?: Resolver, stub?: Send) {
  const address = await checkAddress(base, resolve);
  if (!address) return { reason: "unreachable" };
  try {
    const response = await (stub ?? sendTo(address))(base + "/models", {
      method: "GET", headers: { authorization: "Bearer " + secret },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6000),
    });
    const data = await whole(response, 512_000);
    if (!response.ok) return { reason: reasonFor(response.status, data ?? "") };
    const list = JSON.parse(data ?? "{}")?.data;
    if (!Array.isArray(list)) return { reason: "address" };
    const models = new Set<string>();
    for (const item of list) {
      const id = item?.id;
      if (typeof id === "string" && /^[a-z0-9][a-z0-9_.:/@+-]{0,199}$/i.test(id) && !id.includes(secret)) models.add(id);
      if (models.size === 50) break;
    }
    return models.size ? { models: [...models] } : { reason: "unclear" };
  } catch {
    return { reason: "unreachable" };
  }
}
