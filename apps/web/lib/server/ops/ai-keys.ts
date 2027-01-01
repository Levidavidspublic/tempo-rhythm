import { available, jobs, type Job } from "../../ai/answers";
import { choiceFor, savedEndpoint } from "../../ai/job-provider";
import { voiceAudio } from "../../ai/answer-voice";
import { roughUsd, rpcLedger } from "../../ai/budget";
import { keyStop, placeOf, type Stop, stopOf } from "../../ai/stops";
import { emergencyAnswer, needsDeviceVoice } from "../../ai/crisis";
import { allowed } from "../first-words";
// Settings → AI providers (TRD §4.3; docs/specs/tempo-wave/wave3.md, keys): add, list, replace, remove and test the
// person's own AI keys. The plain key is read once from the request, sealed here, and never sent back.
// Every request that carries a key comes here and goes nowhere else.
import type { NextRequest } from "next/server";
import {
  ByokError,
  discover,
  baseUrlFor,
  checkAddress,
  hintOf,
  markOf,
  open,
  parseModels,
  PRESETS,
  type StoredKey,
  seal,
  sendTo,
  serverKey,
  testEndpoint,
} from "../../ai/byok";
import { practiceProvider } from "../../ai/fakes/keys";
import { type Endpoint, isFakeMode } from "../../ai/provider";
import { validId } from "../../insforge/flow/contract";
import type { Resolver } from "../../sources/fetch-link";
import { readWords, takesWords } from "../help-door";
import { owner, type Rpc, reply, rpc } from "./connect";

export type AiKeyView = {
  id: string;
  provider: string;
  label: string;
  base_url: string;
  models: string[];
  /** The last 4 characters only. */
  hint: string;
  created_at: number;
  /** Send it back with replace or remove, and a row that changed since answers `stale`. */
  version: number;
  /** Still what the form made that sent it: nobody replaced it since. */
  as_sent: boolean;
};

type Deps = {
  db: Rpc;
  env: Record<string, string | undefined>;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  newId?: () => string;
  resolve?: Resolver;
};

const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null;

function view(k: Record<string, unknown>): AiKeyView {
  return {
    id: String(k.id),
    provider: String(k.provider),
    label: String(k.label),
    base_url: String(k.base_url),
    models: Array.isArray(k.models) ? k.models.map(String) : [],
    hint: String(k.hint ?? ""),
    created_at: Number(k.created_at) || 0,
    version: Number(k.version) || 1,
    as_sent: k.as_sent === true,
  };
}

/** The key as typed: one word, no spaces inside. */
function secretOf(v: unknown): string {
  const secret = text(v, 4000);
  if (!secret || secret.length < 5 || /\s/.test(secret)) throw new ByokError("bad_input");
  return secret;
}

function idOf(v: unknown): string {
  if (typeof v !== "string" || !validId(v)) throw new ByokError("bad_input");
  return v;
}

/** Which send of one form this is: 1, 2, 3. The database takes a changed form only from a later send. */
function turnOf(v: unknown): { turn?: number } {
  if (v === undefined) return {};
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 1_000_000) throw new ByokError("bad_input");
  return { turn: v };
}

const seen = (a: Record<string, unknown>) => (Number.isInteger(a.version) ? { version: a.version } : {});

/** SQL's answer to a change: the row is gone or not this person's, or it changed since. */
function settled(out: Record<string, unknown>) {
  if (out.missing) throw new ByokError("missing");
  if (out.stale) throw new ByokError("stale");
  return out;
}

/** What a form holds besides the key. */
function formOf(a: Record<string, unknown>) {
  const provider = text(a.provider, 40);
  const label = text(a.label, 80);
  if (!provider || !label) throw new ByokError("bad_input");
  const base_url = baseUrlFor(provider, typeof a.baseUrl === "string" ? a.baseUrl : undefined);
  return { provider, label, base_url, models: parseModels(a.models) };
}

const stopped = (stop?: Stop) => ({ reason: "limit", ...(stop && { message: stop.text, stop: placeOf(stop) }) });
async function planStop(db: Rpc, u: string) {
  return process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" &&
    !await (await import("./parts/accounts")).mayUseKey(db, u) ? stopped(keyStop("plan")) : null;
}
/** Null when the call may go out, otherwise the refusal with the setting that asked for it. */
const heldBack = async (db: Rpc, u: string) => await planStop(db, u) ?? controlsStop(db, u, 1);
/** `cents`: the most it can cost. They count from here on, so nothing may refuse the call after this. */
async function controlsStop(db: Rpc, u: string, cents: number) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_CONTROLS !== "1") return null;
  const { authorize } = await import("./parts/controls");
  const charge: Rpc = (name, args) =>
    db(name, args.op === "reserve" ? { ...args, a: { ...(args.a as object), cents } } : args);
  return authorize(charge, u, "COACH", { sources: [], remember: false, action: "answer" })
    .then(() => null, (e) => stopped(stopOf(e)));
}

