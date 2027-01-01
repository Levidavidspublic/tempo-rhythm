import { createServerClient, getAccessTokenCookieName } from "@insforge/sdk/ssr";
import type { NextRequest } from "next/server";

const UPSTREAM_TIMEOUT_MS = 8_000;

// Request-local diagnostic only. A timeout, malformed reply or failed gate
// lookup must never spend a one-use refresh token.
const rejected = new WeakSet<object>();
export function accessRejected(request: NextRequest) {
  return rejected.has(request);
}

type InsforgeSessionEnv = {
  url?: string;
  anonKey?: string;
};

type InsforgeClient = ReturnType<typeof createServerClient>;
type InsforgeUser = NonNullable<
  Awaited<ReturnType<InsforgeClient["auth"]["getCurrentUser"]>>["data"]["user"]
>;

async function withInsforgeSession<T>(
  request: Pick<NextRequest, "cookies" | "signal">,
  read: (client: InsforgeClient, user: InsforgeUser) => Promise<T>,
  env: InsforgeSessionEnv | undefined,
  fetchUpstream: typeof fetch
): Promise<T | null> {
  env ??= {
    url: process.env.NEXT_PUBLIC_INSFORGE_URL,
    anonKey: process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY,
  };
  // A second read on this request may already use a rotated token.
  rejected.delete(request);
  const baseUrl = env.url?.trim();
  const anonKey = env.anonKey?.trim();
  if (!baseUrl || !anonKey || !request.cookies.get(getAccessTokenCookieName())?.value.trim()) {
    return null;
  }

  try {
    if (new URL(baseUrl).protocol !== "https:") return null;

    const deadline = AbortSignal.any([request.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]);
    let refused = false;
    const client = createServerClient({
      baseUrl,
      anonKey,
      cookies: request.cookies,
      retryCount: 0,
      timeout: UPSTREAM_TIMEOUT_MS,
      fetch: Object.assign(
        async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
          const response = await fetchUpstream(input, {
            ...init,
            cache: "no-store",
            redirect: "error",
            signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
          });
          refused = response.status === 401;
          return response;
        },
        { preconnect: fetchUpstream.preconnect }
      ),
    });
    const { data, error } = await client.auth.getCurrentUser();
    if (refused) rejected.add(request);
    const user = data?.user;
    if (error || typeof user?.id !== "string" || !user.id.trim()) return null;
    return await read(client, user);
  } catch {
    return null;
  }
}

export async function hasVerifiedInsforgeSession(
  request: Pick<NextRequest, "cookies" | "signal">,
  env?: InsforgeSessionEnv,
  fetchUpstream = fetch
): Promise<boolean> {
  return (await withInsforgeSession(request, async () => true, env, fetchUpstream)) === true;
}

export function readInsforgeEntryIdentity(
  request: Pick<NextRequest, "cookies" | "signal">,
  env?: InsforgeSessionEnv,
  fetchUpstream = fetch
) {
  return withInsforgeSession(
    request,
    async (client, user) => {
      if (user.emailVerified !== true) return { user, gate: null };
      const { data: gate, error } = await client.database
        .from("account_gate")
        .select("user_id,email,legacy_convex_id,approval_status,is_active,deleted_at")
        .eq("user_id", user.id)
        .single();
      return { user, gate: error ? null : gate };
    },
    env,
    fetchUpstream
  );
}
