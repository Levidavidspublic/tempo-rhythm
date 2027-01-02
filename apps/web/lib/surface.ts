import { partAdmission, tickPath } from "./parts/admission";
import { BETA_SITE_GET_PATHS, BETA_SWITCHED_PATHS } from "./rootEntry";
import { SESSION_REQUEST_HEADER } from "./insforge/session-header";
import { normalizeSignInEmail } from "./email-link-sign-in";
import { flowAreas } from "./insforge/flow/contract";
import { SHARE_PICTURE_PATH } from "./share-picture";

/**
 * Which surface this deployment serves.
 *
 * - "coming-soon": only the coming-soon page, the waitlist API, the payment webhook and the
 *   release health check exist. Every other path answers 404. No sign-in, no app routes, no
 *   backend client.
 * - "launch-only": the public landing page, waitlist and health endpoints, the signed payment
 *   webhook, and static assets.
 * - "invite-beta": the launch page, the signed payment webhook, and InsForge email-code access
 *   to the private beta.
 * - "app": the full app.
 *
 * Production hosts default to launch-only. Preserve the legacy Vercel production fallback.
 */
export type Surface = "coming-soon" | "launch-only" | "invite-beta" | "app";

export const COMING_SOON_PATH = "/coming-soon";

/**
 * API routes that stay reachable on the coming-soon surface. Exact paths only.
 * `/api/health` is here because the release check and the live smoke read the deployed commit
 * from it (docs/DEPLOY.md, scripts/factory/release-gate.mjs, deploy-live-plan.mjs). It answers
 * `{ ok, service, proof, commit }` and calls nothing.
 */
export const COMING_SOON_API_PATHS = ["/api/waitlist", "/api/whop/webhook", "/api/health"] as const;

/** Static files the public pages need, by exact path. Their scripts, styles and fonts live under /_next. */
export const COMING_SOON_STATIC_PATHS = ["/favicon.ico", SHARE_PICTURE_PATH] as const;

type SurfaceEnv = Record<string, string | undefined>;

export function betaAllowlist(env: SurfaceEnv): Set<string> {
  const emails = (env.BETA_ALLOWLIST_EMAILS ?? "").split(",").map(normalizeSignInEmail);
  return new Set(emails.filter((email) => email !== null));
}

