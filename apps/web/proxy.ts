import { getRefreshTokenCookieName } from "@insforge/sdk/ssr";
import { type NextFetchEvent, type NextRequest, NextResponse } from "next/server";
import { testLock, testSite, TEST_HOST } from "./lib/test-site";
import { betaRoute } from "./components/flow/routes";
import { DATA_BACKEND } from "./lib/backend-flag";
import { E2E_WIRING_ROUTES } from "./lib/e2eWiringRoutes";
import { betaAccess, type BetaIdentity } from "./lib/insforge/beta-admission";
import { readInsforgeEntryIdentity } from "./lib/insforge/server-session";
import {
  previewSignInBounce,
  previewSignInCookieHeaders,
  signedPreviewSignInHint,
} from "./lib/preview-sign-in-origin";
import {
  CALENDAR_E2E_BYPASS_OPTION,
  hasAuthenticatedEntrySession,
  isInsforgeRefreshRequest,
  PUBLIC_ROUTE_PATTERNS,
} from "./lib/rootEntry";
import {
  appProxyApplies,
  betaSignOutPath,
  sameOriginSignOut,
  type ComingSoonDecision,
  decideComingSoon,
  decideLaunchRequest,
  isBetaStaticAsset,
  requestSurface,
} from "./lib/surface";

// Do not even initialize Convex auth or its route matchers on another surface.
async function createAppProxy() {
  const { convexAuthNextjsMiddleware, createRouteMatcher, nextjsMiddlewareRedirect } = await import(
    "@convex-dev/auth/nextjs/server"
  );
  const { fetchQuery } = await import("convex/nextjs");
  const { api } = await import("@/convex/_generated/api");
  const { decidePairedEntry, hasPairedEntryIdentity } = await import("./lib/insforge/paired-entry");

  const isPublicRoute = createRouteMatcher([...PUBLIC_ROUTE_PATTERNS]);

  const isCoreTaskViewRoute = createRouteMatcher([
    "/today",
    "/tasks",
    "/tasks/priority",
    "/tasks/energy",
    "/tasks/checklists",
    "/projects",
    "/projects/(.*)",
  ]);

  // Wiring smoke specs (tests/e2e/wiring/) open these signed out under the same dev-only bypass.
  const isWiringE2eRoute = createRouteMatcher([...E2E_WIRING_ROUTES]);

  return convexAuthNextjsMiddleware(async (request: NextRequest, ctx) => {
    if (
      process.env.NODE_ENV !== "production" &&
      process.env.TEMPO_E2E_AUTH_BYPASS === "1" &&
      process.env.NEXT_PUBLIC_TEMPO_E2E_AUTH_BYPASS === "1" &&
      (isCoreTaskViewRoute(request) || isWiringE2eRoute(request))
    ) {
      return;
    }

    const { convexAuth } = ctx;
    const isCalendarE2eBypass =
      process.env.NODE_ENV !== "production" &&
      process.env.TEMPO_E2E_PUBLIC_CALENDAR === "1" &&
      request.nextUrl.pathname === "/calendar";
    const isPublic = isPublicRoute(request);
    const needsEntryDecision = request.nextUrl.pathname === "/" || !isPublic;
    let hasInsforgeSession = false;
    const isAuthenticated =
      needsEntryDecision &&
      (await hasAuthenticatedEntrySession(
        convexAuth.isAuthenticated,
        DATA_BACKEND === "insforge"
          ? () =>
              hasPairedEntryIdentity(
                async () => {
                  const token = await convexAuth.getToken();
                  return token ? fetchQuery(api.users.getCurrentUser, {}, { token }) : null;
                },
                async () => {
                  const insforge = await readInsforgeEntryIdentity(request);
                  hasInsforgeSession = insforge !== null;
                  return insforge;
                }
              )
          : undefined
      ));

    const entry = decidePairedEntry(
      {
        pathname: request.nextUrl.pathname,
        search: request.nextUrl.search,
        isAuthenticated,
        isPublicRoute: isPublic,
        [CALENDAR_E2E_BYPASS_OPTION]: isCalendarE2eBypass,
      },
      hasInsforgeSession
    );
    if (entry.denied && entry.redirect) {
      if (request.method === "GET" && !/^\/(?:api|trpc)(?:\/|$)/.test(request.nextUrl.pathname)) {
        const response = nextjsMiddlewareRedirect(request, entry.redirect);
        response.headers.set("cache-control", "no-store");
        return response;
      }
      return new NextResponse("Tempo could not verify access for this account.", {
        status: 403,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
          link: `<${entry.redirect}>; rel="alternate"`,
        },
      });
    }
    if (entry.redirect) return nextjsMiddlewareRedirect(request, entry.redirect);
  });
}

let appProxy: ReturnType<typeof createAppProxy> | undefined;

/**
 * Coming-soon surface (live, see lib/surface.ts): deny by default. Only "/", the waitlist API and
 * the payment webhook answer; everything else is 404. Runs before any sign-in or backend code.
 */
function publicSurfaceResponse(request: NextRequest, decision: ComingSoonDecision): NextResponse {
  switch (decision.action) {
    case "rewrite":
      return NextResponse.rewrite(new URL(decision.to, request.url));
    case "redirect":
      return NextResponse.redirect(new URL(decision.to, request.url), 308);
    case "next":
      return NextResponse.next();
    default:
      return new NextResponse("Not found", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      });
  }
}

const PAID_PATH =
  /^\/(?:checkout|success|billing|pricing|premium|upgrade|plans|subscription|settings\/(?:billing|subscription))(?:\/|$)|^\/api\/checkout/i;

