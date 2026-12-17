"use client";

import { createTempoBackend } from "@tempo/utils/src/tempo-backend";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { browserAdapter } from "@/lib/insforge/flow/adapter";
import type { Session } from "@/lib/insforge/flow/contract";
import { Workspace } from "./App";
import { betaRoute } from "./routes";
import { Button, Field, Form, useFlow } from "./ui";
import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./flow.css";

export function Onboarding() {
  const { t, account, uid, client, preferences, lang, refreshAccount } = useFlow();
  return (
    <Form
      label={t("Start my day", "מתחילים")}
      submit={async (data) => {
        await preferences({ locale: data.get("locale") === "he" ? "he" : "en" });
        await client.updateProfile(uid, {
          name: String(data.get("name")).trim(),
          onboardedAt: Date.now(),
        });
        await refreshAccount();
      }}
    >
      <Field
        label={t("What should we call you?", "איך לקרוא לך?")}
        name="name"
        defaultValue={account.profile?.name ?? ""}
        required
        pattern={".*\\S.*"}
      />
      <label>
        {t("Language", "שפה")}
        <select name="locale" defaultValue={lang}>
          <option value="en">English</option>
          <option value="he">עברית</option>
        </select>
      </label>
    </Form>
  );
}

// Public beta pages, including both OTP steps, keep their server-backed entry.
export function FlowEntry({ children }: { children: ReactNode }) {
  const path = usePathname();
  return betaRoute(path) ? <LiveFlow path={path} /> : children;
}

type Approved = Extract<Session, { status: "approved" }>;

export function LiveFlow({ path }: { path: string }) {
  const [live, setLive] = useState(() => browserAdapter(createTempoBackend));
  const [session, setSession] = useState<Approved>();
  const retry = () => setLive(browserAdapter(createTempoBackend));
  const [checking, setChecking] = useState(true);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { lang } = useLocale();
  const he = lang === "he";

  useEffect(() => {
    if (leaving) return;
    let epoch = 0;
    async function check() {
      const token = ++epoch;
      setChecking(true);
      setFailed(false);
      try {
        const next = await live.restore();
        if (token !== epoch) return;
        if (next.status === "approved") setSession(next);
        else {
          setSession(undefined);
          location.replace("/sign-in");
        }
      } catch {
        if (token !== epoch) return;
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
        <Button onClick={leaving ? leave : retry}>{he ? "ניסיון נוסף" : "Retry"}</Button>
        {!leaving && <a href="/sign-in">{he ? "כניסה" : "Sign in"}</a>}
      </main>
    );
  if (!session || leaving) return <output>{he ? "רק רגע…" : "One moment…"}</output>;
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
