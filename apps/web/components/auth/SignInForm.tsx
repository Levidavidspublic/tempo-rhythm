"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import Link from "next/link";
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { requestInsforgeOtp, verifyInsforgeOtp } from "@/app/sign-in/insforge-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TpIcon } from "@/components/tempo/TpIcon";
import { AccessSheet, SignInCard } from "./AccessSheet";
import { AgentSignIn } from "./AgentSignIn";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { useBetaAccess, useSignUpOpen } from "@/lib/insforge/beta-entry";
import { normalizeSignInEmail } from "@/lib/email-link-sign-in";
import { attachPreviewSignInHost, previewSignInHintForPage } from "@/lib/preview-sign-in-origin";

export type SignInFormProps = {
  children?: React.ReactNode;
  variant?: "page" | "modal";
  nextPath?: string;
  disabled?: boolean;
  /** "sign-up" only changes the copy; both flows use the same auth method. */
  flow?: "sign-in" | "sign-up";
  onSuccess?: () => void;
  onSwitch?: () => void;
};

type PendingInsforgeOtp = Readonly<{ email: string; nextPath: string }>;

let pendingInsforgeOtp: PendingInsforgeOtp | null = null;
let latestInsforgeSignInAttempt = 0;
let isVerifyingInsforgeOtp = false;
const OTP_VERIFY_IN_PROGRESS = "Wait for the current code check to finish.";

