"use server";

import { clearAuthCookies, createAuthActions, getAccessTokenCookieName } from "@insforge/sdk/ssr";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { DATA_BACKEND, parseDataBackend } from "../../lib/backend-flag";
import { approveBetaTester, betaAccess } from "../../lib/insforge/beta-admission";
import { readInsforgeEntryIdentity } from "../../lib/insforge/server-session";
import { getSurface } from "../../lib/surface";
import { makeInsforgeOtpActions } from "../../lib/insforge/otp";

const UPSTREAM_TIMEOUT_MS = 8_000;

/** Same path, domain and secure flags the OTP actions pass when they set the session cookies. */
const sessionCookieOptions = {
  accessToken: { secure: true },
  refreshToken: { secure: true },
};

const otpActions = makeInsforgeOtpActions(
  {
    backend: DATA_BACKEND,
    url: process.env.NEXT_PUBLIC_INSFORGE_URL,
    anonKey: process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY,
  },
  cookies
);

export async function requestInsforgeOtp(email: unknown) {
  return otpActions.requestCode(email);
}

export async function verifyInsforgeOtp(email: unknown, code: unknown) {
  const result = await otpActions.verifyCode(email, code);
  if (result.status === "verified" && getSurface() === "invite-beta") {
    // Read back the session issued by the SDK. Never approve based on the submitted email.
    const token = (await cookies()).get(getAccessTokenCookieName());
    if (token) {
      const session = new NextRequest(process.env.NEXT_PUBLIC_INSFORGE_URL!);
      session.cookies.set(token);
      const identity = await readInsforgeEntryIdentity(session);
      if (!process.env.NEXT_PUBLIC_TEST_SITE) {
        await approveBetaTester(identity);
        return result;
      }
      if (typeof email === "string" && identity?.user.email.trim().toLowerCase() === email.trim().toLowerCase()) {
        await approveBetaTester(identity);
        if (betaAccess(await readInsforgeEntryIdentity(session)) === "approved") return result;
      }
    }
    if (process.env.NEXT_PUBLIC_TEST_SITE) {
      clearAuthCookies(await cookies(), { options: sessionCookieOptions });
      return { status: "unavailable" } as const;
    }
  }
  return result;
}

/**
 * Clears the InsForge session cookies and returns nothing.
 * The SDK logout is best-effort: a provider error still clears the local cookies.
 */
export async function signOutInsforge(): Promise<void> {
  const store = await cookies();
  const baseUrl = process.env.NEXT_PUBLIC_INSFORGE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY?.trim();
  if (parseDataBackend(process.env.NEXT_PUBLIC_DATA_BACKEND) === "insforge" && baseUrl && anonKey) {
    try {
      if (new URL(baseUrl).protocol !== "https:") throw new Error("InsForge URL must use HTTPS");
      const deadline = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
      const fetchUpstream = Object.assign(
        (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
          fetch(input, {
            ...init,
            redirect: "error",
            signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
          }),
        { preconnect: fetch.preconnect }
      );
      await createAuthActions({
        baseUrl,
        anonKey,
        cookies: store,
        retryCount: 0,
        timeout: UPSTREAM_TIMEOUT_MS,
        fetch: fetchUpstream,
        options: sessionCookieOptions,
      }).signOut();
    } catch {
      // The provider revoke is best-effort. Local cookies still clear.
    }
  }
  clearAuthCookies(store, { options: sessionCookieOptions });
}
