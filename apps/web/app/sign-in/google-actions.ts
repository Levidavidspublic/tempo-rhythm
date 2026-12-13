"use server";

import { createAuthActions } from "@insforge/sdk/ssr";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { parseDataBackend } from "../../lib/backend-flag";

const SIGN_IN = "/sign-in";
const UNAVAILABLE = "/sign-in?google=unavailable";
const GOOGLE_ORIGIN = "https://accounts.google.com";
const GOOGLE_PATHS = ["/o/oauth2/v2/auth", "/o/oauth2/auth"];
const VERIFIER_PREFIX = "__Host-tempo_google_pkce_";
const ATTEMPT_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_PENDING_ATTEMPTS = 6;
const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;
const TIMEOUT_MS = 8_000;
const VERIFIER_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
} as const;

type SessionCookies = Awaited<ReturnType<typeof cookies>>;

function httpsUrl(raw: string | undefined): URL | null {
  try {
    const url = new URL(raw ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

async function requestConfig() {
  if (
    parseDataBackend(process.env.NEXT_PUBLIC_DATA_BACKEND) !== "insforge" ||
    process.env.NEXT_PUBLIC_INSFORGE_GOOGLE_ENABLED !== "true"
  ) {
    return null;
  }

  const callback = httpsUrl(process.env.INSFORGE_OAUTH_REDIRECT_URL);
  const upstream = httpsUrl(process.env.NEXT_PUBLIC_INSFORGE_URL);
  const anonKey = process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY?.trim();
  if (
    !callback ||
    callback.pathname !== SIGN_IN ||
    callback.search ||
    callback.hash ||
    !upstream ||
    !anonKey
  ) {
    return null;
  }

  const requestHeaders = await headers();
  if (
    requestHeaders.get("host")?.toLowerCase() !== callback.host ||
    requestHeaders.get("origin") !== callback.origin
  ) {
    return null;
  }
  return { callback, baseUrl: upstream.origin, anonKey };
}

type GoogleConfig = NonNullable<Awaited<ReturnType<typeof requestConfig>>>;

function createGoogleActions(
  config: GoogleConfig,
  store: SessionCookies,
  pendingCookies: Array<() => void>
) {
  const deadline = AbortSignal.timeout(TIMEOUT_MS);
  const fetchUpstream = Object.assign(
    (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
      fetch(input, {
        ...init,
        redirect: "error",
        signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
      }),
    { preconnect: fetch.preconnect }
  );
  return createAuthActions({
    baseUrl: config.baseUrl,
    anonKey: config.anonKey,
    requestCookies: store,
    responseCookies: {
      set(...args) {
        if (args.length === 1) {
          pendingCookies.push(() => store.set(args[0]));
        } else {
          const [name, value, options] = args;
          pendingCookies.push(() => store.set(name, value, options));
        }
      },
    },
    retryCount: 0,
    timeout: TIMEOUT_MS,
    fetch: fetchUpstream,
    options: {
      accessToken: { secure: true },
      refreshToken: { secure: true },
    },
  });
}

function verifierName(data: FormData) {
  const attempts = data.getAll("attempt");
  const id = attempts[0];
  if (attempts.length !== 1 || typeof id !== "string" || !ATTEMPT_PATTERN.test(id)) {
    redirect(UNAVAILABLE);
  }
  return VERIFIER_PREFIX + id;
}

function expireVerifier(store: SessionCookies, name: string) {
  store.set(name, "", { ...VERIFIER_OPTIONS, maxAge: 0 });
}

export async function startGoogleSignIn(formData: FormData) {
  const config = await requestConfig();
  if (!config) redirect(UNAVAILABLE);

  const name = verifierName(formData);
  const store = await cookies();
  const pending = store.getAll().filter((cookie) => cookie.name.startsWith(VERIFIER_PREFIX));
  if (pending.length >= MAX_PENDING_ATTEMPTS || store.get(name)) redirect(UNAVAILABLE);
  let destination = UNAVAILABLE;
  try {
    const { data, error } = await createGoogleActions(config, store, []).signInWithOAuth("google", {
      redirectTo: config.callback.href,
      skipBrowserRedirect: true,
    });
    const provider = httpsUrl(data.url);
    if (
      !error &&
      provider?.origin === GOOGLE_ORIGIN &&
      GOOGLE_PATHS.includes(provider.pathname) &&
      !provider.hash &&
      data.codeVerifier &&
      VERIFIER_PATTERN.test(data.codeVerifier)
    ) {
      store.set(name, data.codeVerifier, { ...VERIFIER_OPTIONS, maxAge: 600 });
      destination = provider.href;
    }
  } catch {
    // A failed upstream request never exposes provider details.
  }
  if (destination === UNAVAILABLE) expireVerifier(store, name);
  redirect(destination);
}

export async function finishGoogleSignIn(formData: FormData) {
  const config = await requestConfig();
  if (!config) redirect(UNAVAILABLE);

  const codes = formData.getAll("insforge_code");
  const name = verifierName(formData);
  const store = await cookies();
  // The registered callback is fixed. Only a successful PKCE exchange proves
  // ownership. Leave an unconfirmed verifier untouched, including its expiry.
  const verifier = store.get(name)?.value;

  const code = codes[0];
  if (
    codes.length !== 1 ||
    typeof code !== "string" ||
    !code ||
    code.length > 2048 ||
    !verifier ||
    !VERIFIER_PATTERN.test(verifier)
  ) {
    redirect(UNAVAILABLE);
  }

  try {
    const pendingCookies: Array<() => void> = [];
    const { data, error } = await createGoogleActions(config, store, pendingCookies).exchangeOAuthCode(
      code,
      verifier
    );
    if (!error && data?.user?.id && pendingCookies.length > 0) {
      // An InsForge session alone cannot open protected routes. Re-read it at the approval gate.
      expireVerifier(store, name);
      for (const write of pendingCookies) write();
      return { userId: data.user.id };
    }
  } catch {
    // A failed exchange never exposes provider details or stages an approval.
  }
  redirect(UNAVAILABLE);
}
