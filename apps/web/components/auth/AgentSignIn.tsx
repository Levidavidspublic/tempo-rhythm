"use client";

import { type FormEvent, useState } from "react";
import { signInAgent } from "@/app/sign-in/insforge-actions";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AccessSheet } from "./AccessSheet";

const words = {
  invalid: "That email and password don't open an agent account.",
  limited: "That was a lot of tries in a short time. Wait 15 minutes, then try again.",
  unavailable: "We couldn't sign in right now. Try again in a moment.",
} as const;

/** For the agent test account only. People sign in with the emailed code. */
export function AgentSignIn({ disabled, onBack }: { disabled: boolean; onBack: () => void }) {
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

  return (
    <AccessSheet
      title="Agent account"
      guidance="Only for a test account that was given a password."
    >
      {problem && (
        <p id="agent-error" role="alert">
          {words[problem]}
        </p>
      )}
      <form className="grid gap-4" onSubmit={submit}>
        <div className="grid gap-2">
          <Label htmlFor="agent-email">Agent email</Label>
          <Input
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
        <div className="grid gap-2">
          <Label htmlFor="agent-password">Password</Label>
          <Input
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
        <Button type="submit" size="touch" disabled={off}>
          {busy ? "Signing in…" : "Sign in with password"}
        </Button>
      </form>
      <Button type="button" variant="link" size="touch" disabled={busy} onClick={onBack}>
        Sign in with a code
      </Button>
    </AccessSheet>
  );
}
