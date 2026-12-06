"use client";

import { useRef, useState } from "react";
import { signOutInsforge } from "@/app/sign-in/insforge-actions";
import { useLocale } from "@/components/providers/LocaleProvider";
import { invalidateInsforgeSession } from "@/lib/insforge/client";

export async function finishProfileSignOut(
  signOut: () => Promise<void>,
  invalidate: () => void,
  navigate: (path: string) => void
) {
  await signOut();
  invalidate();
  navigate("/sign-in");
}

export function InsforgeProfileSignOut() {
  const { lang, t } = useLocale();
  const active = useRef(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function onSignOut() {
    if (active.current) return;
    active.current = true;
    setPending(true);
    setFailed(false);
    try {
      await finishProfileSignOut(signOutInsforge, invalidateInsforgeSession, (path) => window.location.replace(path));
    } catch {
      active.current = false;
      setPending(false);
      setFailed(true);
    }
  }

  return (
    <section>
      {failed && <p role="alert">{lang === "he" ? "ההתנתקות נכשלה. נסו שוב." : "Sign-out did not finish. Try again."}</p>}
      <button className="tp-btn tp-btn--ghost" type="button" disabled={pending} onClick={onSignOut}>
        {pending ? t("approval.signingOut") : t("approval.signOut")}
      </button>
    </section>
  );
}
