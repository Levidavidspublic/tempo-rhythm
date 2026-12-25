"use client";

import { createTempoBackend } from "@tempo/utils/src/tempo-backend";
import { useEffect, useRef, useState } from "react";
import { browserAdapter } from "@/lib/insforge/flow/adapter";
import { SESSION_REQUEST_HEADER } from "@/lib/insforge/session-header";
import { reason, type Session } from "@/lib/insforge/flow/contract";
import { Workspace } from "./App";
import { openDrafts } from "./Pages";
import { Button, Field, Form, useFlow } from "./ui";
import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./flow.css";

export function Onboarding() {
  const { account, uid, client, refreshAccount } = useFlow();
  return (
    <Form
      label="Start my day"
      submit={async (data) => {
        await client.updateProfile(uid, {
          name: String(data.get("name")).trim(),
          onboardedAt: Date.now(),
        });
        await refreshAccount();
      }}
    >
      <Field
        label="What should we call you?"
        name="name"
        defaultValue={account.profile?.name ?? ""}
        required
        pattern={".*\\S.*"}
      />
    </Form>
  );
}

type Approved = Extract<Session, { status: "approved" }>;

// The session reader throws the same error for a proxy refusal and a 5xx.
// Confirm only for draft cleanup. This probe can never grant access.
async function refused(error: unknown) {
  if (["session", "approval", "forbidden"].includes(reason(error))) return true;
  try {
    const response = await fetch("/api/auth/insforge/refresh", {
      method: "POST",
      headers: { [SESSION_REQUEST_HEADER]: "1" },
      mode: "same-origin",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    return response.status === 401 || response.status === 403;
  } catch {
    return false;
  }
}

export function LiveFlow({ path }: { path: string }) {
  const [live, setLive] = useState(() => browserAdapter(createTempoBackend));
  const [session, setSession] = useState<Approved>();
  const owner = useRef<string | null>(null);
  const retry = () => setLive(browserAdapter(createTempoBackend));
  const [checking, setChecking] = useState(true);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (leaving) return;
    let epoch = 0;
    function forgetCoach() {
      const id = owner.current;
      if (!id) return;
      const drafts = openDrafts(id);
      if (drafts.pages.delete(`tempo:coach:live:${id}`)) drafts.flush();
      owner.current = null;
    }
    async function check() {
      const token = ++epoch;
      setChecking(true);
      setFailed(false);
      try {
        const next = await live.restore();
        if (token !== epoch) return;
        if (next.status === "approved") {
          // openDrafts also rejects a different owner on the next mount.
          owner.current = next.account.user.id;
          setSession(next);
        } else {
          forgetCoach();
          setSession(undefined);
          location.replace("/sign-in");
        }
      } catch (error) {
        if (token !== epoch) return;
        const denied = owner.current && await refused(error);
        if (token !== epoch) return;
        if (denied) forgetCoach();
        setSession(undefined);
        setFailed(true);
      } finally {
        if (token === epoch) setChecking(false);
      }
    }
    void check();
    const off = live.subscribe(check);
    function foreground() {
      if (!document.hidden) void check();
    }
    document.addEventListener("visibilitychange", foreground);
    return () => {
      epoch++;
      off?.();
      document.removeEventListener("visibilitychange", foreground);
    };
  }, [live, leaving]);

  function leave() {
    setLeaving(true);
    setSession(undefined);
    setFailed(false);
    void live.signOut().then(
      () => location.replace("/sign-in"),
      () => setFailed(true)
    );
  }

  if (failed)
    return (
      <main className="tp-auth">
        <p role="alert">
          {leaving ? "Sign-out could not be confirmed." : "We couldn’t verify access."}
        </p>
        <Button onClick={leaving ? leave : retry}>Retry</Button>
        {!leaving && <a href="/sign-in">Sign in</a>}
      </main>
    );
  if (!session || leaving) return <output>One moment…</output>;
  return (
    <div hidden={checking}>
      <Workspace
        key={session.account.user.id}
        session={session}
        path={path}
        mock={false}
        exit={leave}
        invalidate={() => {
          setSession(undefined);
          retry();
        }}
      />
    </div>
  );
}