function hostname(host: string) {
  return host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

export function getSurface(env: SurfaceEnv = process.env, host = ""): Surface {
  const explicit = env.TEMPO_SURFACE?.trim();
  if (explicit === "app" || explicit === "coming-soon" || explicit === "launch-only") {
    return explicit;
  }
  if (explicit === "invite-beta") {
    return betaAllowlist(env).size ? "invite-beta" : "launch-only";
  }
  const production = [
    "tempoflow.dev",
    "www.tempoflow.dev",
    ...(env.TEMPO_PRODUCTION_HOSTS ?? "").split(",").map(hostname).filter(Boolean),
  ];
  if (host.split(",").some((value) => production.includes(hostname(value)))) return "launch-only";
  // Self-host uses the same account gate as invite beta, without requiring an email list.
  if (explicit === "self-host") {
    return env.NEXT_PUBLIC_DATA_BACKEND?.trim() === "insforge" ? "invite-beta" : "launch-only";
  }
  return env.VERCEL_ENV === "production" ? "coming-soon" : "app";
}

/**
 * Whether the beta also opens sign-up and the pages in BETA_SWITCHED_PATHS to visitors. Open on test builds or when the
 * server setting TEMPO_BETA_OPEN_PAGES is exactly 1. Every surface except invite-beta stays as it was.
 */
export function betaPagesOpen(env: SurfaceEnv = process.env): boolean {
  return process.env.TEMPO_BUILD_TEST_SITE === "1" ||
    env.TEMPO_SURFACE?.trim() !== "invite-beta" || env.TEMPO_BETA_OPEN_PAGES === "1";
}

/** A forwarded host can tighten the fallback, never override a production Host. */
export function requestSurface(headers: Pick<Headers, "get">, urlHost = ""): Surface {
  const hosts = [headers.get("host"), headers.get("x-forwarded-host"), urlHost].join(",");
  const surface = getSurface(process.env, hosts);
  // The existing sign-in form and verification page select their backend at build time.
  if (surface === "invite-beta" && process.env.NEXT_PUBLIC_DATA_BACKEND?.trim() !== "insforge") {
    return "launch-only";
  }
  return surface;
}

// Turbopack uses tildes in chunk filenames. Keep the directory and extension restrictions.
const LAUNCH_ASSET_PATH = /^\/_next\/static\/(?:[\w.-]+\/)*[\w.~-]+\.(?:css|js|mjs|woff2?)$/;

// Webpack emits the (tempo) group in the Today bundle URL, sometimes URL-encoded.
// Keep this separate from the narrower launch-only allowlist.
const BETA_STATIC_PATH =
  /^\/_next\/static\/(?:(?:[\w.-]+|\((?:tempo|bare)\)|%28(?:tempo|bare)%29|\[\w+\]|%5[Bb]\w+%5[Dd])\/)+[\w.~-]+\.(?:css|m?js|woff2?|svg|png|webp|avif|jpe?g|gif|ico)$/;

export function isBetaStaticAsset(pathname: string) {
  return (
    BETA_STATIC_PATH.test(pathname) &&
    !pathname.split("/").some((part) => part === "." || part === "..")
  );
}

/**
 * The signed payment webhook. It must answer on every surface (coming-soon, launch-only,
 * invite-beta, app): a production host with no TEMPO_SURFACE falls back to launch-only, and
 * existing memberships must keep updating. The route checks Whop's signature itself
 * (app/api/whop/webhook/route.ts), so letting the POST through opens nothing else.
 */
export const PAYMENT_WEBHOOK_PATH = "/api/whop/webhook";

/**
 * Only the public landing page, its static assets, the exact waitlist and health methods, and
 * the signed payment webhook's POST can run.
 */
export function decideLaunchRequest(
  pathname: string,
  method: string,
  hasServerAction: boolean,
  hasNextDataHeader?: boolean
): ComingSoonDecision {
  if (hasServerAction || hasNextDataHeader) return { action: "not-found" };
  // betaProxy omits the fourth argument after rejecting data requests. Launch-only
  // always passes a boolean. Keep self-host and every other surface unchanged.
  // The start page is the same one on every public surface, so "/" is rewritten below.
  if (
    pathname !== "/" &&
    hasNextDataHeader === undefined &&
    process.env.TEMPO_SURFACE?.trim() === "invite-beta" &&
    BETA_SITE_GET_PATHS.some(path => path === pathname) &&
    (betaPagesOpen() || !BETA_SWITCHED_PATHS.includes(pathname)) &&
    requestSurface(new Headers()) === "invite-beta"
  ) {
    return method === "GET" ? { action: "next" } : { action: "not-found" };
  }
  // The proxy shares these exact-path decisions with invite beta. Only an explicit,
  // configured InsForge beta can expose the connector handlers. Each re-verifies
  // its credential (personal MCP bearer or approved InsForge session) itself.
  const connector =
    (method === "GET" && pathname === "/.well-known/agent-card.json") ||
    (method === "POST" && pathname === "/api/a2a/message:send") ||
    (method === "POST" && (pathname === "/api/mcp" || /^\/api\/connect\/(tokens|executor|memory|skills|agents)$/.test(pathname))) ||
    (method === "GET" && pathname === "/api/connect/callback");
  // Only betaProxy has already checked Next data and omits the fourth argument.
  // Never reselect self-host without the production host after the proxy chose launch-only.
  if (connector) {
    if (process.env.TEMPO_SURFACE?.trim() === "self-host" && hasNextDataHeader !== undefined) {
      return { action: "not-found" };
    }
    if (requestSurface(new Headers()) === "invite-beta") return { action: "next" };
  }
  if (pathname === "/api/waitlist" && method === "POST") return { action: "next" };
  if (pathname === PAYMENT_WEBHOOK_PATH && method === "POST") return { action: "next" };
  if (method !== "GET" && method !== "HEAD") return { action: "not-found" };
  if (pathname === "/") return { action: "rewrite", to: COMING_SOON_PATH };
  if (
    pathname === "/api/health" ||
    (COMING_SOON_STATIC_PATHS as readonly string[]).includes(pathname) ||
    (LAUNCH_ASSET_PATH.test(pathname) &&
      !pathname.split("/").some((part) => part === "." || part === ".."))
  ) {
    return { action: "next" };
  }
  return { action: "not-found" };
}

/**
 * True when the route being rendered is the coming-soon page. `segments` are the active route
 * segments below the root layout (Next's useSelectedLayoutSegments). Route groups such as
 * "(tempo)" are folders, not part of the path, so they are skipped.
 */
export function isComingSoonRoute(segments: readonly string[]): boolean {
  const path = segments.filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")));
  return path.length === 1 && `/${path[0]}` === COMING_SOON_PATH;
}

export type ComingSoonDecision =
  | { action: "rewrite"; to: typeof COMING_SOON_PATH }
  | { action: "redirect"; to: "/" }
  | { action: "next" }
  | { action: "not-found" };

/**
 * What the coming-soon surface does with a request path. Anything not listed is not found.
 * The share picture answers reads only, as on the other surfaces.
 */
export function decideComingSoon(pathname: string, method = "GET"): ComingSoonDecision {
  if (pathname === SHARE_PICTURE_PATH && method !== "GET" && method !== "HEAD") {
    return { action: "not-found" };
  }
  if (pathname === "/") {
    return { action: "rewrite", to: COMING_SOON_PATH };
  }
  if (pathname === COMING_SOON_PATH) {
    return { action: "redirect", to: "/" };
  }
  if (
    (COMING_SOON_API_PATHS as readonly string[]).includes(pathname) ||
    (COMING_SOON_STATIC_PATHS as readonly string[]).includes(pathname)
  ) {
    return { action: "next" };
  }
  return { action: "not-found" };
}

// The proxy now sees every path outside /_next, so that on the coming-soon surface a path that
// only looks like a file (/notes/x.css) cannot slip past the gate into an app route. The app
// surface keeps exactly the paths it always handled: these two patterns are the proxy's previous
// matcher, unchanged.
const APP_PROXY_PAGE_PATHS =
  /^\/(?:(?!_next|[^?]*\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)$/;
const APP_PROXY_API_PATHS = /^\/(?:api|trpc)(?:.*)$/;

/** Whether the app surface's sign-in proxy handles this path (it skips file-like paths, as before). */
export function appProxyApplies(pathname: string): boolean {
  return APP_PROXY_PAGE_PATHS.test(pathname) || APP_PROXY_API_PATHS.test(pathname);
}

export const betaSignOutPath = "/api/auth/insforge/sign-out";

export function sameOriginSignOut(request: Request) {
  return request.method === "POST" &&
    request.headers.get(SESSION_REQUEST_HEADER) === "1" &&
    request.headers.get("sec-fetch-site") !== "cross-site" &&
    !request.headers.has("next-action");
}

const EAR_FILE = /^\/ear\/(?:worker\.js|microphone\.js|tinyasr(?:-relaxed)?\.wasm|(?:en|he|voice)\.pack)$/;
/** The files that turn speech into words on the device. Exact names, and closed while the part is off. */
export function isEarFile(pathname: string) {
  return process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION === "1" && EAR_FILE.test(pathname);
}

/** The wave 3 areas, each with its own POST /api/flow/<area> (docs/specs/tempo-wave/wave3.md). */
export const wave3Areas = ["rooms", "updates", "keys", "guide"] as const;

/**
 * The API paths an approved beta session may POST to. Exact paths only. Each route checks the
 * session again itself. Everything else stays closed (docs/contracts/tempo-wave.md section 3).
 */
export const BETA_API_POSTS: ReadonlySet<string> = new Set([
  ...flowAreas.map((area) => `/api/flow/${area}`),
  "/api/chat",
  "/api/sources/upload",
  "/api/sources/link",
  ...wave3Areas.map((area) => `/api/flow/${area}`),
  "/api/rooms",
  "/api/ai-keys",
  ...(process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK === "1" ? ["/api/feedback"] : []),
]);

/** Machine requests never consult or renew a browser session. The handlers alone
 * verify the signature against the raw body or look up the private feed token. */
export function betaPart(url: Pick<URL, "pathname" | "searchParams">, method: string, headers: Headers) {
  const part = partAdmission(url.pathname, method, url.searchParams);
  if (!part) return;
  const mail = headers.get("x-tempo-signature");
  const telegram = headers.get("x-telegram-bot-api-secret-token");
  const keys = url.searchParams.getAll("key");
  if (part.access === "machine") {
    if (headers.has("cookie") || headers.has("origin")) return null;
    return keys.length || mail || telegram ? null : part;
  }
  if (part.access === "feed" || part.access === "delivery") {
    if (headers.has(SESSION_REQUEST_HEADER) || headers.has("authorization") ||
        headers.has("cookie") || headers.has("origin")) return null;
    if (part.access === "feed")
      return keys.length === 1 && keys[0] && !mail && !telegram ? part : null;
    const signed = part.via === "mail" ? mail && headers.get("x-tempo-time") && !telegram : telegram && !mail;
    return signed && !keys.length ? part : null;
  }
  // Do not copy a misplaced feed credential into a sign-in redirect.
  return keys.length || mail || telegram ? null : part;
}

/** Signed in but not approved: these screens answer 404, so the person is not told that they exist. */
export const HIDDEN_FROM_PENDING: ReadonlySet<string> = new Set([
  "/chat",
  "/jobs",
  "/rooms",
  "/needs-you",
  "/agents",
  "/settings/ai-keys",
  "/guide",
]);

/** One room's address, an id and nothing else. Hidden in the same way. */
export const ROOM_PATH = /^\/rooms\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * The access area. Its handler lives beside the sign-in pages, so the proxy sends this address there.
 * A person who waits may ask here too, and the route tells them only that they wait.
 */
export const ACCESS_PATH = "/api/flow/access";
export const ACCESS_ROUTE = "/sign-in/access";
/** The admin's one screen. The proxy opens it for a proven admin only, and 404s it for everyone else. */
export const ACCESS_ADMIN_PATH = "/admin/approvals";

/** The wake-up address. A scheduler calls it, so it has a secret header and no session. */
export const TICK_PATH = tickPath;
export const CRON_HEADER = "x-tempo-cron-secret";

/** True only when a secret is set and the header matches it. Compares every character. */
export function cronAllowed(given: string | null, secret = process.env.TEMPO_CRON_SECRET) {
  const expected = secret?.trim();
  if (!expected || !given || given.length !== expected.length) return false;
  let different = 0;
  for (let i = 0; i < expected.length; i++)
    different |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return different === 0;
}