/** Audio is counted at three tokens for a letter, about the longest it can last. The provider returns no count. */
const spokenUsd = (words: string) => roughUsd(Buffer.byteLength(words), words.length * 3);
const spokenCents = (words: string) => Math.max(1, Math.ceil(spokenUsd(words) * 100));

/** Sets the money of this text aside for the key before a word of it goes out. */
async function readAloud(db: Rpc, u: string, endpoint: Endpoint, model: string, words: string, send?: Deps["fetch"]) {
  const usd = spokenUsd(words);
  const noPlan = await planStop(db, u);
  if (noPlan) return noPlan;
  const ledger = rpcLedger(db);
  const { key, provider } = endpoint;
  if (!key) return { reason: "missing" };
  const room = await ledger.reserveOwn?.(u, "tempo", provider, model, undefined, { id: key.id, version: key.version, usd });
  if (!room?.ok || !room.hold) return stopped(keyStop(room?.why));
  // The key said yes first: one that is paused or at its limit uses up nothing in Controls.
  const held = await controlsStop(db, u, spokenCents(words));
  if (held) {
    await ledger.release?.(room.hold, true).catch(() => {});
    return held;
  }
  let refused = false;
  const out = await voiceAudio(endpoint, model, words, async (url, init) => {
    const response = await (send ?? fetch)(url, init);
    refused = !response.ok;
    return response;
  });
  // A refusal costs nothing. After any other failure somebody may have read it, so the money stays counted.
  if (refused) await ledger.release?.(room.hold, true).catch(() => {});
  else await ledger.record({ userId: u, app: "tempo", provider, model, tokensIn: 0, tokensOut: 0, costUsd: 0,
    ownEstimateUsd: null, byok: true, priceKnown: false, countedUsd: usd }, { hold: room.hold }).catch(() => {});
  return out;
}

/**
 * Test has three forms, and saves nothing:
 * {id}: the saved key. {id, key}: a new key for that row, before it replaces the old one.
 * {provider, key, models, baseUrl?}: a key that is not saved yet.
 */
async function test(u: string, a: Record<string, unknown>, { db, env, fetch: send, resolve }: Deps) {
  let provider = text(a.provider, 40);
  let baseUrl: string;
  let models: string[];
  let sealed: StoredKey | null = null;
  if (a.id !== undefined) {
    const id = idOf(a.id);
    const row = a.version === undefined ? await db("ai_key", { u, op: "get", a: { id } })
      : await db("answer_settings", { u, op: "resolve", a: { id, ...seen(a) } });
    const k = row.key as StoredKey | null | undefined;
    if (!k?.sealed) return { ok: false, reason: "missing" };
    [provider, baseUrl, models, sealed] = [k.provider, k.base_url, k.models, k];
  } else {
    if (!provider) throw new ByokError("bad_input");
    baseUrl = baseUrlFor(provider, typeof a.baseUrl === "string" ? a.baseUrl : undefined);
    models = parseModels(a.models);
  }
  const model = text(a.model, 200) ?? models[0];
  if (!model) throw new ByokError("bad_input");
  const apiKey =
    sealed?.sealed && a.key === undefined
      ? await open(await serverKey(env), u, sealed.id, sealed.sealed)
      : secretOf(a.key);
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1") {
    const { metered } = await import("../../parts/accounts/hosted");
    if (!metered(provider, apiKey)) throw new ByokError("bad_input");
  }
  const receipt = await allowed(u).catch(() => null);
  if (receipt === null) return { ok: false, reason: "notice_unavailable" };
  if (!receipt) return { ok: false, reason: "first_words" };
  const held = await heldBack(db, u);
  if (held) return { ok: false, ...held };
  const endpoint = { provider, baseUrl, apiKey, byok: true };
  // With the practice model nothing goes out. Only the invented keys of the tests get an answer.
  if (!send && isFakeMode(env)) {
    const practice = practiceProvider(apiKey);
    return practice ? testEndpoint(endpoint, model, practice) : { ok: false, reason: "practice" };
  }
  if (a.job === "voice") {
    const result = await voiceAudio(endpoint, model, "Hello.", send);
    return result.audio ? { ok: true } : { ok: false, reason: result.reason };
  }
  if (provider !== "custom") return testEndpoint(endpoint, model, send);
  const address = await checkAddress(baseUrl, resolve);
  return address ? testEndpoint(endpoint, model, send ?? sendTo(address)) : { ok: false, reason: "unreachable" };
}

