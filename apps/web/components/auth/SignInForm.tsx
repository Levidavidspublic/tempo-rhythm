"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import Link from "next/link";
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";
import type React from "react";
import { useRef, useState } from "react";
import { requestInsforgeOtp, verifyInsforgeOtp } from "@/app/sign-in/insforge-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TpIcon } from "@/components/tempo/TpIcon";
import { AccessSheet, SignInCard } from "./AccessSheet";
import { AgeStatement } from "./AgeStatement";
import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useHelpFound } from "./HelpFound";
import { HelpNow } from "./HelpNow";
import { AgentSignIn } from "./AgentSignIn";
import { forgetTick, rememberTick, tickedBefore } from "@/lib/access/age-tick";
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

/** `stated`: the person said that they are at least 13. The server asks for it before a code can make an account. */
type PendingInsforgeOtp = Readonly<{ email: string; nextPath: string; stated: boolean }>;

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

export async function requestInsforgeCode(email: string, stated: boolean): Promise<string | null> {
  let status: Awaited<ReturnType<typeof requestInsforgeOtp>>["status"];
  try {
    ({ status } = await requestInsforgeOtp(email, stated));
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
  navigate: (href: string) => void,
  stated = false
): Promise<string | null> {
  if (!clearPendingInsforgeOtp()) return OTP_VERIFY_IN_PROGRESS;
  const attempt = latestInsforgeSignInAttempt;
  const email = normalizeSignInEmail(rawEmail);
  if (!email) return "Enter a valid email address.";

  const error = await requestInsforgeCode(email, stated);
  if (attempt !== latestInsforgeSignInAttempt) return "Request a new code to continue.";
  if (error) return error;

  const destination = getPostAuthDestination(nextPath);
  pendingInsforgeOtp = { email, nextPath: destination, stated };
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
    ({ status } = await verifyInsforgeOtp(challenge.email, code, challenge.stated));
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
  // A new key for each flow, so no answer goes along from one to the other.
  if (DATA_BACKEND === "insforge") return <InsforgeSignInForm key={props.flow} {...props} />;
  return props.flow === "sign-up" ? <SignUpClosed {...props} /> : <ConvexSignInForm {...props} />;
}

/** The older backend cannot keep the age statement on its server, so it makes no new accounts from here. */
function SignUpClosed({ variant, nextPath, onSwitch }: SignInFormProps) {
  const words = "New accounts can’t be made on this site. If you have an account, you can sign in.";
  const signIn =
    variant === "page" ? (
      <Button size="touch" asChild>
        <Link href={nextPath ? { pathname: "/sign-in", query: { next: nextPath } } : "/sign-in"}>Sign in</Link>
      </Button>
    ) : (
      <Button size="touch" type="button" onClick={onSwitch}>
        Sign in
      </Button>
    );
  return variant === "page" ? (
    <AccessSheet title="Create your account" guidance={words}>
      {signIn}
    </AccessSheet>
  ) : (
    <div className="grid gap-4 bg-card p-4 text-card-foreground">
      <HelpNow />
      <p>{words}</p>
      {signIn}
    </div>
  );
}

function InsforgeSignInForm({ nextPath, ...props }: SignInFormProps) {
  const router = useRouter();
  return (
    <EmailSignInForm
      {...props}
      nextPath={getPostAuthDestination(nextPath)}
      otp={true}
      requestEmail={(email, stated) =>
        startInsforgeSignIn(email, nextPath, (href) => router.push(href), stated)
      }
    />
  );
}

function ConvexSignInForm({ nextPath, ...props }: SignInFormProps) {
  const { signIn } = useAuthActions();
  return (
    <EmailSignInForm
      {...props}
      nextPath={nextPath}
      requestEmail={async (email, stated) =>
        stated ? sendConvexMagicLink(
          signIn,
          email,
          nextPath,
          previewSignInHintForPage(
            typeof document === "undefined" ? null : document.cookie,
            typeof window === "undefined" ? null : window.location.hostname
          )
        ) : "Tick the box about your age first."
      }
    />
  );
}

type EmailSignInFormProps = SignInFormProps & {
  otp?: boolean;
  requestEmail: (email: string, stated: boolean) => Promise<string | null>;
};

const addressOf = (email: string) => email.trim().toLowerCase();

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
  const [stated, setStated] = useState(false);
  const [unstated, setUnstated] = useState(false);
  const fieldId = `${flow}-email`;

  const isSignUp = flow === "sign-up";
  const signUpOpen = useSignUpOpen();
  // The link of the older backend makes an account for an unknown address and cannot tell. So it asks everyone.
  // Where sign-up is closed, a new person has only this form, so it asks everyone too.
  const asksAge = isSignUp || !otp || !signUpOpen;
  // Only where everybody is asked each time they sign in with a code. A new account is always asked anew.
  const remembers = asksAge && otp && !isSignUp;
  const typedAddress = useRef("");
  const { help, read } = useHelpFound();
  const submitLabel = otp ? "Request sign-in code" : "Send magic link";
  const pendingLabel = otp ? "Requesting code…" : "Sending link…";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || isLoading) return;
    if (asksAge && !stated) {
      setUnstated(true);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const requestError = await requestEmail(email, asksAge && stated);
      if (requestError) {
        setError(requestError);
        return;
      }
      // For every address that got this far, so it does not tell which ones have an account.
      if (remembers) void rememberTick(addressOf(email));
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
          // The next address can be another person's, so the form starts as new.
          setMagicLinkSent(false);
          setError("");
          setEmail("");
          setStated(false);
          setUnstated(false);
        }}
      >
        Use a different email
      </Button>
    );
    return page ? (
      <AccessSheet title="Check your email" guidance={message}>
        {reset}
        {children}
      </AccessSheet>
    ) : (
      <div className="grid gap-4 bg-card p-4 text-card-foreground">
        <HelpNow />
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
    onPaste: (event: React.ClipboardEvent<HTMLInputElement>) => read(event.clipboardData.getData("text")),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      read(event.currentTarget.value);
      // The statement belongs to one address. For another one it is asked again.
      const address = addressOf(event.currentTarget.value);
      if (address !== addressOf(email)) {
        setStated(false);
        typedAddress.current = address;
        if (remembers)
          void tickedBefore(address).then((ticked) => {
            if (!ticked || typedAddress.current !== address) return;
            setStated(true);
            setUnstated(false);
          });
      }
      setEmail(event.currentTarget.value);
      if (event.currentTarget.validity.valid) setInvalid(false);
    },
    onInvalid: (event: React.FormEvent<HTMLInputElement>) => {
      event.preventDefault();
      setInvalid(true);
      setUnstated(false);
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

  // A new person meets the statement before a code goes out. Where sign-up is open, sign-in points there instead.
  const statement = asksAge ? (
    <AgeStatement
      goal={isSignUp ? "create an account" : otp ? "get a code" : "get a link"}
      stated={stated}
      missing={unstated}
      disabled={busy}
      onChange={(next) => {
        setStated(next);
        setUnstated(false);
        if (!next && remembers) forgetTick();
      }}
      onMissing={() => setUnstated(true)}
    />
  ) : (
    <p>First time here, also with an invitation? Create your account first.</p>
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
            {help}
            <label className="tp-label" htmlFor={fieldId}>
              Email
            </label>
            <WritingInput className="tp-input" {...emailField} />
            {(invalid || error) && (
              <p className="tp-notice" data-tone="danger" id={`${fieldId}-error`} role="alert">
                {problem}
              </p>
            )}
          </div>
          {statement}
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
          {help}
          <Label htmlFor={fieldId}>Email</Label>
          <Input {...emailField} />
          {(invalid || error) && (
            <p id={`${fieldId}-error`} role="alert">
              {problem}
            </p>
          )}
        </div>
        {statement}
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
    <div className="grid gap-4 bg-card p-4 text-card-foreground">
      <HelpNow />
      {fields}
    </div>
  );
}
