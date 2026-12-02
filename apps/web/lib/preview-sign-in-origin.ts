/**
 * Where a Vercel preview sign-in should finish.
 *
 * Convex Auth builds the email link on SITE_URL and rejects any other absolute
 * address. On a preview deployment we keep that link relative, name this
 * project's own preview host in a query parameter, and forward the browser
 * there before the one-time code is used. Production and development return
 * no origin, so their links stay as they are.
 */

export const PREVIEW_SIGN_IN_HOST_PARAM = "tempo_preview_host";

const PROJECT_PREVIEW_HOST =
  /^tempo-web-(?:git-)?[a-z0-9-]+-amit-levins-projects\.vercel\.app$/;

export function isProjectPreviewHost(hostname: string): boolean {
  return PROJECT_PREVIEW_HOST.test(hostname);
}

function previewHostname(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;

  const withoutProtocol = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  // URL() hides the default :443, so an explicit port has to be rejected here.
  if (withoutProtocol.includes("@") || /:\d+(?:[/?#]|$)/.test(withoutProtocol)) return null;

  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return isProjectPreviewHost(url.hostname) ? url.hostname : null;
  } catch {
    return null;
  }
}

export function previewSignInOrigin(env: {
  vercelEnv?: string;
  vercelUrl?: string;
  requestHost?: string | null;
}): string | null {
  if (env.vercelEnv !== "preview") return null;
  const host = previewHostname(env.requestHost) ?? previewHostname(env.vercelUrl);
  return host ? `https://${host}` : null;
}

/** Relative path Convex Auth will prefix with SITE_URL. Absolute origins are not returned. */
export function attachPreviewSignInHost(
  redirectTo: string | undefined,
  origin: string | null
): string | undefined {
  if (!origin) return redirectTo;

  const path =
    redirectTo && redirectTo.startsWith("/") && !redirectTo.startsWith("//") ? redirectTo : "/";
  const url = new URL(path, origin);
  if (url.origin !== origin) return redirectTo;

  url.searchParams.set(PREVIEW_SIGN_IN_HOST_PARAM, new URL(origin).hostname);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * On a Vercel preview, send a magic-link arrival to the deployment that asked
 * for it, before the sign-in code is exchanged. Any other environment returns
 * null.
 */
export function previewSignInBounce(input: {
  vercelEnv?: string;
  method: string;
  url: string;
}): string | null {
  if (input.vercelEnv !== "preview" || input.method !== "GET") return null;

  let current: URL;
  try {
    current = new URL(input.url);
  } catch {
    return null;
  }

  if (!current.searchParams.get("code")) return null;
  const targetHost = current.searchParams.get(PREVIEW_SIGN_IN_HOST_PARAM);
  if (!targetHost || !isProjectPreviewHost(targetHost) || current.hostname === targetHost) {
    return null;
  }

  const target = new URL(current.pathname, `https://${targetHost}`);
  target.search = current.search;
  target.hash = current.hash;
  target.searchParams.delete(PREVIEW_SIGN_IN_HOST_PARAM);
  return target.toString();
}