/** One op for one signed-in user. Returns a JSON-safe object without any key value. */
export async function aiKeys(u: string, a: Record<string, unknown>, deps: Deps): Promise<Record<string, unknown>> {
  const { db, env } = deps;
  const hosted = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
  try {
    const words = a.op === "voice" ? text(a.text, 40000) : null;
    if (words && emergencyAnswer(words)) return { tempo: "quick" };
    if (hosted) {
      const { accepts } = await import("../../parts/accounts/hosted");
      if (!accepts(a)) throw new ByokError("bad_input");
    }
    if (a.op === "settings") return await db("answer_settings", { u, op: "list", a: {} });
    if (a.op === "voice") {
      if (!words) throw new ByokError("bad_input");
      if (needsDeviceVoice(words)) return { tempo: "quick" };
      const choice = await choiceFor(db, u, "voice");
      if (!choice || choice.provider === "tempo") return { tempo: choice?.model ?? "quick" };
      if (!await allowed(u)) return { reason: "first_words" };
      if (!deps.fetch && isFakeMode(env)) return { reason: "practice" };
      const endpoint = await savedEndpoint(db, env, u, choice, "voice");
      if (hosted && !(await import("../../parts/accounts/hosted")).metered(endpoint.provider, endpoint.apiKey))
        throw new ByokError("bad_input");
      if (hosted) return { model: choice.model, ...await readAloud(db, u, endpoint, choice.model, words, deps.fetch) };
      const held = await controlsStop(db, u, spokenCents(words));
      return { model: choice.model, ...(held ?? await voiceAudio(endpoint, choice.model, words, deps.fetch)) };
    }
    if (a.op === "choose") {
      const job = a.job as Job;
      const model = text(a.model, 200);
      const provider = text(a.provider, 40);
      if (!Object.hasOwn(jobs, job) || !provider || !model) throw new ByokError("bad_input");
      if (!available(job, provider, [model]).includes(model)) {
        if (!hosted || job !== "chat" || !PRESETS.some(p => p.id === provider))
          throw new ByokError("bad_input");
        const { key } = await db("answer_settings", { u, op: "resolve", a: { id: idOf(a.id), ...seen(a) } });
        const row = key as StoredKey | null;
        if (!row || row.provider !== provider || !row.models.includes(model)) throw new ByokError("bad_input");
      }
      const key = provider === "tempo" ? {} : { id: idOf(a.id), ...seen(a) };
      return settled(await db("answer_settings", { u, op: "choose", a: { job, provider, model, ...key } }));
    }
    if (a.op === "discover") {
      if (!await allowed(u)) return { reason: "first_words" };
      if (!deps.fetch && isFakeMode(env)) return { reason: "practice" };
      const id = idOf(a.id);
      if (!Number.isInteger(a.version)) throw new ByokError("bad_input");
      const args = { id, ...seen(a) };
      const row = (await db("answer_settings", { u, op: "resolve", a: args })).key as StoredKey | null;
      if (!row?.sealed || row.provider !== "custom") throw new ByokError("missing");
      const secret = await open(await serverKey(env), u, id, row.sealed);
      if (hosted && !(await import("../../parts/accounts/hosted")).metered(row.provider, secret))
        throw new ByokError("bad_input");
      const held = await heldBack(db, u);
      if (held) return held;
      const result = await discover(baseUrlFor("custom", row.base_url), secret, deps.resolve, deps.fetch);
      if (result.models) settled(await db("answer_settings", { u, op: "catalog", a: { ...args, models: result.models } }));
      return result;
    }
    if (a.op === "presets") return { presets: PRESETS.map(({ id, name }) => ({ id, name })) };
    if (a.op === "list") {
      const out = await db("ai_key", { u, op: "list", a: {} });
      const keys = Array.isArray(out.keys) ? (out.keys as Record<string, unknown>[]).map(view) : [];
      return { keys };
    }
    if (a.op === "add") {
      const secret = secretOf(a.key);
      if (a.provider === "custom" && a.discover === true) {
        const baseUrl = baseUrlFor("custom", text(a.baseUrl, 300) ?? "");
        if (!await allowed(u)) return { reason: "first_words" };
        if (!deps.fetch && isFakeMode(env)) return { reason: "practice" };
        const held = await heldBack(db, u);
        if (held) return refused(held);
        const result = await discover(baseUrl, secret, deps.resolve, deps.fetch);
        if (!result.models) return result;
        a = { ...a, models: result.models };
      }
      const form = formOf(a);
      if (hosted) {
        const check = await test(u, { ...form, baseUrl: form.base_url, key: secret }, deps);
        if (!check.ok) return refused(check);
      }
      // The form's own id. A double tap sends it twice and makes one key. A later turn with other content takes the
      // place of what this same form made. If somebody changed or removed that since, it answers `changed`.
      const once = a.once === undefined ? null : idOf(a.once);
      const turn = turnOf(a.turn);
      // Fail closed before anything is stored.
      const key = await serverKey(env);
      const id = once ?? (deps.newId ? deps.newId() : crypto.randomUUID());
      const sealed = await seal(key, u, id, secret);
      const mark = await markOf(env, u, id, [form.provider, form.label, form.base_url, form.models, secret]);
      const out = await db("ai_key", { u, op: "add", a: { id, ...form, sealed, hint: hintOf(secret), mark, ...turn } });
      if (out.changed) throw new ByokError("changed");
      if (out.full) return { error: "Up to 20 keys. Remove one first.", code: "full" };
      if (a.discover === true && form.provider === "custom")
        settled(await db("answer_settings", { u, op: "catalog", a: { id, version: 1, models: form.models } }));
      return out.replaced ? { id, replaced: true } : { id };
    }
    if (a.op === "replace") {
      const id = idOf(a.id);
      const secret = secretOf(a.key);
      // Only a key: the row, its name and its models stay. With a whole form, all of it is replaced at once.
      const form = a.provider === undefined ? {} : formOf(a);
      if (hosted) {
        if (!Number.isInteger(a.version)) throw new ByokError("bad_input");
        const check = await test(u, a.provider === undefined
          ? { id, ...seen(a), key: secret }
          : { ...form, baseUrl: a.baseUrl, key: secret }, deps);
        if (!check.ok) return refused(check);
      }
      // Sealed first. If that or the save fails, the old key has not changed.
      const sealed = await seal(await serverKey(env), u, id, secret);
      const hint = hintOf(secret);
      settled(await db("ai_key", { u, op: "replace", a: { id, ...form, sealed, hint, ...seen(a) } }));
      return { id, hint };
    }
    if (a.op === "remove") {
      const out = await db("ai_key", { u, op: "remove", a: { id: idOf(a.id), ...seen(a) } });
      if (out.stale) throw new ByokError("stale");
      return { removed: out.removed === true };
    }
    if (a.op === "test") return await test(u, a, deps);
    return { error: "Unknown action." };
  } catch (e) {
    if (e instanceof ByokError) return { error: e.message, code: e.code };
    if (hosted) return { error: "Could not check this connection. Try again.", code: "unavailable" };
    throw e;
  }
}

