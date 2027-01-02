import {
  accessTokenCookieOptions,
  getAccessTokenCookieName,
  getRefreshTokenCookieName,
  refreshAuth,
  refreshTokenCookieOptions,
  setAuthCookies,
} from "@insforge/sdk/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { betaAccess, type BetaIdentity } from "../insforge/beta-admission";
import { accessRejected } from "../insforge/server-session";
import { sameOriginSignOut } from "../surface";
import { keyed } from "./db";
import { handoff, type Rotation } from "./handoff";
import { visitRefused } from "./session";

const lifetime = 30 * 86400000;
export const deadlineCookie = "tempo_session_until";
const access = getAccessTokenCookieName();
const refresh = getRefreshTokenCookieName();
type Jar = Pick<NextResponse["cookies"], "get" | "set">;

function stamp(token: string, end: number) {
  return end + "." + keyed("session-end", end + ":" + token);
}

function persist(jar: Jar, token: string, end: number) {
  const expires = new Date(end);
  jar.set(refresh, token, { ...refreshTokenCookieOptions(token), secure: true, expires });
  jar.set(deadlineCookie, stamp(token, end), {
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export function startSession(jar: Jar) {
  const token = jar.get(refresh)?.value;
  if (token) persist(jar, token, Date.now() + lifetime);
}

// Share the SDK rotation across tabs and a short retry after a dropped response.
// Never cache admission. Every request reads the current account and gate.
type Reply = Rotation | "ended" | null;
const rotations = new Map<string, Promise<Reply>>();
async function rotate(token: string): Promise<Reply> {
  const retry = handoff(token);
  const id = retry.id;
  const baseUrl = process.env.NEXT_PUBLIC_INSFORGE_URL;
  const anonKey = process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY;
  if (!baseUrl || !anonKey || new URL(baseUrl).protocol !== "https:") return null;
  const pending = rotations.get(id);
  if (pending) return pending;
  if (rotations.size >= 1024) return null;
  let durable = false;
  const task = (async (): Promise<Reply> => {
    const saved = await retry.read();
    if (saved) {
      durable = true;
      return saved;
    }
    let refused = false;
    const result = await refreshAuth({
      baseUrl,
      anonKey,
      refreshToken: token,
      fetch: Object.assign(
        async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
          const response = await fetch(url, {
            ...init,
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(8000),
          });
          refused = response.status === 401;
          return response;
        },
        { preconnect: fetch.preconnect }
      ),
    });
    if (refused) return "ended";
    const { accessToken, refreshToken } = result;
    if (!accessToken || !refreshToken) return null;
    const reply = { accessToken, refreshToken };
    const owner = result.data?.user?.id;
    if (owner) {
      // Even if persistence fails, deliver the rotated cookies to this browser.
      durable = await retry.save(owner, reply).then(() => true, () => false);
    }
    return reply;
  })();
  rotations.set(id, task);
  try {
    const result = await task;
    if (!durable && result && result !== "ended") {
      setTimeout(() => rotations.delete(id), 30000).unref();
    } else rotations.delete(id);
    return result;
  } catch (error) {
    rotations.delete(id);
    throw error;
  }
}

export async function sessionForRequest(
  request: NextRequest,
  read: (request: NextRequest) => Promise<BetaIdentity>,
  renewed: (write: (response: NextResponse) => void) => void,
  unavailable?: () => void
): Promise<BetaIdentity> {
  // The beta proxy deliberately answers 403 for both outages and denials.
  // Only an explicit refusal on the session endpoint can end the browser session.
  function ended(write?: (response: NextResponse) => void) {
    if (request.nextUrl.pathname === "/api/auth/insforge/refresh")
      renewed((response) => {
        write?.(response);
        response.headers.set("x-tempo-session-ended", "1");
      });
    return null;
  }
  function checked(identity: BetaIdentity) {
    if (visitRefused(request)) return ended();
    if (identity && !identity.gate && identity.user.emailVerified) unavailable?.();
    // A waiting account has no workspace, so an open one belongs to somebody else or is closed now.
    if (identity?.gate && (["revoked", "pending"].includes(betaAccess(identity)) ||
        identity.gate.deleted_at != null || identity.gate.is_active === false)) {
      ended();
    }
    return identity;
  }
  const marker = request.cookies.get(deadlineCookie)?.value;
  const token = request.cookies.get(refresh)?.value;
  // Existing sessions without a deadline can finish their current access interval.
  if (!marker) {
    if (!token && !request.cookies.has(access)) ended();
    const identity = await read(request);
    if (!identity && accessRejected(request)) return ended();
    if (!identity && request.cookies.has(access) && !visitRefused(request)) unavailable?.();
    return checked(identity);
  }
  const end = Number(marker.split(".")[0]);
  try {
    if (!token || !Number.isSafeInteger(end) || marker !== stamp(token, end)) return ended();
    if (end <= Date.now()) return ended();
    const nextEnd = Date.now() + lifetime;
    const current = request.cookies.get(access)?.value;
    if (current) {
      const identity = await read(request);
      // Only a rotation can roll the deadline. A late read could overwrite
      // both the new token and its matching signature, or undo sign-out.
      if (identity) return checked(identity);
      if (visitRefused(request)) return ended();
      if (!accessRejected(request)) {
        unavailable?.();
        return null;
      }
    }
    const reading = request.method === "GET" || request.method === "HEAD";
    const site = request.headers.get("sec-fetch-site");
    const origin = request.headers.get("origin");
    // A link may arrive from another site. Only a top-level document navigation qualifies.
    const { pathname } = request.nextUrl;
    const navigation =
      request.method === "GET" &&
      request.headers.get("sec-fetch-mode") === "navigate" &&
      request.headers.get("sec-fetch-dest") === "document" &&
      (pathname === "/api/connect/callback" || !/^\/(?:api|trpc)(?:\/|$)/.test(pathname));
    if (site && site !== "same-origin" && site !== "none" && !navigation) return null;
    if (
      !navigation &&
      origin &&
      new URL(origin).host !== (request.headers.get("host") ?? request.nextUrl.host)
    )
      return null;
    if (!reading && !sameOriginSignOut(request)) return null;
    const tokens = await rotate(token);
    if (tokens === "ended") return ended();
    if (!tokens) {
      unavailable?.();
      return null;
    }
    if (Date.now() >= end) return ended();
    request.cookies.set(access, tokens.accessToken);
    request.cookies.set(refresh, tokens.refreshToken);
    request.cookies.set(deadlineCookie, stamp(tokens.refreshToken, nextEnd));
    const identity = await read(request).catch(() => null);
    const state = betaAccess(identity);
    // Keep a successful rotation through a temporary lookup failure. The
    // request still has to pass the usual identity and gate checks.
    const retryIdentity = !visitRefused(request) && !accessRejected(request) &&
      (!identity || (identity.user.emailVerified && !identity.gate));
    if (!identity && request.cookies.has(access) && !visitRefused(request)) unavailable?.();
    if (!retryIdentity && state !== "approved" && state !== "pending") return checked(identity);
    const write = (response: NextResponse) => {
      const expiry = accessTokenCookieOptions(tokens.accessToken).expires;
      const expires = new Date(Math.min(expiry?.getTime() ?? nextEnd, nextEnd));
      setAuthCookies(response.cookies, tokens, {
        options: { accessToken: { secure: true, expires }, refreshToken: { secure: true } },
      });
      persist(response.cookies, tokens.refreshToken, nextEnd);
    };
    renewed(write);
    if (retryIdentity) return checked(identity);
    if (state === "pending") ended(write);
    return identity;
  } catch {
    unavailable?.();
    return null;
  }
}
