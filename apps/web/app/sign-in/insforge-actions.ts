"use server";
// noWords: an email address, a code or a password. Nobody writes a message here.

import { clearAuthCookies, createAuthActions, getAccessTokenCookieName } from "@insforge/sdk/ssr";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { type AgentSignIn, signInAgentAccount } from "../../lib/access/agent";
import { arrive, hasAccount, keepStatement } from "../../lib/access/age";
import { AGE_TICK } from "../../lib/access/age-tick";
import { type Attempt, allowed, visitorAddress } from "../../lib/access/attempts";
import { accessRpc, serverWork } from "../../lib/access/db";
import { startSession, deadlineCookie } from "../../lib/access/renew";
import { AGENT_COOKIE, deviceName, isAccessAdmin, sessionHash } from "../../lib/access/session";
import { DATA_BACKEND, parseDataBackend } from "../../lib/backend-flag";
import { normalizeSignInEmail } from "../../lib/email-link-sign-in";
import { admitPreapproved, approveBetaTester } from "../../lib/insforge/beta-admission";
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

const visitorHeaders = async () => (await import("next/headers")).headers();

/** Null when the email is not one, so the usual check can say so. */
async function counted(attempt: Attempt, rawEmail: unknown): Promise<boolean | null> {
  const email = typeof rawEmail === "string" ? normalizeSignInEmail(rawEmail) : null;
  return email ? allowed(attempt, email, visitorAddress(await visitorHeaders())) : null;
}

/** Every request without the statement takes at least this long, so its time does not tell what the answer keeps quiet. */
const QUIET_MS = 1_500;

/**
 * The answer never says whether the email is known. A code can make an account, so an email without one gets a code
 * only with the statement "I am at least 13 years old", and only when that statement is kept. Without it nothing is
 * sent, and the answer stays the same.
 */
export async function requestInsforgeOtp(email: unknown, stated: unknown = false) {
  if (getSurface() === "invite-beta") {
    try {
      if ((await counted("code", email)) === false) return { status: "limited" } as const;
    } catch {
      // Uncounted, it could be asked without end. So no code is sent.
      return { status: "unavailable" } as const;
    }
  }
  if (DATA_BACKEND !== "insforge") return otpActions.requestCode(email);
  if (stated === true) {
    const address = typeof email === "string" ? normalizeSignInEmail(email) : null;
    if (!address) return { status: "invalid-email" } as const;
    try {
      await keepStatement(address);
    } catch {
      return { status: "unavailable" } as const;
    }
    return otpActions.requestCode(address);
  }
  const quiet = new Promise<void>((done) => setTimeout(done, QUIET_MS));
  const answer = await withoutStatement(email);
  await quiet;
  return answer;
}

async function withoutStatement(rawEmail: unknown): ReturnType<typeof otpActions.requestCode> {
  const email = typeof rawEmail === "string" ? normalizeSignInEmail(rawEmail) : null;
  if (!email) return { status: "invalid-email" };
  try {
    if (!(await hasAccount(email))) return { status: "requested" };
  } catch {
    return { status: "unavailable" };
  }
  return otpActions.requestCode(email);
}

/** For the agent account only. Everyone else keeps the emailed code. */
export async function signInAgent(email: unknown, password: unknown): Promise<AgentSignIn> {
  if (getSurface() !== "invite-beta" || DATA_BACKEND !== "insforge") return { status: "unavailable" };
  const visitor = await visitorHeaders();
  const result = await signInAgentAccount(email, password, {
    address: visitorAddress(visitor),
    device: deviceName(visitor.get("user-agent")),
    cookies: await cookies(),
  });
  if (result.status === "signed-in") startSession(await cookies());
  return result;
}

type Verification = {
  status: Awaited<ReturnType<typeof otpActions.verifyCode>>["status"] | "limited";
  receiptMissing?: true;
};

export async function verifyInsforgeOtp(email: unknown, code: unknown, stated: unknown = false): Promise<Verification> {
  // A code that has the wrong shape is refused without asking anyone, so only real tries are counted.
  if (getSurface() === "invite-beta" && typeof code === "string" && /^\d{6}$/.test(code.trim())) {
    try {
      if ((await counted("check", email)) === false) return { status: "limited" } as const;
    } catch {
      // Not counted means not checked. Without this, a broken counter would allow guesses without end.
      return { status: "unavailable" } as const;
    }
  }
  const result = await otpActions.verifyCode(email, code);
  if (result.status === "verified") {
    const beta = getSurface() === "invite-beta";
    if (beta) startSession(await cookies());
    // Read back the session issued by the SDK. Never approve based on the submitted email.
    const token = (await cookies()).get(getAccessTokenCookieName());
    if (token) {
      const session = new NextRequest(process.env.NEXT_PUBLIC_INSFORGE_URL!);
      session.cookies.set(token);
      const identity = await readInsforgeEntryIdentity(session);
      // An account without the statement waits, also when an admin said yes. Without an answer from the database it waits too.
      const settled = !!identity && (await arrive(identity.user.id, identity.user.email, stated === true));
      if (!beta) return result;
      if (settled) {
        await approveBetaTester(identity);
        await admitPreapproved(identity);
      }
      if (identity && await isAccessAdmin(identity)) {
        try {
          const receipt = await accessRpc("coach_receipt", { kind: "email", ref: identity.user.id });
          if ("error" in receipt) throw Error();
        } catch {
          console.warn("coach_receipt email failed");
          return { ...result, receiptMissing: true } as const;
        }
      }
    }
  }
  return result;
}

/**
 * Clears the InsForge session cookies and returns nothing.
 * The SDK logout is best-effort: a provider error still clears the local cookies. For the agent account it throws when
 * the database cannot end the session.
 */
export async function signOutInsforge(): Promise<void> {
  const store = await cookies();
  const agent = store.get(AGENT_COOKIE)?.value;
  if (agent) {
    // The agent account's session ends in the database first, whatever InsForge says after. If that cannot be done, this
    // throws and leaves the cookies, so nobody is told that they are out while the session still counts.
    const leave = () => serverWork(accessRpc, "agent_leave", { session: sessionHash(agent) });
    await leave().catch(leave);
  }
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
  // Whoever signs in next on this device is asked about their age again.
  if (store.get(AGE_TICK)) store.set(AGE_TICK, "", { path: "/", maxAge: 0 });
  if (store.get(deadlineCookie)) store.set(deadlineCookie, "", { secure: true, httpOnly: true, path: "/", maxAge: 0 });
  if (agent)
    store.set(AGENT_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
}
