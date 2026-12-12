"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { finishGoogleSignIn, startGoogleSignIn } from "./google-actions";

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

function GoogleSignInPage({ children }: { children: ReactNode }) {
  const params = useSearchParams();

  const codes = params.getAll("insforge_code");
  if (codes.length === 1 && codes[0] && !params.has("error")) {
    return (
      <main className="tp-auth" dir="ltr" lang="en" id="main">
        <div className="tp-auth-card">
          <h1 className="tp-auth-card__title">Finish signing in</h1>
          <p className="tp-auth-card__lede">Continue with the Google account you just selected.</p>
          <form action={finishGoogleSignIn}>
            <input type="hidden" name="insforge_code" value={codes[0]} />
            <Submit label="Finish Google sign-in" />
          </form>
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
        <form action={startGoogleSignIn}>
          <Submit label="Continue with Google" />
        </form>
        {failed ? (
          <p role="alert">Google sign-in did not finish. Try again or use an email code.</p>
        ) : null}
      </div>
      {children}
    </>
  );
}
