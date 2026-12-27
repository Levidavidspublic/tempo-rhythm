import { agents } from "./agents";
import { skills } from "./skills";
import { memory } from "./catalog";
import { executor, type Provider } from "./executor";
import { createAdminClient } from "@insforge/sdk";
import type { NextRequest } from "next/server";
import { betaAccess } from "../../insforge/beta-admission";
import { readBetaIdentity } from "../../access/session";
import { readBodyLimited } from "../read-body";
import { generateToken, hashToken, tokenDisplayPrefix } from "@/convex/lib/mcp/token";

export type Input = Record<string, unknown>;
export type Rpc = (name: string, args: Input) => Promise<Input>;
export const rpc: Rpc = async (name, args) => {
  const baseUrl = process.env.NEXT_PUBLIC_INSFORGE_URL;
  const apiKey = process.env.INSFORGE_API_KEY;
  if (!baseUrl || !apiKey || new URL(baseUrl).protocol !== "https:") throw Error("Unavailable");
  const admin = createAdminClient({
    baseUrl,
    apiKey,
    retryCount: 0,
    timeout: 10000,
    fetch: Object.assign(
      (url: Parameters<typeof fetch>[0], init?: RequestInit) =>
        fetch(url, { ...init, redirect: "error", cache: "no-store" }),
      { preconnect: fetch.preconnect }
    ),
  });
  const { data, error } = await admin.database.rpc(name, args);
  if (error || !data || typeof data !== "object") throw Error("Unavailable");
  return data as Input;
};

export function reply(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store", ...headers },
  });
}
export async function owner(request: NextRequest, read = readBetaIdentity) {
  const identity = await read(request);
  return identity && betaAccess(identity) === "approved" ? identity.user.id : null;
}

export async function connect(
  request: NextRequest,
  action: string,
  db = rpc,
  identity: (request: NextRequest) => Promise<string | null> = owner,
  provider?: Provider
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
    const raw = await readBodyLimited(request, action === "skills" ? 6000000 : 256 * 1024);
    if (!raw) return reply({}, 413);
    const a = JSON.parse(raw);
    if (!a || typeof a !== "object" || Array.isArray(a)) return reply({}, 400);
    if (action === "agents") return reply(await agents(u, a, db, provider));
    if (action === "skills") return reply(await skills(u, a, db));
    if (action === "memory") return reply(await executor(u, db, provider).use((s) => memory(s, a)));
    if (action === "executor") {
      const client = executor(u, db, provider);
      if (a.op === "start") return reply(await client.start());
      if (a.op === "disconnect") return reply(await client.disconnect());
    }
    if (action === "tokens") {
      const { op } = a;
      if (op === "create") {
        if (typeof a.name !== "string" || !a.name.trim() || a.name.length > 80)
          return reply({}, 400);
        const token = generateToken();
        const result = await db("connect_tokens", {
          u,
          op,
          a: {
            hash: await hashToken(token),
            prefix: tokenDisplayPrefix(token),
            name: a.name.trim(),
          },
        });
        return result.full ? reply({}, 409) : reply({ ...result, token });
      }
      if (op === "list" || op === "revoke")
        return reply(await db("connect_tokens", { u, op, a: { id: a.id } }));
    }
    return reply({}, 404);
  } catch {
    return reply({}, 503);
  }
}