export async function betaProxy(
  request: NextRequest,
  read: (request: NextRequest) => Promise<BetaIdentity> = readInsforgeEntryIdentity
): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const { method, headers } = request;
  const action = headers.has("next-action");
  const reading = method === "GET" || method === "HEAD";
  const signIn = pathname === "/sign-in" || pathname === "/sign-in/verify";
  const closed = () => publicSurfaceResponse(request, { action: "not-found" });

  if (request.nextUrl.buildId || headers.has("x-nextjs-data") || PAID_PATH.test(pathname))
    return closed();
  if (action) return signIn && method === "POST" ? NextResponse.next() : closed();

  const launch = decideLaunchRequest(pathname, method, false);
  if (launch.action !== "not-found") return publicSurfaceResponse(request, launch);
  if (pathname.startsWith("/_next")) {
    return reading && isBetaStaticAsset(pathname) ? NextResponse.next() : closed();
  }
  if (signIn || pathname === "/privacy" || pathname === "/terms") {
    if (!reading) return closed();
    if (pathname !== "/sign-in") return NextResponse.next();
    // Presentation only. Overwrite any client hint. Protected requests always recheck the gate.
    const forwarded = new Headers(headers);
    forwarded.set("x-tempo-beta-access", betaAccess(await read(request)));
    const response = NextResponse.next({ request: { headers: forwarded } });
    response.headers.set("cache-control", "private, no-store");
    return response;
  }

  const apiRequest = /^\/(?:api|trpc)(?:\/|$)/.test(pathname);
  const access = betaAccess(await read(request));
  // Even a revoked account can clear its own cookies. Never dispatch a server action here.
  if (pathname === betaSignOutPath) {
    if (method !== "POST") return closed();
    return sameOriginSignOut(request) ? NextResponse.next() : new NextResponse(null, { status: 403 });
  }
  // An expired access token cannot prove admission. Only the refresh handler can
  // exchange its cookie and it checks the returned identity before sending cookies.
  if (access === "signed-out" && testSite(headers) &&
      isInsforgeRefreshRequest(pathname, method, "insforge") &&
      request.cookies.has(getRefreshTokenCookieName())) return NextResponse.next();
  if (access !== "approved") {
    const response =
      reading && !apiRequest
        ? NextResponse.redirect(
            new URL(`/sign-in?${new URLSearchParams({ next: pathname + search })}`, testSite(headers) ? "https://" + TEST_HOST : request.url)
          )
        : new NextResponse("Forbidden", { status: 403 });
    response.headers.set("cache-control", "no-store");
    return response;
  }

  // Only serve migrated screens and endpoints. In particular, /api/mcp forwards to Convex.
  if (
    (reading && betaRoute(pathname)) ||
    (testSite(headers) && method === "POST" && (pathname === "/api/beta/coach" || pathname === "/api/beta/data")) ||
    isInsforgeRefreshRequest(pathname, method, "insforge")
  ) {
    const response = NextResponse.next();
    response.headers.set("cache-control", "private, no-store");
    return response;
  }
  return closed();
}

function withPreviewSignInHint(response: Response, cookies: string[]): Response {
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}

/** Picks the surface first: coming-soon requests never reach the app's sign-in proxy. */
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (testSite(request.headers)) {
    const locked = await testLock(request);
    if (locked) return locked;
    if (["/api/waitlist", "/api/whop/webhook"].includes(request.nextUrl.pathname))
      return publicSurfaceResponse(request, { action: "not-found" });
    if (requestSurface(request.headers) !== "invite-beta") return new NextResponse(null, { status: 503 });
    return betaProxy(request);
  }
  const surface = requestSurface(request.headers, request.nextUrl.hostname);
  if (surface === "invite-beta") return betaProxy(request);
  const pathname = request.nextUrl.pathname;
  if (surface === "launch-only") {
    return publicSurfaceResponse(
      request,
      decideLaunchRequest(
        pathname,
        request.method,
        request.headers.has("next-action"),
        request.headers.has("x-nextjs-data")
      )
    );
  }
  // Keep the previous framework-path passthrough for the app and legacy coming-soon surface.
  if (pathname.startsWith("/_next")) return NextResponse.next();
  if (surface === "coming-soon") {
    return publicSurfaceResponse(request, decideComingSoon(pathname));
  }
  const previewEnv = {
    vercelEnv: process.env.VERCEL_ENV,
    vercelBranchUrl: process.env.VERCEL_BRANCH_URL,
    vercelUrl: process.env.VERCEL_URL,
    secret: process.env.TEMPO_PREVIEW_SIGN_IN_SECRET,
  };
  const bounce = await previewSignInBounce({
    vercelEnv: previewEnv.vercelEnv,
    method: request.method,
    url: request.url,
    secret: previewEnv.secret,
  });
  if (bounce) {
    const response = NextResponse.redirect(bounce);
    response.headers.set("cache-control", "no-store");
    return response;
  }
  const hint = await signedPreviewSignInHint({
    ...previewEnv,
    requestHost: request.nextUrl.hostname,
  });
  const cookies = previewSignInCookieHeaders(hint);
  if (!appProxyApplies(request.nextUrl.pathname)) {
    return withPreviewSignInHint(NextResponse.next(), cookies);
  }
  if (isInsforgeRefreshRequest(request.nextUrl.pathname, request.method, DATA_BACKEND)) {
    return withPreviewSignInHint(NextResponse.next(), cookies);
  }
  appProxy ??= createAppProxy();
  const continued = await (await appProxy)(request, event);
  return withPreviewSignInHint(
    continued instanceof Response ? continued : NextResponse.next(),
    cookies
  );
}

export const config = {
  // Launch checks framework paths too, so data routes and the image optimizer cannot bypass it.
  matcher: ["/:path*"],
};
