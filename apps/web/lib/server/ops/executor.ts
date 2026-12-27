import { publicHttpsUrl, siteOrigin } from "@/convex/lib/connections/config";
import {
  encryptSecret,
  decryptSecret,
  sha256Hex,
  loadConnectionsKey,
  secretAad,
} from "@/convex/lib/connections/crypto";
import { openMcpSession, McpCallError, type McpSession } from "@/convex/lib/connections/mcpClient";
import * as oauth from "@/convex/lib/connections/oauth";
import type { Input, Rpc } from "./connect";

type Grant = {
  resource: string;
  redirect: string;
  client: oauth.RegisteredClient;
  meta: oauth.AuthServerMetadata;
};
type Stored = Grant & { tokens: oauth.TokenSet; expires?: number };
export type Provider = { env: Record<string, string | undefined>; send: oauth.FetchLike };
const live: Provider = {
  env: process.env,
  send: (url, init) => fetch(url, { ...init, cache: "no-store", redirect: "error" }),
};

// Different requests can renew the same stored grant. Keep their result only
// until the last overlapping request has finished.
type Renewal = { pending: number; refused: boolean; saved?: oauth.TokenSet };
const renewals = new Map<string, Renewal>();

export function executor(u: string, db: Rpc, provider = live) {
  const { env, send } = provider;
  const resource = publicHttpsUrl(env.EXECUTOR_MCP_URL);
  const site = siteOrigin(env.SITE_URL);
  const redirect = site + "/api/connect/callback";
  const store = (op: string, a: Input = {}) => db("connect_executor", { u, op, a });
  async function key(retiring = false) {
    const k = await loadConnectionsKey(env);
    if (!k || (!retiring && (!resource || !site || env.TEMPO_EXECUTOR_ENABLED !== "true")))
      throw Error("Unavailable");
    return k;
  }
  async function seal(value: unknown, field: string, user = u) {
    return encryptSecret(await key(), JSON.stringify(value), secretAad(user, field));
  }
  async function open<T>(cipher: unknown, field: string, user = u, retiring = false): Promise<T> {
    if (typeof cipher !== "string") throw Error("Unavailable");
    return JSON.parse(await decryptSecret(await key(retiring), cipher, secretAad(user, field)));
  }
  async function encode(grant: Grant, tokens: oauth.TokenSet) {
    const expires =
      tokens.expiresIn === undefined ? undefined : Date.now() + tokens.expiresIn * 1000;
    return seal(
      {
        resource: grant.resource,
        redirect: grant.redirect,
        client: grant.client,
        meta: grant.meta,
        tokens,
        expires,
      },
      "grant"
    );
  }
  async function start() {
    if (!resource || !site || !env.TEMPO_CRON_SECRET?.trim()) throw Error("Unavailable");
    await key();
    await cleanup();
    const discovery = await oauth.discoverProtectedResource(send, resource);
    const meta = await oauth.fetchAuthServerMetadata(send, discovery.issuer);
    const { issuer, tokenEndpoint: endpoint, authorizationEndpoint: authorize } = meta;
    const owner = JSON.stringify([issuer, redirect, endpoint]);
    const cached = await store("client", { issuer, redirect, endpoint });
    const client = cached.client
      ? await open<oauth.RegisteredClient>(cached.client, "client", owner)
      : await oauth.registerClient(send, meta, { redirectUri: redirect, clientUri: site });
    const state = oauth.createState();
    const hash = await sha256Hex(state);
    const { verifier, challenge } = await oauth.createPkce();
    const pending = await seal({ meta, client, resource, redirect, verifier }, hash);
    await store("start", {
      hash,
      issuer,
      redirect,
      resource,
      endpoint,
      authorize,
      pending,
      clientId: client.clientId,
      client: await seal(client, "client", owner),
      method: client.tokenEndpointAuthMethod,
    });
    return {
      url: oauth.buildAuthorizationUrl(meta, {
        resource,
        redirectUri: redirect,
        state,
        challenge,
        clientId: client.clientId,
        scope: oauth.chooseScope(discovery.resourceScope, meta),
      }),
    };
  }
  async function callback(params: URLSearchParams) {
    if (!env.TEMPO_CRON_SECRET?.trim()) throw Error("Unavailable");
    const hash = await sha256Hex(params.get("state") ?? "");
    const { pending } = await store("consume", { hash });
    const grant = await open<Grant & { verifier: string }>(pending, hash);
    const { meta, client } = grant;
    const code = params.get("code");
    if (
      !resource ||
      resource !== grant.resource ||
      redirect !== grant.redirect ||
      !code ||
      params.has("error") ||
      ((meta.issParameterSupported || params.has("iss")) && params.get("iss") !== meta.issuer)
    )
      throw Error("Invalid callback");
    const tokens = await oauth.exchangeCode(send, {
      resource,
      client,
      tokenEndpoint: meta.tokenEndpoint,
      redirectUri: redirect,
      code,
      codeVerifier: grant.verifier,
    });
    const candidate = await stage(grant, tokens, tokens);
    try {
      const session = openMcpSession(send, { url: resource, accessToken: tokens.accessToken });
      try {
        if (!(await session.listTools()).some((t) => t.name === "search"))
          throw Error("No Executor catalog");
      } finally {
        session.close();
      }
    } catch (error) {
      await discard(candidate.staged, grant, tokens);
      throw error;
    }
    const saved = await save("commit", { hash, id: crypto.randomUUID() }, grant, tokens, candidate);
    await cleanup(saved.retired);
  }

  async function stage(grant: Grant, tokens: oauth.TokenSet, issued: oauth.TokenSet) {
    const staged = crypto.randomUUID();
    try {
      const sealed = await encode(grant, tokens);
      const result = await db("executor_cleanup", { op: "stage", a: { user: u, staged, sealed } });
      if (result.error || result.ok === false) throw Error("Unavailable");
      return { sealed, staged };
    } catch (error) {
      await endGrant(grant, issued);
      throw error;
    }
  }

  async function discard(id: string, grant: Grant, issued: oauth.TokenSet, keep?: oauth.TokenSet) {
    if ((await endGrant(grant, issued, keep)).revoked)
      await db("executor_cleanup", { op: "finish", a: { ids: [id] } }).catch(() => {});
  }

  async function save(op: "commit" | "refresh", args: Input, grant: Grant,
    issued: oauth.TokenSet, candidate: { sealed: string; staged: string }): Promise<Input> {
    try {
      const result = await store(op, { ...args, ...candidate });
      if (result.error || result.ok === false) throw Error("Reconnect");
      return result;
    } catch (error) {
      // If confirmation also fails, leave possibly live tokens alone and let the person retry.
      const current = await store("read", { confirm: true }).catch(() => { throw error; });
      if (current.sealed === candidate.sealed) return {};
      if (current.sealed === null || typeof current.sealed === "string") {
        const keep = current.sealed ? (await open<Stored>(current.sealed, "grant")).tokens : undefined;
        await discard(candidate.staged, grant, issued, keep);
      }
      throw error;
    }
  }

  async function endGrant({ meta, client }: Grant, tokens: oauth.TokenSet, keep?: oauth.TokenSet) {
    const { revocationEndpoint } = meta;
    if (!revocationEndpoint) return { revoked: false };
    const controller = new AbortController();
    const bounded: oauth.FetchLike = (url, init) => send(url, { ...init, signal: controller.signal });
    const revoke = (token: string | undefined, tokenTypeHint: "refresh_token" | "access_token") =>
      !token || token === keep?.refreshToken || token === keep?.accessToken ||
      oauth.revokeToken(bounded, { token, tokenTypeHint, client, revocationEndpoint });
    // Both requests share one deadline, even when the provider ignores cancellation.
    const deadline = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => {
      controller.abort();
      deadline.resolve(false);
    }, 1000);
    try {
      const ended = Promise.all([
        revoke(tokens.refreshToken, "refresh_token"),
        revoke(tokens.accessToken, "access_token"),
      ]).then((results) => results.every(Boolean));
      return { revoked: await Promise.race([ended, deadline.promise]) };
    } catch {
      return { revoked: false };
    } finally {
      clearTimeout(timer);
    }
  }
  async function cleanup(first?: unknown) {
    const work = async () => {
      const { rows, expired } = await db("executor_cleanup", { op: "claim", a: { first } });
      if (!Array.isArray(rows)) return null;
      const done = await Promise.all(rows.slice(0, 3).map(async (row) => {
        try {
          const old = await open<Stored>(row.sealed, "grant", row.user, true);
          const keep = row.current ? (await open<Stored>(row.current, "grant", row.user, true)).tokens : undefined;
          return (await endGrant(old, old.tokens, keep)).revoked ? row.id : null;
        } catch {
          return null;
        }
      }));
      const ids = done.filter(Boolean);
      if (ids.length) await db("executor_cleanup", { op: "finish", a: { ids } });
      return { claimed: done.length, revoked: ids.length, expired: typeof expired === "number" ? expired : 0,
        ended: ids.includes(first) };
    };
    const timeout = Promise.withResolvers<null>();
    const timer = setTimeout(() => timeout.resolve(null), 1500);
    try {
      return await Promise.race([work().catch(() => null), timeout.promise]);
    } finally {
      clearTimeout(timer);
    }
  }
  async function disconnect() {
    const { retired } = await store("disconnect");
    return { revoked: (await cleanup(retired))?.ended ?? false };
  }
  async function renew(grant: Stored, id: string, sealed: string) {
    const round: Renewal = renewals.get(sealed) ?? { pending: 0, refused: false };
    renewals.set(sealed, round);
    round.pending++;
    try {
      const { refreshToken } = grant.tokens;
      if (!refreshToken) {
        round.refused = true;
        throw Error("Reconnect");
      }
      const issued = await oauth.refreshTokens(send, {
        refreshToken,
        client: grant.client,
        tokenEndpoint: grant.meta.tokenEndpoint,
        resource: grant.resource,
      }).catch((error) => {
        if (error instanceof oauth.OAuthFlowError && (error.kind === "invalid_grant" || error.kind === "invalid_client"))
          round.refused = true;
        throw error;
      });
      const tokens = { ...issued, refreshToken: issued.refreshToken ?? refreshToken };
      const candidate = await stage(grant, tokens, issued);
      await save("refresh", { id, before: sealed }, grant, issued, candidate);
      round.saved = tokens;
      return { tokens, sealed: candidate.sealed };
    } finally {
      if (--round.pending === 0) {
        renewals.delete(sealed);
        if (round.refused && !round.saved) await store("reauth", { id, before: sealed });
      }
    }
  }
  async function use<T>(work: (session: McpSession, id: string) => Promise<T>) {
    await cleanup();
    const { id, sealed } = await store("read");
    const grant = await open<Stored>(sealed, "grant");
    if (!resource || grant.resource !== resource || typeof id !== "string" || typeof sealed !== "string")
      throw Error("Reconnect");
    const used = grant.expires !== undefined && grant.expires < Date.now() + 30000
      ? await renew(grant, id, sealed)
      : { tokens: grant.tokens, sealed };
    const session = openMcpSession(send, { url: resource, accessToken: used.tokens.accessToken });
    try {
      return await work(session, id);
    } catch (e) {
      if (e instanceof McpCallError && e.kind === "unauthorized") await store("reauth", { id, before: used.sealed });
      throw e;
    } finally {
      session.close();
    }
  }
  return { start, callback, disconnect, use, cleanup };
}

// Maintenance has no session. Only the claimed row supplies the owner for its seal.
export async function cleanExecutor(db: Rpc, provider = live) {
  const worker = executor("00000000-0000-0000-0000-000000000000", db, provider);
  const counts = { claimed: 0, revoked: 0, expired: 0 };
  for (let batch = 0; batch < 4; batch++) {
    const result = await worker.cleanup();
    if (!result) throw Error("Unavailable");
    counts.claimed += result.claimed;
    counts.revoked += result.revoked;
    counts.expired += result.expired;
    if (!result.claimed) break;
  }
  return counts;
}