function refused(held: { reason?: string; message?: string; stop?: Omit<Stop, "text"> }) {
  const { reason: code = "unclear", message, stop } = held;
  if (message) return { code, error: message, message, stop };
  return { code, error: "The key did not pass the check. Check the key and model or choose another account." };
}

const STATUS: Record<string, number> = { missing: 404, stale: 409, changed: 409 };

/** POST /api/ai-keys. Same guards as /api/connect: Tempo session header, same site, JSON, signed in. */
async function answerKeys(request: NextRequest, db: Rpc = rpc, identity = owner) {
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({}, 403);
  try {
    const u = await identity(request);
    if (!u) return reply({}, 403);
    const raw = await readWords(request, 16 * 1024);
    if (!raw) return reply({}, 413);
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({}, 400);
    // A tab that was left open through a sign-in change must not try or store the first person's key for the second.
    const { expectedUser, ...a } = body;
    if (expectedUser !== undefined && expectedUser !== u) return reply({ code: "session", error: "Sign in again." }, 403);
    const out = await aiKeys(u, a, { db, env: process.env });
    return reply(out, out.error ? (STATUS[String(out.code)] ?? 400) : 200);
  } catch {
    return reply({}, 503);
  }
}
export const aiKeysRoute = takesWords(answerKeys);
