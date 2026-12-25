"use client";

import { createTempoBackend } from "@tempo/utils/src/tempo-backend";
import { useEffect, useRef, useState } from "react";
import { browserAdapter } from "@/lib/insforge/flow/adapter";
import type { Session } from "@/lib/insforge/flow/contract";
import { announceGone, isGone, keepTicket, watchGone } from "@/lib/access/gone";
import { Workspace } from "./App";
import { AccountDeleted } from "./DeleteAccount";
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

export function LiveFlow({ path }: { path: string }) {
  const [live, setLive] = useState(() => browserAdapter(createTempoBackend));
  const [session, setSession] = useState<Approved>();
  const retry = () => setLive(browserAdapter(createTempoBackend));
  const [checking, setChecking] = useState(true);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  // Whose tab this is, also while a check runs.
  const owner = useRef<string>(undefined);
  if (session) owner.current = session.account.user.id;
  useEffect(() => watchGone((id) => id === owner.current && setGone(true)), []);

  useEffect(() => {
    if (leaving || gone) return;
    let epoch = 0;
    /** The session is over. When that is because the account is gone, this tab clears up like the one that deleted it. */
    async function wasDeleted(token: number) {
      const id = owner.current;
      if (!id || !(await isGone(id)) || token !== epoch) return false;
      announceGone(id);
      return true;
    }
    async function check() {
      const token = ++epoch;
      setChecking(true);
      setFailed(false);
      try {
        const next = await live.restore();
        if (token !== epoch) return;
        if (next.status === "approved") {
          setSession(next);
          void keepTicket(next.account.user.id);
        } else {
          if (await wasDeleted(token)) return;
          if (token !== epoch) return;
          setSession(undefined);
          location.replace("/sign-in");
        }
      } catch {
        if (token !== epoch || (await wasDeleted(token)) || token !== epoch) return;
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
  }, [live, leaving, gone]);

  function leave() {
    setLeaving(true);
    setSession(undefined);
    setFailed(false);
    void live.signOut().then(
      () => location.replace("/sign-in"),
      () => setFailed(true)
    );
  }

  // Before everything else: a check that fails in the meantime fails because the account is gone.
  if (gone) return <AccountDeleted />;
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
