"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { api } from "@/convex/_generated/api";
import { ApprovalGate } from "../../components/approval/ApprovalGate";
import { InsforgeSessionProvider, useInsforgeSession } from "../../lib/insforge/session";
import { finishGoogleSignIn, startGoogleSignIn } from "./google-actions";
import { signOutInsforge } from "./insforge-actions";

// A tab owns only a correlation ID. The verifier never leaves its HttpOnly cookie.
const ATTEMPT_KEY = "tempo.google.attempt";

// InsForge accepts the exact registered callback only. Bind each arriving code
// to its tab attempt immediately, before someone can go back and start again.
// Keep only a digest in tab storage, never the code or verifier.
export async function bindCallback(storage: Storage, code: string) {
  const attempt = storage.getItem(ATTEMPT_KEY);
  if (!attempt) return null;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const key = ATTEMPT_KEY + "." + Array.from(new Uint8Array(hash)).join("-");
  const previous = storage.getItem(key);
  if (previous && previous !== attempt) return null;
  if (attempt !== storage.getItem(ATTEMPT_KEY)) return null;
  storage.setItem(key, attempt);
  return attempt;
}

function AttemptForm({
  code,
  onFinish,
  children,
}: {
  code?: string;
  onFinish?: (id: string) => void;
  children: ReactNode;
}) {
  const [bound, setBound] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    let active = true;
    async function bind(value: string) {
      try {
        const id = await bindCallback(sessionStorage, value);
        if (active && id) setBound(id);
        else if (active) setUnavailable(true);
      } catch {
        if (active) setUnavailable(true);
      }
    }
    void bind(code);
    return () => {
      active = false;
    };
  }, [code]);
  const [unavailable, setUnavailable] = useState(false);
  async function submit(data: FormData) {
    let attempt: string | null;
    try {
      if (code) {
        attempt = bound;
        if (!attempt || attempt !== sessionStorage.getItem(ATTEMPT_KEY)) {
          setUnavailable(true);
          return;
        }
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
    if (code && onFinish) {
      data.set("insforge_code", code);
      const { userId } = await finishGoogleSignIn(data);
      window.history.replaceState(null, "", "/sign-in");
      onFinish(userId);
    } else {
      await startGoogleSignIn(data);
    }
  }
  return (
    <form action={submit}>
      {!code || bound ? children : null}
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

function Recovery() {
  async function recover() {
    await signOutInsforge();
    window.location.replace("/sign-in");
  }
  return (
    <form action={recover}>
      <Submit label="Sign out and return to sign in" />
    </form>
  );
}

function ApprovedAccount({ email }: { email: string }) {
  // The protected proxy also requires Convex during migration. Never bypass it
  // or send an InsForge-only browser back through a sign-in redirect loop.
  const { isLoading, isAuthenticated } = useConvexAuth();
  const account = useQuery(api.approval.myStatus, isAuthenticated ? {} : "skip");
  if (isLoading || (isAuthenticated && account === undefined)) {
    return <output>Checking workspace access…</output>;
  }
  const sameAccount =
    isAuthenticated &&
    account?.status === "approved" &&
    !!email.trim() &&
    account.email.trim().toLowerCase() === email.trim().toLowerCase();
  return (
    <main className="tp-auth" id="main" dir="ltr" lang="en">
      <div className="tp-auth-card">
        <h1 className="tp-auth-card__title">Your account is approved</h1>
        {sameAccount ? (
          <a className="tp-btn tp-btn--primary" href="/today">
            Open Tempo Flow
          </a>
        ) : (
          <output>You’re signed in. Workspace access is unavailable in this browser.</output>
        )}
      </div>
    </main>
  );
}

function GoogleAccount({ expected }: { expected: string }) {
  const session = useInsforgeSession();
  if (session.status === "signedOut") {
    return (
      <>
        <p role="alert">Session unavailable. Sign in again after signing out.</p>
        <Recovery />
      </>
    );
  }
  if (session.status === "loading") return <output>Checking account…</output>;
  if (session.uid !== expected) {
    return (
      <>
        <p role="alert">The signed-in account changed. Sign in again to continue.</p>
        <Recovery />
      </>
    );
  }
  return (
    <>
      <ApprovalGate>
        <ApprovedAccount email={session.email} />
      </ApprovalGate>
      <Recovery />
    </>
  );
}

export function ConfirmedAccount({ expected }: { expected: string }) {
  return (
    <InsforgeSessionProvider key={expected}>
      <GoogleAccount expected={expected} />
    </InsforgeSessionProvider>
  );
}

function GoogleSignInPage({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  const [expected, setExpected] = useState<string | null>(null);
  if (expected) return <ConfirmedAccount expected={expected} />;

  const codes = params.getAll("insforge_code");
  if (codes.length === 1 && codes[0] && !params.has("error")) {
    return (
      <main className="tp-auth" dir="ltr" lang="en" id="main">
        <div className="tp-auth-card">
          <h1 className="tp-auth-card__title">Finish signing in</h1>
          <p className="tp-auth-card__lede">Continue with the Google account you just selected.</p>
          <AttemptForm key={codes[0]} code={codes[0]} onFinish={setExpected}>
            <Submit label="Finish Google sign-in" />
          </AttemptForm>
          <a className="tp-auth-card__foot" href="/sign-in" referrerPolicy="no-referrer">
            Use an email code instead
          </a>
        </div>
      </main>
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
