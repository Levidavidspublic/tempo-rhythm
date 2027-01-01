"use client";

import styles from "@/components/auth/entry-display.module.css";

import Link from "next/link";
import { AccessLoading, AccessSheet } from "@/components/auth/AccessSheet";
import { CodeField } from "@/components/auth/CodeField";
import { Button } from "@/components/ui/button";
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
      <AccessSheet
        title="Request a new code"
        guidance="Enter your email on the sign-in page to start again."
      >
        <Button size="touch" asChild>
          <Link href={signInHref}>Back to sign in</Link>
        </Button>
        {/* A reload forgets the sign-up. Nothing of it is stored here, so it starts again. */}
        <Button size="touch" variant="outline" asChild>
          <Link href={`/sign-up?${new URLSearchParams({ next: destination })}`}>Create your account again</Link>
        </Button>
      </AccessSheet>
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
    <AccessSheet
      title="Enter your sign-in code"
      guidance="Check your email. Type or paste the six-digit code here."
    >
      {requestedAgain && (
        <output>Another code was requested. Check your inbox and spam folder.</output>
      )}
      <form className="grid gap-4" onSubmit={verify}>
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
          <p id="otp-error" role="alert">
            <SignInErrorMessage message={error} />
          </p>
        )}
        <Button size="touch" type="submit" disabled={pending !== null}>
          {pending === "verify" ? "Checking code…" : "Verify code"}
        </Button>
        <Button
          size="touch"
          variant="outline"
          type="button"
          disabled={pending !== null}
          onClick={resend}
        >
          {pending === "resend" ? "Requesting code…" : "Request a new code"}
        </Button>
      </form>
      <Button
        type="button"
        variant="link"
        size="touch"
        disabled={pending === "verify"}
        onClick={() => {
          if (clearPendingInsforgeOtp()) router.push(signInHref);
        }}
      >
        Use a different email
      </Button>
      {!challenge.stated && (
        <p>
          No code? We send one only to emails that have an account. If you’re new,{" "}
          <Link href={`/sign-up?${new URLSearchParams({ next: destination })}`} className="underline">
            create your account
          </Link>{" "}
          first.
        </p>
      )}
    </AccessSheet>
  );
}
