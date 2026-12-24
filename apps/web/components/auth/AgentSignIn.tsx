"use client";

import { type FormEvent, useState } from "react";
import { signInAgent } from "@/app/sign-in/insforge-actions";

const words = {
  invalid: "That email and password don't open an agent account.",
  limited: "That was a lot of tries in a short time. Wait 15 minutes, then try again.",
  unavailable: "We couldn't sign in right now. Try again in a moment.",
} as const;

/** For the agent test account only. People sign in with the emailed code above. */
export function AgentSignIn({ disabled = false }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<keyof typeof words | null>(null);
  const off = disabled || busy;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (off) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem(null);
    const { status } = await signInAgent(form.get("agent-email"), form.get("agent-password")).catch(
      () => ({ status: "unavailable" as const })
    );
    if (status === "signed-in") {
      window.location.replace("/today");
      return;
    }
    setBusy(false);
    setProblem(status);
  }

  if (!open)
    return (
      <button
        type="button"
        className="tp-btn tp-btn--secondary"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Sign in as an agent
      </button>
    );
  return (
    <section className="tp-auth-card" aria-labelledby="agent-title">
      <div>
        <h2 className="tp-label" id="agent-title">
          Agent account
        </h2>
        <p className="tp-auth-card__lede">Only for a test account that was given a password.</p>
      </div>
      {problem && (
        <p className="tp-notice" data-tone="danger" id="agent-error" role="alert">
          {words[problem]}
        </p>
      )}
      <form className="tp-form" onSubmit={submit}>
        <div className="tp-field">
          <label className="tp-label" htmlFor="agent-email">
            Agent email
          </label>
          <input
            className="tp-input"
            id="agent-email"
            name="agent-email"
            type="email"
            dir="ltr"
            autoComplete="username"
            required={true}
            readOnly={off}
            aria-describedby={problem ? "agent-error" : undefined}
          />
        </div>
        <div className="tp-field">
          <label className="tp-label" htmlFor="agent-password">
            Password
          </label>
          <input
            className="tp-input"
            id="agent-password"
            name="agent-password"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            maxLength={200}
            required={true}
            readOnly={off}
            aria-describedby={problem ? "agent-error" : undefined}
          />
        </div>
        <button type="submit" className="tp-btn tp-btn--primary tp-btn--block" disabled={off}>
          {busy ? "Signing in…" : "Sign in with password"}
        </button>
      </form>
    </section>
  );
}
