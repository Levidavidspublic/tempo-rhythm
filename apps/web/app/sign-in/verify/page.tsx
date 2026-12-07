"use client";

import Link from "next/link";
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
import { DATA_BACKEND } from "@/lib/backend-flag";
import getInsforgeClient, { makeInsforgeSessionSource } from "@/lib/insforge/client";

export default function VerifyPage() {
  if (DATA_BACKEND !== "insforge") redirect("/sign-in");

  return (
    <main className="tp-auth" id="main" dir="ltr" lang="en">
      <div className="tp-auth-card" data-component="AuthCard">
        <Link className="tp-auth-card__brand" href="/">
          Tempo
        </Link>
        <Suspense>
          <VerifyCode />
        </Suspense>
      </div>
    </main>
  );
}

async function continueAfterVerification(href: string) {
  const next = getPostAuthDestination(href);
  const path = decodeURIComponent(new URL(next, window.location.origin).pathname);
  const destination = /^\/onboarding(?:\/|$)/i.test(path) ? "/today" : next;
  const onboardingHref = `/onboarding?${new URLSearchParams({ next: destination })}`;

  async function hasCompletedSetup() {
    const session = await makeInsforgeSessionSource()?.getCurrentUser();
    const uid = session?.data?.user?.id;
    const client = getInsforgeClient();
    if (!uid || !client) return false;
    const { data, error } = await client.database
      .from("profiles")
      .select("onboarded_at")
      .eq("user_id", uid)
      .maybeSingle();
    return !error && Boolean(data?.onboarded_at);
  }

  const deadline = AbortSignal.timeout(8_000);
  let completed = false;
  try {
    completed = await Promise.race([
      hasCompletedSetup(),
      new Promise<boolean>((resolve) =>
        deadline.addEventListener("abort", () => resolve(false), { once: true })
      ),
    ]);
  } catch {
    // A missing completion signal still needs setup. Its retry retains the original destination.
  }
  window.location.replace(completed ? destination : onboardingHref);
}

function VerifyCode() {
  const router = useRouter();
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
      <>
        <h1 className="tp-auth-card__title">Request a new code</h1>
        <p className="tp-auth-card__lede">Enter your email on the sign-in page to start again.</p>
        <Link className="tp-btn tp-btn--primary tp-btn--block" href={signInHref}>
          Back to sign in
        </Link>
      </>
    );
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || pending) return;
    setPending("verify");
    setError(null);
    setRequestedAgain(false);
    const failure = await finishInsforgeSignIn(challenge, code, (href) => {
      void continueAfterVerification(href);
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
    const failure = await requestInsforgeCode(challenge.email);
    setError(failure);
    setRequestedAgain(!failure);
    if (!failure) setCode("");
    setPending(null);
  }

  return (
    <>
      <div>
        <h1 className="tp-auth-card__title">Enter your sign-in code</h1>
        <p className="tp-auth-card__lede">Check your email for a six-digit code.</p>
      </div>
      {error && (
        <p className="tp-notice" data-tone="danger" id="otp-error" role="alert">
          <SignInErrorMessage message={error} />
        </p>
      )}
      {requestedAgain && (
        <output className="tp-auth-card__lede">
          Another code was requested. Check your inbox and spam folder.
        </output>
      )}
      <form className="tp-form" onSubmit={verify}>
        <div className="tp-field">
          <label className="tp-label" htmlFor="otp-code">
            Sign-in code
          </label>
          <input
            className="tp-input"
            id="otp-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            dir="ltr"
            pattern="[0-9]{6}"
            maxLength={6}
            required={true}
            disabled={pending !== null}
            aria-describedby={error ? "otp-error" : undefined}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </div>
        <button
          className="tp-btn tp-btn--primary tp-btn--block"
          type="submit"
          disabled={pending !== null}
        >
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
      <p className="tp-auth-card__foot">
        <button
          type="button"
          disabled={pending === "verify"}
          className="font-semibold text-foreground underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => {
            if (clearPendingInsforgeOtp()) router.push(signInHref);
          }}
        >
          Use a different email
        </button>
      </p>
    </>
  );
}
