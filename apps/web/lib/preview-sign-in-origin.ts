/**
 * Where a Vercel preview sign-in should finish.
 *
 * Convex Auth builds the email link on SITE_URL and rejects any other absolute
 * address. On a preview deployment the link stays relative. This deployment
 * names the host that served the page, when that host is VERCEL_BRANCH_URL or
 * VERCEL_URL, and signs it with TEMPO_PREVIEW_SIGN_IN_SECRET. The browser
 * carries the host and signature
 * in the link. A preview server forwards the unused code only when the
 * signature matches. Production and development never sign or forward.
 * A hostname that merely looks like this project's preview host is not enough.
 */

export const PREVIEW_SIGN_IN_HOST_PARAM = "tempo_preview_host";
export const PREVIEW_SIGN_IN_SIG_PARAM = "tempo_preview_sig";

const PROJECT_PREVIEW_HOST = /^tempo-web-(?:git-)?[a-z0-9-]+-amit-levins-projects\.vercel\.app$/;
const SIG_HEX = /^[0-9a-f]{64}$/;

export type PreviewSignInHint = { host: string; signature: string };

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
  vercelBranchUrl?: string;
  vercelUrl?: string;
  requestHost?: string;
}): string | null {
  if (env.vercelEnv !== "preview") return null;
  const branch = previewHostname(env.vercelBranchUrl);
  const deployment = previewHostname(env.vercelUrl);
  const requestHost = previewHostname(env.requestHost);
  if (!requestHost || (requestHost !== branch && requestHost !== deployment)) return null;
  return `https://${requestHost}`;
}

function signingSecret(secret: string | undefined): string | null {
  const value = secret?.trim();
  return value ? value : null;
}

function hex(bytes: ArrayBuffer): string {
  let out = "";
  for (const byte of new Uint8Array(bytes)) out += byte.toString(16).padStart(2, "0");
  return out;
}

/** HMAC of this deployment's own host. A missing secret or a non-project host signs nothing. */
export async function signPreviewHost(
  host: string,
  secret: string | undefined
): Promise<string | null> {
  const keyMaterial = signingSecret(secret);
  if (!keyMaterial || !isProjectPreviewHost(host)) return null;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(keyMaterial),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const bytes = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(host));
  return hex(bytes);
}

function signaturesMatch(actual: string, expected: string): boolean {
  if (!SIG_HEX.test(actual) || !SIG_HEX.test(expected) || actual.length !== expected.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export async function signedPreviewSignInHint(env: {
  vercelEnv?: string;
  vercelBranchUrl?: string;
  vercelUrl?: string;
  requestHost?: string;
  secret?: string;
}): Promise<PreviewSignInHint | { host: null }> {
  const origin = previewSignInOrigin(env);
  if (!origin) return { host: null };
  const host = new URL(origin).hostname;
  const signature = await signPreviewHost(host, env.secret);
  if (!signature) return { host: null };
  return { host, signature };
}

export function previewSignInCookieHeaders(hint: PreviewSignInHint | { host: null }): string[] {
  if (!("signature" in hint)) return [];
  const suffix = "; Secure; SameSite=Lax; Path=/";
  return [
    `${PREVIEW_SIGN_IN_HOST_PARAM}=${hint.host}${suffix}`,
    `${PREVIEW_SIGN_IN_SIG_PARAM}=${hint.signature}${suffix}`,
  ];
}

function cookieValue(cookieHeader: string, name: string): string | null {
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1 || trimmed.slice(0, eq) !== name) continue;
    const raw = trimmed.slice(eq + 1);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

/** Reads the hint the preview proxy stored. It does not check the signature; the bounce does. */
export function previewSignInHintFromCookie(
  cookieHeader: string | null | undefined
): PreviewSignInHint | null {
  if (!cookieHeader) return null;
  const host = cookieValue(cookieHeader, PREVIEW_SIGN_IN_HOST_PARAM);
  const signature = cookieValue(cookieHeader, PREVIEW_SIGN_IN_SIG_PARAM);
  if (!host || !signature || !isProjectPreviewHost(host) || !SIG_HEX.test(signature)) return null;
  return { host, signature };
}

/** A stored hint belongs to the page that set it. Any other page keeps a relative link. */
export function previewSignInHintForPage(
  cookieHeader: string | null | undefined,
  pageHost: string | null | undefined
): PreviewSignInHint | null {
  const hint = previewSignInHintFromCookie(cookieHeader);
  const host = pageHost?.trim().toLowerCase();
  if (!hint || !host || hint.host !== host) return null;
  return hint;
}

/** Relative path Convex Auth will prefix with SITE_URL. Absolute origins are not returned. */
export function attachPreviewSignInHost(
  redirectTo: string | undefined,
  hint: PreviewSignInHint | null
): string | undefined {
  if (!hint || !isProjectPreviewHost(hint.host) || !SIG_HEX.test(hint.signature)) return redirectTo;

  const origin = `https://${hint.host}`;
  const path =
    redirectTo && redirectTo.startsWith("/") && !redirectTo.startsWith("//") ? redirectTo : "/";
  const url = new URL(path, origin);
  if (url.origin !== origin) return redirectTo;

  url.searchParams.set(PREVIEW_SIGN_IN_HOST_PARAM, hint.host);
  url.searchParams.set(PREVIEW_SIGN_IN_SIG_PARAM, hint.signature);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * On a Vercel preview, send a magic-link arrival to the deployment that asked
 * for it, before the sign-in code is exchanged. The host hint must carry this
 * deployment's signature. Any other environment, or a bad signature, returns null.
 */
export async function previewSignInBounce(input: {
  vercelEnv?: string;
  method: string;
  url: string;
  secret?: string;
}): Promise<string | null> {
  if (input.vercelEnv !== "preview" || input.method !== "GET") return null;

  let current: URL;
  try {
    current = new URL(input.url);
  } catch {
    return null;
  }

  if (!current.searchParams.get("code")) return null;
  const targetHost = current.searchParams.get(PREVIEW_SIGN_IN_HOST_PARAM);
  const signature = current.searchParams.get(PREVIEW_SIGN_IN_SIG_PARAM);
  if (
    !targetHost ||
    !signature ||
    !isProjectPreviewHost(targetHost) ||
    current.hostname === targetHost
  ) {
    return null;
  }
  const expected = await signPreviewHost(targetHost, input.secret);
  if (!expected || !signaturesMatch(signature, expected)) return null;

  const target = lockedPreviewTarget(current.pathname, targetHost);
  if (!target) return null;
  target.search = current.search;
  target.hash = current.hash;
  target.searchParams.delete(PREVIEW_SIGN_IN_HOST_PARAM);
  target.searchParams.delete(PREVIEW_SIGN_IN_SIG_PARAM);
  if (target.hostname !== targetHost || target.protocol !== "https:") return null;
  return target.toString();
}

/** A path of `//host` is a new origin. The signed host has to survive that parse. */
function lockedPreviewTarget(pathname: string, targetHost: string): URL | null {
  if (!pathname.startsWith("/") || pathname.startsWith("//") || pathname.includes("\\")) {
    return null;
  }
  let target: URL;
  try {
    target = new URL(pathname, `https://${targetHost}`);
  } catch {
    return null;
  }
  if (
    target.protocol !== "https:" ||
    target.hostname !== targetHost ||
    target.port ||
    target.username ||
    target.password ||
    target.pathname !== pathname
  ) {
    return null;
  }
  return target;
}
