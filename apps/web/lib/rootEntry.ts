import type { DataBackend } from "./backend-flag";

/**
 * Default entry for "/".
 *
 * Signed-out visitors with no `code` query see the public marketing page.
 * Signed-in visitors go to /today.
 * A non-empty `code` query on "/" is a Convex Auth magic link. The auth
 * middleware exchanges that code before this decision on a normal browser
 * GET. If the code is still on the request, stay on "/" so the exchange
 * can finish. The follow-up request (no code, session cookies set) then
 * sends the signed-in visitor to /today.
 *
 * Other app routes stay private: signed-out visitors go to /sign-in.
 */
export const PUBLIC_ROUTE_PATTERNS = [
  "/",
  "/sign-in",
  "/sign-in/verify",
  "/sign-up",
  "/terms",
  "/pricing",
  "/privacy",
  "/contact",
  "/download",
  "/success",
  // Coming-soon page and the two routes it needs (design export: public-coming-soon.html).
  "/coming-soon",
  "/api/waitlist",
  // Whop signs this request; the signature authenticates it, not the session cookie.
  "/api/whop/webhook",
  "/api/health",
  // The per-user MCP token authenticates this route, not the session cookie.
  "/api/mcp",
] as const;

export const CALENDAR_E2E_BYPASS_OPTION = "isCalendarE2EBypass";

export function isInsforgeRefreshRequest(
  pathname: string,
  method: string,
  backend: DataBackend
): boolean {
  return backend === "insforge" && pathname === "/api/auth/insforge/refresh" && method === "POST";
}

export async function hasAuthenticatedEntrySession(
  verifyConvex: () => Promise<boolean>,
  verifyInsforge?: () => Promise<boolean>
): Promise<boolean> {
  try {
    return (await verifyConvex()) && (!verifyInsforge || (await verifyInsforge()));
  } catch {
    return false;
  }
}

export function decideEntryRedirect(input: {
  pathname: string;
  search: string;
  isAuthenticated: boolean;
  isPublicRoute: boolean;
  [CALENDAR_E2E_BYPASS_OPTION]: boolean;
}): string | null {
  const query = input.search.startsWith("?") ? input.search.slice(1) : input.search;
  const code = new URLSearchParams(query).get("code");
  if (input.pathname === "/" && code) {
    return null;
  }

  if (input.pathname === "/" && input.isAuthenticated) {
    return "/today";
  }

  if (input.pathname === "/") {
    return null;
  }

  if (!(input.isPublicRoute || input[CALENDAR_E2E_BYPASS_OPTION] || input.isAuthenticated)) {
    const nextPath = `${input.pathname}${input.search}`;
    const params = new URLSearchParams({ next: nextPath });
    return `/sign-in?${params.toString()}`;
  }

  return null;
}

/** Public GET destinations for the invite-beta site. Keep the app's method-independent list separate. */
export const BETA_SITE_PAGES = ["/", "/features", "/about", "/about/amit", "/contact", "/download"] as const;
export const PUBLIC_INFO_GET_PATHS = ["/helpers", "/changelog"] as const;
/** Closed for visitors of the beta, as on the live site, until TEMPO_BETA_OPEN_PAGES is exactly 1. */
export const BETA_SWITCHED_PATHS: readonly string[] = [
  "/features",
  "/download",
  "/helpers",
  "/changelog",
  "/coming-soon",
  "/sitemap.xml",
];
export const BETA_SITE_GET_PATHS = [
  ...BETA_SITE_PAGES,
  ...PUBLIC_INFO_GET_PATHS,
  "/coming-soon",
  "/sitemap.xml",
  "/robots.txt",
  "/tempo-share.png",
  "/tempo-today.webp",
  "/tempo-tasks.webp",
] as const;
