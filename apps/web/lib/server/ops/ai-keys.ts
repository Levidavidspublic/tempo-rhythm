// Settings → AI keys (TRD §4.3): add, list, remove and test the user's own AI keys.
// The plain key is read once from the request, sealed here, and never sent back.
import type { NextRequest } from "next/server";
import {
  ByokError,
  baseUrlFor,
  hintOf,
  open,
  parseModels,
  PRESETS,
  type StoredKey,
  seal,
  serverKey,
  testEndpoint,
} from "../../ai/byok";
import { readBodyLimited } from "../read-body";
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
};

type Deps = {
  db: Rpc;
  env: Record<string, string | undefined>;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  newId?: () => string;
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
  };
}

/** One op for one signed-in user. Returns a JSON-safe object without any key value. */
export async function aiKeys(u: string, a: Record<string, unknown>, deps: Deps): Promise<Record<string, unknown>> {
  const { db, env } = deps;
  try {
    if (a.op === "presets") return { presets: PRESETS.map(({ id, name }) => ({ id, name })) };
    if (a.op === "list") {
      const out = await db("ai_key", { u, op: "list", a: {} });
      const keys = Array.isArray(out.keys) ? (out.keys as Record<string, unknown>[]).map(view) : [];
      return { keys };
    }
    if (a.op === "add") {
      const provider = text(a.provider, 40);
      const label = text(a.label, 80);
      const secret = text(a.key, 4000);
      if (!provider || !label || !secret || /\s/.test(secret)) throw new ByokError("bad_input");
      const baseUrl = baseUrlFor(provider, typeof a.baseUrl === "string" ? a.baseUrl : undefined);
      const models = parseModels(a.models);
      // Fail closed before anything is stored.
      const key = await serverKey(env);
      const id = deps.newId ? deps.newId() : crypto.randomUUID();
      const sealed = await seal(key, u, id, secret);
      const out = await db("ai_key", {
        u,
        op: "add",
        a: { id, provider, label, base_url: baseUrl, models, sealed, hint: hintOf(secret) },
      });
      if (out.full) return { error: "Up to 20 keys. Remove one first.", code: "full" };
      return { id };
    }
    if (a.op === "remove") {
      const id = text(a.id, 64);
      if (!id) throw new ByokError("bad_input");
      const out = await db("ai_key", { u, op: "remove", a: { id } });
      return { removed: out.removed === true };
    }
    if (a.op === "test") {
      const id = text(a.id, 64);
      if (!id) throw new ByokError("bad_input");
      const out = await db("ai_key", { u, op: "get", a: { id } });
      const k = out.key as StoredKey | null | undefined;
      if (!k?.sealed) return { ok: false, reason: "missing" };
      const model = text(a.model, 200) ?? k.models[0];
      if (!model) throw new ByokError("bad_input");
      const apiKey = await open(await serverKey(env), u, k.id, k.sealed);
      return testEndpoint({ provider: k.provider, baseUrl: k.base_url, apiKey, byok: true }, model, deps.fetch);
    }
    return { error: "Unknown action." };
  } catch (e) {
    if (e instanceof ByokError) return { error: e.message, code: e.code };
    throw e;
  }
}

/** POST /api/ai-keys. Same guards as /api/connect: Tempo session header, same site, JSON, signed in. */
export async function aiKeysRoute(request: NextRequest, db: Rpc = rpc, identity = owner) {
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({}, 403);
  try {
    const u = await identity(request);
    if (!u) return reply({}, 403);
    const raw = await readBodyLimited(request, 16 * 1024);
    if (!raw) return reply({}, 413);
    const a = JSON.parse(raw);
    if (!a || typeof a !== "object" || Array.isArray(a)) return reply({}, 400);
    const out = await aiKeys(u, a, { db, env: process.env });
    return reply(out, out.error ? 400 : 200);
  } catch {
    return reply({}, 503);
  }
}
