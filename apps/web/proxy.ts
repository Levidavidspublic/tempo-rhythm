import { type NextFetchEvent, type NextRequest, NextResponse } from "next/server";
import { betaRoute } from "./components/flow/routes";
import { DATA_BACKEND } from "./lib/backend-flag";
import { E2E_WIRING_ROUTES } from "./lib/e2eWiringRoutes";
import { GONE_HEADER } from "./lib/access/client";
import { sessionForRequest } from "./lib/access/renew";
import { AGENT_COOKIE, isAccessAdmin, isAgent, readBetaIdentity } from "./lib/access/session";
import { betaAccess, type BetaIdentity } from "./lib/insforge/beta-admission";
import { readInsforgeEntryIdentity } from "./lib/insforge/server-session";
import {
  previewSignInBounce,
  previewSignInCookieHeaders,
  signedPreviewSignInHint,
} from "./lib/preview-sign-in-origin";
import {
  PUBLIC_INFO_GET_PATHS,
  CALENDAR_E2E_BYPASS_OPTION,
  hasAuthenticatedEntrySession,
  isInsforgeRefreshRequest,
  PUBLIC_ROUTE_PATTERNS,
} from "./lib/rootEntry";
import {
  ACCESS_ADMIN_PATH,
  ACCESS_PATH,
  ACCESS_ROUTE,
  appProxyApplies,
  BETA_API_POSTS,
  betaPart,
  betaPagesOpen,
  betaSignOutPath,
  sameOriginSignOut,
  type ComingSoonDecision,
  CRON_HEADER,
  cronAllowed,
  decideComingSoon,
  decideLaunchRequest,
  HIDDEN_FROM_PENDING,
  isBetaStaticAsset,
  isEarFile,
  requestSurface,
  ROOM_PATH,
  TICK_PATH,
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
    const publicRead = request.method === "GET" && !request.nextUrl.buildId &&
      !request.headers.has("next-action") && !request.headers.has("x-nextjs-data") &&
      PUBLIC_INFO_GET_PATHS.some(path => path === request.nextUrl.pathname);
    const isPublic = isPublicRoute(request) || publicRead;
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

/** The agent account works alone on made-up data: no rooms, no approvals in them, no keys and no paying. */
const CLOSED_TO_AGENT =
  /^\/(?:rooms|needs-you|settings\/ai-keys|billing|api\/(?:rooms|ai-keys|flow\/(?:rooms|keys)))(?:\/|$)/;

// Help stands here too, as in components/coach-crisis/HelpLines.tsx. The page needs no script and no session.
const CALL = "display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;font-size:1.25rem";
const CONNECTING_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><title>Tempo Flow</title>
<body style="font-family:sans-serif;margin:0;height:100dvh;display:flex;flex-direction:column">
<header style="display:flex;justify-content:space-evenly;padding:8px">
<a href="tel:101" aria-label="101 for an emergency" style="${CALL}">101</a>
<a href="tel:1201" aria-label="1201 for emotional support" style="${CALL}">1201</a>
</header>
<main style="overflow:auto;padding:0 1rem">
<p>Connecting again...</p>
<p>In Israel, call 101 for an emergency or 1201 for emotional support.</p>
<p>If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust.</p>
</main></body></html>`;

/** The refusal with the fixed help line, when a request that is refused here holds words of danger. */
async function refusedWithHelp(request: NextRequest): Promise<NextResponse | null> {
  const { doorHelp } = await import("./lib/server/help-door");
  const help = await doorHelp(request);
  return help === null ? null : NextResponse.json({ help }, { status: 403 });
}
/** Exact visitor pages. GET and HEAD only. Checked after actions and framework data, before PAID_PATH. */
const PUBLIC_VISITOR_PAGES = new Set(["/about", "/about/amit", "/pricing", "/contact"]);

export async function betaProxy(
  request: NextRequest,
  read: (request: NextRequest) => Promise<BetaIdentity> = readBetaIdentity
): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const { method, headers } = request;
  const action = headers.has("next-action");
  const reading = method === "GET" || method === "HEAD";
  const signIn = pathname === "/sign-in" || pathname === "/sign-in/verify";
  const closed = () => publicSurfaceResponse(request, { action: "not-found" });

  if (pathname === "/tutor" && process.env.NEXT_PUBLIC_TEMPO_PART_TUTOR !== "1") return closed();
  if (request.nextUrl.buildId || headers.has("x-nextjs-data"))
    return closed();
  if (action)
    return (signIn || (pathname === "/sign-up" && betaPagesOpen())) && method === "POST" ? NextResponse.next() : closed();
  if (reading && PUBLIC_VISITOR_PAGES.has(pathname)) return NextResponse.next();
  if (PAID_PATH.test(pathname)) return closed();

  // Match only the two crew task operations. The handler requires an agent
  // bearer and verifies task membership, independently of browser sessions.
  if (pathname.startsWith("/api/a2a/tasks/")) {
    const crew = process.env.NEXT_PUBLIC_TEMPO_CREW === "1";
    const task = /^\/api\/a2a\/tasks\/[\da-fA-F]{8}-[\da-fA-F]{4}-4[\da-fA-F]{3}-[89abAB][\da-fA-F]{3}-[\da-fA-F]{12}(:cancel)?$/.exec(pathname);
    if (!crew || !task || method !== (task[1] ? "POST" : "GET") ||
        headers.has("origin") || headers.has("cookie")) return closed();
    return NextResponse.next();
  }
  const reminders = process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS === "1" && pathname === "/api/flow/reminders";
  if (reminders && method === "GET" && request.nextUrl.searchParams.has("stop")) return NextResponse.next();

  // No session here. The route checks the same secret again.
  if (pathname === TICK_PATH)
    return method === "POST" && cronAllowed(headers.get(CRON_HEADER))
      ? NextResponse.next()
      : closed();

  const part = betaPart(request.nextUrl, method, headers);
  if (part === null || part?.access === "paid") return closed();
  if (part?.access === "public" || part?.access === "delivery" || part?.access === "feed" || part?.access === "machine")
    return NextResponse.next();

  // The browser fetches its message worker by itself. A static file, without private data.
  if (pathname === "/sw.js" && method === "GET") return NextResponse.next();

  const workshop = process.env.NEXT_PUBLIC_TEMPO_PART_WORKSHOP === "1";
  if (!workshop && ["/workshop", "/workshop-share", "/api/flow/workshop"].includes(pathname)) return closed();
  if (workshop && ((reading && pathname === "/workshop-share") ||
      (method === "POST" && pathname === "/api/flow/workshop" && headers.has("x-workshop-view"))))
    return NextResponse.next();
  const launch = decideLaunchRequest(pathname, method, false);
  // The launch allowlist selects the exact connector paths. Their handlers own admission.
  const connector = launch.action === "next" && pathname.startsWith("/api/connect/");
  if (!connector && launch.action !== "not-found") return publicSurfaceResponse(request, launch);
  if (pathname.startsWith("/_next")) {
    return reading && isBetaStaticAsset(pathname) ? NextResponse.next() : closed();
  }
  // Even a revoked account can clear its own cookies. Never dispatch a server action here.
  if (pathname === betaSignOutPath) {
    if (method !== "POST") return closed();
    return sameOriginSignOut(request) ? NextResponse.next() : new NextResponse(null, { status: 403 });
  }

  let apply: ((response: NextResponse) => void) | undefined;
  let reconnect = false;
  const session = () => sessionForRequest(request, read, (write) => {
    apply = write;
  }, () => {
    reconnect = true;
  });
  const forward = () => apply ? { request: { headers: request.headers } } : undefined;
  const finish = (response: NextResponse) => {
    apply?.(response);
    return response;
  };
  if (connector) {
    // The deletion check must still reach its handler when the session is gone.
    if (pathname === "/api/connect/tokens" && headers.has(GONE_HEADER)) return NextResponse.next();
    await session();
    return finish(NextResponse.next(forward()));
  }
  if (signIn || pathname === "/privacy" || pathname === "/terms") {
    if (!reading) return closed();
    if (pathname !== "/sign-in") return NextResponse.next();
    // Presentation only. Overwrite any client hint. Protected requests always recheck the gate.
    const status = betaAccess(await session());
    const forwarded = new Headers(request.headers);
    forwarded.set("x-tempo-beta-access", status);
    const response = NextResponse.next({ request: { headers: forwarded } });
    response.headers.set("cache-control", "private, no-store");
    return finish(response);
  }

  // Open sign-up, where it is open. Closed, a visitor goes to sign-in below. Someone who already has an account in this browser does not need the form.
  if (pathname === "/sign-up" && betaPagesOpen()) {
    if (!reading) return closed();
    const access = betaAccess(await session());
    if (access === "approved") return finish(closed());
    const response =
      access === "signed-out"
        ? NextResponse.next(forward())
        : NextResponse.redirect(new URL("/sign-in", request.url));
    response.headers.set("cache-control", "private, no-store");
    return finish(response);
  }

  const apiRequest = /^\/(?:api|trpc)(?:\/|$)/.test(pathname);
  const identity = await session();
  // Document and Next router requests must keep the original URL. Serve no
  // private content until a fresh request passes admission.
  if (reconnect && method === "GET" && !apiRequest && betaRoute(pathname) &&
      (headers.get("sec-fetch-dest") === "document" || headers.get("rsc") === "1")) {
    return new NextResponse(CONNECTING_PAGE, {
      status: 503,
      headers: {
        "cache-control": "private, no-store",
        "content-type": "text/html; charset=utf-8",
        "retry-after": "5",
        refresh: "5",
      },
    });
  }
  const access = betaAccess(identity);
  if (
    (pathname === ACCESS_PATH || pathname === ACCESS_ROUTE) &&
    method === "POST" &&
    (access === "approved" || access === "pending")
  ) {
    // A server that listens on 127.0.0.1 sends the rewritten request through here once more.
    const response =
      pathname === ACCESS_ROUTE
        ? NextResponse.next(forward())
        : NextResponse.rewrite(new URL(ACCESS_ROUTE, request.url), forward());
    response.headers.set("cache-control", "private, no-store");
    return finish(response);
  }
  if (access !== "approved") {
    // Help comes before this refusal too: no address behind the entry sees these words.
    const help = apiRequest && !reading ? await refusedWithHelp(request) : null;
    if (!help && pathname === "/api/chat" && method === "POST")
      console.warn(JSON.stringify({ place: "access", code: access, model: "unselected", time: Date.now() }));
    // Someone who is signed in but not approved is not told that these screens exist.
    if (access !== "signed-out" && (HIDDEN_FROM_PENDING.has(pathname) || ROOM_PATH.test(pathname)))
      return finish(closed());
    const response =
      reading && !apiRequest
        ? NextResponse.redirect(
            new URL(`/sign-in?${new URLSearchParams({ next: pathname + search })}`, request.url)
          )
        : help ?? new NextResponse("Forbidden", { status: 403 });
    response.headers.set("cache-control", "no-store");
    return finish(response);
  }

  // The same 404 as the admin's screen below gives it, for every method.
  const agent = isAgent(identity);
  if (agent && CLOSED_TO_AGENT.test(pathname)) return finish(closed());
  if (pathname === ACCESS_ADMIN_PATH && !(reading && (await isAccessAdmin(identity)))) return finish(closed());

  const statusPage = pathname === "/coach-status" && reading;
  const statusApi = pathname === "/api/coach-status" && (reading || method === "POST");
  if ((statusPage || statusApi) && !(await isAccessAdmin(identity))) return finish(closed());

  if (part?.access === "owner" || part?.access === "personal") {
    if (agent || headers.has("authorization")) return finish(closed());
    if (part.access === "owner" && (
      request.cookies.has(AGENT_COOKIE) || !identity || identity.user.id !== process.env.TEMPO_OWNER_ID ||
      (part.switchboard && identity.user.id !== process.env.TEMPO_SWITCHBOARD_OWNER_ID)
    )) return finish(closed());
  }
  if (part?.redirect) return finish(NextResponse.redirect(new URL(part.redirect, request.url)));
  // Only serve migrated screens and endpoints. In particular, /api/mcp forwards to Convex.
  if (
    (reading && pathname === "/explainers" && process.env.NEXT_PUBLIC_TEMPO_PART_EXPLAINERS === "1") ||
    part || statusPage || statusApi || (reading && (betaRoute(pathname) || isEarFile(pathname))) ||
    (method === "POST" && (reminders || BETA_API_POSTS.has(pathname) || (workshop && pathname === "/api/flow/workshop"))) ||
    isInsforgeRefreshRequest(pathname, method, "insforge")
  ) {
    const response = NextResponse.next(forward());
    response.headers.set("cache-control", "private, no-store");
    return finish(response);
  }
  return finish(closed());
}

function withPreviewSignInHint(response: Response, cookies: string[]): Response {
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}

/** Picks the surface first: coming-soon requests never reach the app's sign-in proxy. */
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (request.nextUrl.pathname === "/explainers" && process.env.NEXT_PUBLIC_TEMPO_PART_EXPLAINERS !== "1")
    return publicSurfaceResponse(request, { action: "not-found" });
  if (request.nextUrl.pathname === "/api/feedback" && process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK !== "1")
    return publicSurfaceResponse(request, { action: "not-found" });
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
    return publicSurfaceResponse(request, decideComingSoon(pathname, request.method));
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
