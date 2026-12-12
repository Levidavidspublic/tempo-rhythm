"use server";

import { createAuthActions } from "@insforge/sdk/ssr";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { parseDataBackend } from "../../lib/backend-flag";

const SIGN_IN = "/sign-in";
const UNAVAILABLE = "/sign-in?google=unavailable";
const GOOGLE_ORIGIN = "https://accounts.google.com";
const GOOGLE_PATHS = ["/o/oauth2/v2/auth", "/o/oauth2/auth"];
const VERIFIER_COOKIE = "__Host-tempo_google_pkce";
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

function expireVerifier(store: SessionCookies) {
  store.set(VERIFIER_COOKIE, "", { ...VERIFIER_OPTIONS, maxAge: 0 });
}

export async function startGoogleSignIn() {
  const config = await requestConfig();
  if (!config) redirect(UNAVAILABLE);

  const store = await cookies();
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
      store.set(VERIFIER_COOKIE, data.codeVerifier, { ...VERIFIER_OPTIONS, maxAge: 600 });
      destination = provider.href;
    }
  } catch {
    // A failed upstream request never exposes provider details.
  }
  if (destination === UNAVAILABLE) expireVerifier(store);
  redirect(destination);
}

export async function finishGoogleSignIn(formData: FormData) {
  const config = await requestConfig();
  if (!config) redirect(UNAVAILABLE);

  const codes = formData.getAll("insforge_code");
  const store = await cookies();
  const verifier = store.get(VERIFIER_COOKIE)?.value;
  expireVerifier(store);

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

  let destination = UNAVAILABLE;
  try {
    const pendingCookies: Array<() => void> = [];
    const { data, error } = await createGoogleActions(config, store, pendingCookies).exchangeOAuthCode(
      code,
      verifier
    );
    if (!error && data?.user?.id && pendingCookies.length > 0) {
      // An InsForge session alone cannot open protected routes. Re-read it at the approval gate.
      for (const write of pendingCookies) write();
      destination = "/sign-in?google=account";
    }
  } catch {
    // A failed exchange never exposes provider details or stages an approval.
  }
  redirect(destination);
}
