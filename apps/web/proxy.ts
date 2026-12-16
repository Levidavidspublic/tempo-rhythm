import {
  convexAuthNextjsMiddleware,
  createRouteMatcher,
  nextjsMiddlewareRedirect,
} from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { type NextFetchEvent, type NextRequest, NextResponse } from "next/server";
import { api } from "@/convex/_generated/api";
import { DATA_BACKEND } from "./lib/backend-flag";
import { E2E_WIRING_ROUTES } from "./lib/e2eWiringRoutes";
import { decidePairedEntry, hasPairedEntryIdentity } from "./lib/insforge/paired-entry";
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
  type ComingSoonDecision,
  decideComingSoon,
  decideLaunchRequest,
  getSurface,
} from "./lib/surface";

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

const appProxy = convexAuthNextjsMiddleware(async (request: NextRequest, ctx) => {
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

function withPreviewSignInHint(response: Response, cookies: string[]): Response {
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}

/** Picks the surface first: coming-soon requests never reach the app's sign-in proxy. */
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  const surface = getSurface();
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
  const continued = await appProxy(request, event);
  return withPreviewSignInHint(
    continued instanceof Response ? continued : NextResponse.next(),
    cookies
  );
}

export const config = {
  // Launch checks framework paths too, so data routes and the image optimizer cannot bypass it.
  matcher: ["/:path*"],
};
