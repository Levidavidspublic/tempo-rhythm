"use client";

import { useConvexAuth } from "convex/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { signOutInsforge } from "@/app/sign-in/insforge-actions";
import { getPostAuthDestination, SignInForm } from "@/components/auth/SignInForm";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { useInsforgeSession } from "@/lib/insforge/session";

export default function SignInPage() {
  return DATA_BACKEND === "insforge" ? <InsforgeSignInPage /> : <ConvexSignInPage />;
}

function ConvexSignInPage() {
  const auth = useConvexAuth();
  return <SignInScreen {...auth} />;
}

function InsforgeSignInPage() {
  const { status } = useInsforgeSession();
  return status === "signedIn" ? (
    <InsforgeEntryRecovery />
  ) : (
    <SignInScreen isAuthenticated={false} isLoading={status === "loading"} />
  );
}

function InsforgeEntryRecovery() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const searchParams = useSearchParams();
  const nextPath = getPostAuthDestination(searchParams.get("next"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function retryWithDifferentEmail() {
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      await signOutInsforge();
      window.location.reload();
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <main className="tp-auth" id="main" dir="ltr" lang="en">
      <div className="tp-auth-card" data-component="AuthCard">
        <Link className="tp-auth-card__brand" href="/">
          Tempo
        </Link>
        <h1 className="tp-auth-card__title">Continue sign-in</h1>
        {isLoading ? (
          <output className="tp-auth-card__lede">Checking your sign-in…</output>
        ) : pending ? null : isAuthenticated ? (
          <a className="tp-btn tp-btn--primary tp-btn--block" href={nextPath}>
            Continue to Tempo
          </a>
        ) : (
          <p className="tp-auth-card__lede">
            This preview requires a second sign-in in the same browser. Ask your preview contact for
            the approved sign-in link.
          </p>
        )}
        {error && (
          <p className="tp-notice" role="alert">
            We couldn’t restart sign-in. Try again.
          </p>
        )}
        <button
          type="button"
          className="tp-btn tp-btn--secondary tp-btn--block"
          disabled={pending}
          onClick={retryWithDifferentEmail}
        >
          {pending ? "Restarting sign-in…" : "Use a different email"}
        </button>
      </div>
    </main>
  );
}

function SignInScreen({
  isAuthenticated,
  isLoading,
}: {
  isAuthenticated: boolean;
  isLoading: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = getPostAuthDestination(searchParams.get("next"));
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace(nextPath);
    }
  }, [isAuthenticated, isLoading, nextPath, router]);

  if (!isLoading && isAuthenticated) {
    return null;
  }

  return (
    // English-only page: keep it left to right even when the app language is Hebrew.
    <main className="tp-auth" id="main" dir="ltr" lang="en">
      <SignInForm variant="page" nextPath={nextPath} disabled={!hydrated || isLoading} />
    </main>
  );
}
