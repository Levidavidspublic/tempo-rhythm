"use client";

import { useConvexAuth } from "convex/react";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useFormStatus } from "react-dom";
import { ApprovalGate } from "../../components/approval/ApprovalGate";
import { InsforgeSessionProvider, useInsforgeSession } from "../../lib/insforge/session";
import { finishGoogleSignIn, startGoogleSignIn } from "./google-actions";

// A tab owns only a correlation ID. The verifier never leaves its HttpOnly cookie.
const ATTEMPT_KEY = "tempo.google.attempt";

function AttemptForm({ finish = false, children }: { finish?: boolean; children: ReactNode }) {
  const [unavailable, setUnavailable] = useState(false);
  async function submit(data: FormData) {
    let attempt: string | null;
    try {
      if (finish) {
        attempt = sessionStorage.getItem(ATTEMPT_KEY);
      } else {
        attempt = crypto.randomUUID();
        sessionStorage.setItem(ATTEMPT_KEY, attempt);
      }
    } catch {
      setUnavailable(true);
      return;
    }
    if (!attempt) {
      setUnavailable(true);
      return;
    }
    data.set("attempt", attempt);
    if (finish) await finishGoogleSignIn(data);
    else await startGoogleSignIn(data);
  }
  return (
    <form action={submit}>
      {children}
      {unavailable && <p role="alert">Google sign-in needs this tab. Use an email code instead.</p>}
    </form>
  );
}

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      className="rounded-md border px-4 py-2 font-medium disabled:opacity-50"
      disabled={pending}
      type="submit"
    >
      {pending ? "Connecting…" : label}
    </button>
  );
}

export default function GoogleSignIn({ children }: { children: ReactNode }) {
  if (usePathname() !== "/sign-in") return children;
  return <GoogleSignInPage>{children}</GoogleSignInPage>;
}

function ApprovedAccount() {
  // The protected proxy also requires Convex during migration. Never bypass it
  // or send an InsForge-only browser back through a sign-in redirect loop.
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <output>Checking workspace access…</output>;
  return (
    <main className="tp-auth" id="main" dir="ltr" lang="en">
      <div className="tp-auth-card">
        <h1 className="tp-auth-card__title">Your account is approved</h1>
        {isAuthenticated ? (
          <a className="tp-btn tp-btn--primary" href="/today">
            Open Tempo Flow
          </a>
        ) : (
          <output>You’re signed in. Workspace access is unavailable in this browser.</output>
        )}
        <a className="tp-auth-card__foot" href="/sign-in">
          Back to sign in
        </a>
      </div>
    </main>
  );
}

function GoogleAccount() {
  const session = useInsforgeSession();
  if (session.status === "signedOut") {
    return (
      <p role="alert">
        Session unavailable. <a href="/sign-in">Sign in again</a>
      </p>
    );
  }
  return (
    <ApprovalGate>
      <ApprovedAccount />
    </ApprovalGate>
  );
}

function GoogleSignInPage({ children }: { children: ReactNode }) {
  const params = useSearchParams();

  const codes = params.getAll("insforge_code");
  if (codes.length === 1 && codes[0] && !params.has("error")) {
    return (
      <main className="tp-auth" dir="ltr" lang="en" id="main">
        <div className="tp-auth-card">
          <h1 className="tp-auth-card__title">Finish signing in</h1>
          <p className="tp-auth-card__lede">Continue with the Google account you just selected.</p>
          <AttemptForm finish>
            <input type="hidden" name="insforge_code" value={codes[0]} />
            <Submit label="Finish Google sign-in" />
          </AttemptForm>
          <a className="tp-auth-card__foot" href="/sign-in" referrerPolicy="no-referrer">
            Use an email code instead
          </a>
        </div>
      </main>
    );
  }

  if (codes.length === 0 && !params.has("error") && params.get("google") === "account") {
    // The callback only changes the search string. The root session provider
    // refetches on pathname changes, so read the new cookies with a fresh store.
    return (
      <InsforgeSessionProvider>
        <GoogleAccount />
      </InsforgeSessionProvider>
    );
  }

  const failed = codes.length > 0 || params.has("error") || params.get("google") === "unavailable";
  return (
    <>
      <div className="mx-auto mt-5 w-fit px-4 text-center" dir="ltr" lang="en">
        <AttemptForm>
          <Submit label="Continue with Google" />
        </AttemptForm>
        {failed ? (
          <p role="alert">Google sign-in did not finish. Try again or use an email code.</p>
        ) : null}
      </div>
      {children}
    </>
  );
}
