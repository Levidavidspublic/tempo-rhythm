"use client";

import styles from "@/components/auth/entry-display.module.css";

import Link from "next/link";
import { AccessLoading, SignInCard } from "@/components/auth/AccessSheet";
import { CodeField } from "@/components/auth/CodeField";
import { redirect, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useState } from "react";
import {
  clearPendingInsforgeOtp,
  finishInsforgeSignIn,
  getPendingInsforgeOtp,
  getPostAuthDestination,
  requestInsforgeCode,
  SignInErrorMessage,
} from "@/components/auth/SignInForm";
import { forgetTick } from "@/lib/access/age-tick";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { useSignUpOpen } from "@/lib/insforge/beta-entry";

export default function VerifyPage() {
  if (DATA_BACKEND !== "insforge") redirect("/sign-in");

  return (
    <main className={`tp-auth ${styles.entry}`} id="main" dir="ltr" lang="en">
      <Suspense fallback={<AccessLoading />}>
        <VerifyCode />
      </Suspense>
    </main>
  );
}

function VerifyCode() {
  const router = useRouter();
  const signUpOpen = useSignUpOpen();
  const requestedNext = useSearchParams()?.get("next");
  const [challenge] = useState(getPendingInsforgeOtp);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<"verify" | "resend" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestedAgain, setRequestedAgain] = useState(false);
  const destination = challenge?.nextPath ?? getPostAuthDestination(requestedNext);
  const signInHref =
    challenge || requestedNext
      ? `/sign-in?${new URLSearchParams({ next: destination })}`
      : "/sign-in";

  if (!challenge) {
    return (
      <SignInCard
        apart
        title="Request a new code"
        guidance="Enter your email on the sign-in page to start again."
      >
        <Link className="tp-btn tp-btn--primary tp-btn--block" href={signInHref}>
          Back to sign in
        </Link>
        {/* A reload forgets the sign-up. Nothing of it is stored here, so it starts again. */}
        {signUpOpen && (
          <Link
            className="tp-btn tp-btn--secondary tp-btn--block"
            href={`/sign-up?${new URLSearchParams({ next: destination })}`}
          >
            Create your account again
          </Link>
        )}
      </SignInCard>
    );
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || pending) return;
    setPending("verify");
    setError(null);
    setRequestedAgain(false);
    const failure = await finishInsforgeSignIn(challenge, code, (href) => {
      window.location.replace(href);
    });
    if (failure) {
      setError(failure);
      setPending(null);
    }
  }

  async function resend() {
    if (!challenge || pending) return;
    setPending("resend");
    setError(null);
    setRequestedAgain(false);
    const failure = await requestInsforgeCode(challenge.email, challenge.stated);
    setError(failure);
    setRequestedAgain(!failure);
    if (!failure) setCode("");
    setPending(null);
  }

  return (
    <SignInCard
      title="Enter your sign-in code"
      guidance="Check your email for a six-digit code."
    >
      {requestedAgain && (
        <output className="tp-auth-card__lede">Another code was requested. Check your inbox and spam folder.</output>
      )}
      <form className="tp-form" onSubmit={verify}>
        <CodeField
          code={code}
          setCode={(digits) => {
            setCode(digits);
            setError(null);
          }}
          busy={pending !== null}
          error={!!error}
          onIncomplete={() => setError("Enter all six digits from your email.")}
        />
        {error && (
          <p className="tp-notice" data-tone="danger" id="otp-error" role="alert">
            <SignInErrorMessage message={error} />
          </p>
        )}
        <button className="tp-btn tp-btn--primary tp-btn--block" type="submit" disabled={pending !== null}>
          {pending === "verify" ? "Checking code…" : "Verify code"}
        </button>
        <button
          className="tp-btn tp-btn--secondary tp-btn--block"
          type="button"
          disabled={pending !== null}
          onClick={resend}
        >
          {pending === "resend" ? "Requesting code…" : "Request a new code"}
        </button>
      </form>
      <p className="tp-auth-card__foot"><button
        type="button"
        className="min-h-11 font-semibold text-foreground underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={pending === "verify"}
        onClick={() => {
          if (!clearPendingInsforgeOtp()) return;
          // The next address can be another person's, so the box about the age is asked anew.
          forgetTick();
          router.push(signInHref);
        }}
      >
        Use a different email
      </button></p>
      {signUpOpen && !challenge.stated && (
        <p className="tp-auth-card__foot">
          No code? We send one only to emails that have an account. If you’re new,{" "}
          <Link href={`/sign-up?${new URLSearchParams({ next: destination })}`} className="underline">
            create your account
          </Link>{" "}
          first.
        </p>
      )}
    </SignInCard>
  );
}