export function getPostAuthDestination(nextPath: string | null | undefined): string {
  const path = nextPath?.trim();
  if (!path?.startsWith("/") || path.startsWith("//") || /[\s\\]/u.test(path)) return "/today";

  try {
    const origin = "https://tempo.invalid";
    const url = new URL(path, origin);
    const pathname = decodeURIComponent(url.pathname);
    if (
      url.origin !== origin ||
      pathname.startsWith("//") ||
      /[\\\p{Cc}]/u.test(pathname) ||
      /%(?:2f|5c)/i.test(url.pathname) ||
      /^\/(?:dashboard|sign-in|sign-up)(?:\/|$)/i.test(pathname)
    ) {
      return "/today";
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/today";
  }
}

export function getPendingInsforgeOtp(): PendingInsforgeOtp | null {
  return pendingInsforgeOtp;
}

export function clearPendingInsforgeOtp(): boolean {
  if (isVerifyingInsforgeOtp) return false;
  latestInsforgeSignInAttempt += 1;
  pendingInsforgeOtp = null;
  return true;
}

const STALE_SIGN_IN = "Tempo was updated while this page was open. Reload to start sign-in again.";

export function SignInErrorMessage({ message }: { message: string }) {
  if (message !== STALE_SIGN_IN) return <>{message}</>;
  return (
    <>
      {message}{" "}
      <Button variant="link" size="touch" type="button" onClick={() => window.location.reload()}>
        Reload page
      </Button>
    </>
  );
}

const TOO_MANY_TRIES = "That was a lot of tries in a short time. Wait an hour, then try again.";

export async function requestInsforgeCode(email: string): Promise<string | null> {
  let status: Awaited<ReturnType<typeof requestInsforgeOtp>>["status"];
  try {
    ({ status } = await requestInsforgeOtp(email));
  } catch (error) {
    if (unstable_isUnrecognizedActionError(error)) return STALE_SIGN_IN;
    status = "unavailable";
  }
  if (status === "requested") return null;
  if (status === "invalid-email") return "Enter a valid email address.";
  if (status === "limited") return TOO_MANY_TRIES;
  return "We couldn't request a code right now. Try again in a moment.";
}

export async function startInsforgeSignIn(
  rawEmail: string,
  nextPath: string | undefined,
  navigate: (href: string) => void
): Promise<string | null> {
  if (!clearPendingInsforgeOtp()) return OTP_VERIFY_IN_PROGRESS;
  const attempt = latestInsforgeSignInAttempt;
  const email = normalizeSignInEmail(rawEmail);
  if (!email) return "Enter a valid email address.";

  const error = await requestInsforgeCode(email);
  if (attempt !== latestInsforgeSignInAttempt) return "Request a new code to continue.";
  if (error) return error;

  const destination = getPostAuthDestination(nextPath);
  pendingInsforgeOtp = { email, nextPath: destination };
  navigate(`/sign-in/verify?${new URLSearchParams({ next: destination })}`);
  return null;
}

export async function finishInsforgeSignIn(
  challenge: PendingInsforgeOtp,
  code: string,
  navigate: (href: string) => void
): Promise<string | null> {
  if (challenge !== pendingInsforgeOtp) return "Request a new code to continue.";
  if (isVerifyingInsforgeOtp) return OTP_VERIFY_IN_PROGRESS;

  isVerifyingInsforgeOtp = true;
  let status: Awaited<ReturnType<typeof verifyInsforgeOtp>>["status"];
  try {
    ({ status } = await verifyInsforgeOtp(challenge.email, code));
  } catch (error) {
    if (unstable_isUnrecognizedActionError(error)) return STALE_SIGN_IN;
    status = "unavailable";
  } finally {
    isVerifyingInsforgeOtp = false;
  }

  if (status === "invalid-code") return "That code didn't work. Try again or request a new one.";
  if (status === "invalid-email") return "Request a new code to continue.";
  if (status === "limited") return TOO_MANY_TRIES;
  if (status === "unavailable")
    return "We couldn't verify your code right now. Try again in a moment.";

  clearPendingInsforgeOtp();
  navigate(challenge.nextPath);
  return null;
}

export async function sendConvexMagicLink(
  signIn: ReturnType<typeof useAuthActions>["signIn"],
  email: string,
  nextPath?: string,
  hint?: { host: string; signature: string } | null
): Promise<null> {
  // The signed host comes from this page's cookie. A cookie for another host,
  // or no cookie, leaves the link as the caller wrote it.
  const redirectTo = attachPreviewSignInHost(nextPath, hint ?? null);
  await signIn("resend", { email, ...(redirectTo ? { redirectTo } : {}) });
  return null;
}

export function SignInForm(props: SignInFormProps) {
  return DATA_BACKEND === "insforge" ? (
    <InsforgeSignInForm {...props} />
  ) : (
    <ConvexSignInForm {...props} />
  );
}

function InsforgeSignInForm({ nextPath, ...props }: SignInFormProps) {
  const router = useRouter();
  return (
    <EmailSignInForm
      {...props}
      nextPath={getPostAuthDestination(nextPath)}
      otp={true}
      requestEmail={(email) => startInsforgeSignIn(email, nextPath, (href) => router.push(href))}
    />
  );
}

function ConvexSignInForm({ nextPath, ...props }: SignInFormProps) {
  const { signIn } = useAuthActions();
  return (
    <EmailSignInForm
      {...props}
      nextPath={nextPath}
      requestEmail={(email) =>
        sendConvexMagicLink(
          signIn,
          email,
          nextPath,
          previewSignInHintForPage(
            typeof document === "undefined" ? null : document.cookie,
            typeof window === "undefined" ? null : window.location.hostname
          )
        )
      }
    />
  );
}

type EmailSignInFormProps = SignInFormProps & {
  otp?: boolean;
  requestEmail: (email: string) => Promise<string | null>;
};

function EmailSignInForm({
  children,
  variant = "modal",
  nextPath,
  disabled = false,
  flow = "sign-in",
  onSuccess,
  onSwitch,
  otp = false,
  requestEmail,
}: EmailSignInFormProps) {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const fieldId = `${flow}-email`;

  const isSignUp = flow === "sign-up";
  const submitLabel = otp ? "Request sign-in code" : "Send magic link";
  const pendingLabel = otp ? "Requesting code…" : "Sending link…";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || isLoading) return;
    setIsLoading(true);
    setError("");
    try {
      const requestError = await requestEmail(email);
      if (requestError) {
        setError(requestError);
        return;
      }
      if (!otp) setMagicLinkSent(true);
      onSuccess?.();
    } catch (err: unknown) {
      const message = (err as { message?: string } | null)?.message || "";
      if (otp) {
        setError("We couldn't continue sign-in right now. Try again in a moment.");
      } else if (message.includes("TooManyRequests")) {
        setError("You've tried a few times. Please pause for a moment and try again.");
      } else {
        setError("We couldn't send the link yet. Please check your email and try again.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const otherHref = (pathname: string) =>
    nextPath ? { pathname, query: { next: nextPath } } : pathname;

  const beta = useBetaAccess() !== null;
  const signUpOpen = useSignUpOpen();
  const [agent, setAgent] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const busy = disabled || isLoading;
  const page = variant === "page";
  const switchLabel = isSignUp ? "Sign in" : "Create one";
  const title = isSignUp ? "Create your account" : "Sign in";
  let guidance = "We’ll email you a link to sign in. No password needed.";
  if (otp) {
    guidance =
      isSignUp && beta
        ? "We’ll email you a six-digit code. Someone reviews each new account before it opens."
        : "We’ll email you a six-digit code. No password needed.";
  } else if (isSignUp) {
    guidance = "We’ll email you a link to create your account. Amit approves each account by hand.";
  }

  if (agent) {
    return <AgentSignIn disabled={disabled} onBack={() => setAgent(false)} />;
  }

  if (magicLinkSent) {
    const message = (
      <p>
        We sent a sign-in link to <strong>{email}</strong>. Open it on any device to continue.
      </p>
    );
    const reset = (
      <Button
        type="button"
        variant="outline"
        size="touch"
        onClick={() => {
          setMagicLinkSent(false);
          setError("");
        }}
      >
        Use a different email
      </Button>
    );
    return page ? (
      <AccessSheet title="Check your email" guidance={message}>
        {isSignUp && <p>After you open the link, you’ll wait for Amit to approve your account.</p>}
        {reset}
        {children}
      </AccessSheet>
    ) : (
      <div className="grid gap-4 bg-card p-4 text-card-foreground">
        {message}
        {reset}
        {children}
      </div>
    );
  }

  const emailField = {
    id: fieldId,
    type: "email",
    inputMode: "email",
    dir: "ltr",
    spellCheck: false,
    value: email,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setEmail(event.currentTarget.value);
      if (event.currentTarget.validity.valid) setInvalid(false);
    },
    onInvalid: (event: React.FormEvent<HTMLInputElement>) => {
      event.preventDefault();
      setInvalid(true);
      event.currentTarget.focus();
    },
    "aria-invalid": invalid || undefined,
    placeholder: "you@example.com",
    required: true,
    disabled: busy,
    autoComplete: "email",
    "aria-describedby": invalid || error ? `${fieldId}-error` : undefined,
  } as const;
  const problem = invalid ? (
    "Enter an email address like name@example.com."
  ) : (
    <SignInErrorMessage message={error} />
  );

  // The sign-in page reads and looks as on the live site. Its rules are the same as in the sheet below.
  if (page && !isSignUp) {
    return (
      <SignInCard
        title={title}
        guidance={
          otp
            ? "No password. Request a six-digit code to continue."
            : "No password. We'll email you a link that signs you in."
        }
      >
        <form className="tp-form" onSubmit={handleSubmit}>
          <div className="tp-field">
            <label className="tp-label" htmlFor={fieldId}>
              Email
            </label>
            <input className="tp-input" {...emailField} />
            {(invalid || error) && (
              <p className="tp-notice" data-tone="danger" id={`${fieldId}-error`} role="alert">
                {problem}
              </p>
            )}
          </div>
          <button type="submit" className="tp-btn tp-btn--primary tp-btn--block" disabled={busy}>
            <TpIcon name="mail" size="sm" />
            <span>{isLoading ? pendingLabel : submitLabel}</span>
          </button>
        </form>
        {signUpOpen && (
          <p className="tp-auth-card__foot">
            No account yet?{" "}
            <Link
              href={otherHref("/sign-up")}
              className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-2"
            >
              {switchLabel}
            </Link>
          </p>
        )}
        {children}
        {beta && (
          <button
            type="button"
            className="tp-btn tp-btn--ghost tp-btn--block"
            disabled={busy}
            onClick={() => setAgent(true)}
          >
            Sign in as an agent
          </button>
        )}
      </SignInCard>
    );
  }

  const fields = (
    <>
      <form className="grid gap-4" onSubmit={handleSubmit}>
        <div className="grid gap-2">
          <Label htmlFor={fieldId}>Email</Label>
          <Input {...emailField} />
          {(invalid || error) && (
            <p id={`${fieldId}-error`} role="alert">
              {problem}
            </p>
          )}
        </div>
        <Button type="submit" size="touch" disabled={busy}>
          {isLoading ? pendingLabel : submitLabel}
        </Button>
      </form>
      <p>
        {isSignUp ? "Have an account? " : "No account yet? "}
        {page ? (
          <Button variant="link" size="touch" asChild>
            <Link href={otherHref("/sign-in")}>{switchLabel}</Link>
          </Button>
        ) : (
          <Button variant="link" size="touch" type="button" onClick={onSwitch}>
            {switchLabel}
          </Button>
        )}
      </p>
      {children}
    </>
  );

  return page ? (
    <AccessSheet title={title} guidance={guidance}>
      {fields}
    </AccessSheet>
  ) : (
    <div className="grid gap-4 bg-card p-4 text-card-foreground">{fields}</div>
  );
}
