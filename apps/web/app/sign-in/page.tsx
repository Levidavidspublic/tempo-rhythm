"use client";

import styles from "@/components/auth/entry-display.module.css";

import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";
import { Button } from "@/components/ui/button";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { signOutInsforge } from "@/app/sign-in/insforge-actions";
import { AccessSheet } from "@/components/auth/AccessSheet";
import { useWaiting } from "@/components/auth/use-waiting";
import { getPostAuthDestination, SignInForm } from "@/components/auth/SignInForm";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { useBetaAccess } from "@/lib/insforge/beta-entry";
import { PAIRING_RECOVERY_QUERY } from "@/lib/insforge/paired-entry";
import { useInsforgeSession } from "@/lib/insforge/session";

export default function SignInPage() {
  const beta = useBetaAccess();
  if (beta !== null) {
    return beta === "signed-out" ? (
      <SignInScreen isAuthenticated={false} isLoading={false} beta />
    ) : (
      <BetaSignInStatus access={beta} />
    );
  }
  return DATA_BACKEND === "insforge" ? <InsforgeSignInPage /> : <ConvexSignInPage />;
}

function BetaSignInStatus({ access }: { access: string }) {
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => setHydrated(true), []);

  async function restart() {
    setBusy(true);
    setError(false);
    try {
      await signOutInsforge();
      window.location.replace("/sign-in");
    } catch {
      setBusy(false);
      setError(true);
    }
  }

  const pending = access === "pending";
  const checkFailed = useWaiting(pending);
  const approved = access === "approved";
  return (
    <main className={`tp-auth ${styles.entry}`} id="main" dir="ltr" lang="en">
      <AccessSheet
        waiting={pending}
        title={
          approved
            ? "Welcome back"
            : pending
              ? "Waiting for approval"
              : access === "revoked"
                ? "Tempo isn’t open for this account"
                : "We couldn’t verify access"
        }
        guidance={
          pending
            ? "Your email is verified. You’re not on the list yet. Someone reviews each new account."
            : approved
              ? "Your account is ready."
              : access === "revoked"
                ? "Access is paused. You can sign in with another email."
                : "Try signing in again in a moment."
        }
      >
        {pending && (
          <div className="grid gap-3">
            {checkFailed && <p role="alert">Couldn’t check approval. We’ll try again automatically.</p>}
            <h2 className="font-serif text-2xl">What happens next</h2>
            <p>Keep this page open. Tempo opens automatically once you’re approved.</p>
            <p>You can also leave and sign in later with the same email.</p>
          </div>
        )}
        {(approved || pending) && (
          <Button size="touch" asChild>
            <a href="/today">{approved ? "Continue to Tempo" : "Check approval"}</a>
          </Button>
        )}
        {error && <p role="alert">We couldn’t sign you out. Try again.</p>}
        <Button
          type="button"
          variant="link"
          size="touch"
          disabled={!hydrated || busy}
          onClick={restart}
        >
          {busy ? "Signing out…" : "Use a different email"}
        </Button>
      </AccessSheet>
    </main>
  );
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
  const { signOut } = useAuthActions();
  const searchParams = useSearchParams();
  const nextPath = getPostAuthDestination(searchParams.get("next"));
  const pairingRejected = searchParams.get(PAIRING_RECOVERY_QUERY) === "1";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function retryWithDifferentEmail() {
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      if (pairingRejected) await signOut();
      await signOutInsforge();
      window.location.reload();
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <main className={`tp-auth ${styles.entry}`} id="main" dir="ltr" lang="en">
      <AccessSheet title="Continue sign-in" guidance="Use the same email for both sign-ins.">
        {pairingRejected ? (
          <p>
            Tempo couldn’t verify these sign-ins for one approved account. Restart both sign-ins
            with the email you were invited to use.
          </p>
        ) : isLoading ? (
          <output>Checking your sign-in…</output>
        ) : pending ? null : isAuthenticated ? (
          <Button size="touch" asChild>
            <a href={nextPath}>Continue to Tempo</a>
          </Button>
        ) : (
          <p>
            This preview requires a second sign-in in the same browser. Ask your preview contact for
            the approved sign-in link.
          </p>
        )}
        {error && <p role="alert">We couldn’t restart sign-in. Try again.</p>}
        <Button
          type="button"
          size="touch"
          variant="outline"
          disabled={pending}
          onClick={retryWithDifferentEmail}
        >
          {pending
            ? "Restarting sign-in…"
            : pairingRejected
              ? "Restart both sign-ins"
              : "Use a different email"}
        </Button>
      </AccessSheet>
    </main>
  );
}

function SignInScreen({
  isAuthenticated,
  isLoading,
  beta = false,
}: {
  isAuthenticated: boolean;
  isLoading: boolean;
  beta?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = beta ? "/today" : getPostAuthDestination(searchParams.get("next"));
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

  const form = <SignInForm variant="page" nextPath={nextPath} disabled={!hydrated || isLoading} />;
  return (
    // English-only page: keep it left to right even when the app language is Hebrew.
    <main className={`tp-auth ${styles.entry}`} id="main" dir="ltr" lang="en">
      {form}
    </main>
  );
}
