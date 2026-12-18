import { createServerClient, getAccessTokenCookieName, getRefreshTokenCookieName, refreshAuth } from "@insforge/sdk/ssr";
import { betaAccess, inviteRequired } from "@/lib/insforge/beta-admission";
import { readInsforgeEntryIdentity } from "@/lib/insforge/server-session";
import { NextRequest } from "next/server";
import { parseDataBackend } from "@/lib/backend-flag";
import { readInsforgeConfig, SESSION_REQUEST_HEADER } from "@/lib/insforge/client";

const UPSTREAM_TIMEOUT_MS = 8_000;

function sessionResponse(
  status: number,
  user?: { id: string; email: string } | null,
  cookies?: Headers
) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const cookie of cookies?.getSetCookie() ?? []) headers.append("set-cookie", cookie);
  const id = user?.id?.trim();
  return Response.json({ user: id ? { id, email: user?.email ?? "" } : null }, { status, headers });
}

export async function POST(request: NextRequest): Promise<Response> {
  if (request.headers.get(SESSION_REQUEST_HEADER) !== "1") return sessionResponse(403);

  const config = readInsforgeConfig({
    url: process.env.NEXT_PUBLIC_INSFORGE_URL,
    anonKey: process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY,
  });
  if (parseDataBackend(process.env.NEXT_PUBLIC_DATA_BACKEND) !== "insforge" || !config) {
    return sessionResponse(503);
  }

  try {
    if (new URL(config.baseUrl).protocol !== "https:") return sessionResponse(503);

    const deadline = AbortSignal.any([request.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]);
    const fetchUpstream = Object.assign(
      (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
        fetch(input, {
          ...init,
          redirect: "error",
          signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
        }),
      { preconnect: fetch.preconnect }
    );
    const options = { ...config, cookies: request.cookies, retryCount: 0, fetch: fetchUpstream };
    if (inviteRequired()) {
      const current = await readInsforgeEntryIdentity(request);
      if (current) return betaAccess(current) === "approved" ? sessionResponse(200, current.user) : sessionResponse(403);
      if (!request.cookies.has(getRefreshTokenCookieName())) return sessionResponse(401);
    }
    const { data, error } = await createServerClient(options).auth.getCurrentUser();
    if (inviteRequired() && data?.user) return sessionResponse(403);
    if (!error && data?.user) return sessionResponse(200, data.user);
    if (error && error.statusCode !== 401) return sessionResponse(503);
    if (!request.cookies.has(getRefreshTokenCookieName())) return sessionResponse(401);

    const result = await refreshAuth({
      ...options,
      options: { accessToken: { secure: true, httpOnly: !!process.env.NEXT_PUBLIC_TEST_SITE }, refreshToken: { secure: true } },
    });
    if (result.error) return sessionResponse(result.error.statusCode === 401 ? 401 : 503);
    if (!result.data?.user?.id) return sessionResponse(503);
    if (inviteRequired()) {
      if (!result.accessToken) return sessionResponse(403);
      const renewed = new NextRequest(request.url);
      renewed.cookies.set(getAccessTokenCookieName(), result.accessToken);
      const identity = await readInsforgeEntryIdentity(renewed);
      if (betaAccess(identity) !== "approved" || identity?.user.id !== result.data.user.id)
        return sessionResponse(403);
    }
    return sessionResponse(200, result.data.user, result.response.headers);
  } catch {
    return sessionResponse(503);
  }
}
