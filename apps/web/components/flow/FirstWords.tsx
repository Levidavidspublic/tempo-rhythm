"use client";

import { useContext, useEffect, useState, type ReactNode } from "react";
import { TERMS, VERSION } from "../../lib/first-words";
import { checkNotice, NoticeOwner } from "../../lib/first-words-client";
import { Button } from "./ui";

export function ReturnToNotice() {
  const owner = useContext(NoticeOwner);
  return owner === "" ? <a href="#first-words">Review how AI works</a> : null;
}

export function FirstWords({ owner, children }: { owner: string; children: ReactNode }) {
  const [state, set] = useState<"checking" | "ask" | "saving" | "error" | "open" | "manual">("checking");
  const [review, setReview] = useState(false);
  // Only a preference to stay offline from AI, never authority to send.
  const key = `tempo:manual:${owner}:${VERSION}`;

  useEffect(() => {
    if (state !== "checking") return;
    let active = true;
    void checkNotice(owner).then(
      (yes) => {
        if (!active) return;
        let manual = false;
        try { manual = sessionStorage.getItem(key) === "1"; } catch { /* Ask again. */ }
        if (yes) setReview(false);
        set(yes ? "open" : manual && !review ? "manual" : "ask");
      },
      () => { if (active) set("error"); }
    );
    return () => { active = false; };
  }, [owner, key, state, review]);

  async function manual() {
    // Another tab may already have confirmed while the notice was open.
    set("saving");
    const yes = await checkNotice(owner).catch(() => null);
    if (yes) {
      set("open");
      setReview(false);
      return;
    }
    if (yes === null && state !== "error") {
      set("error");
      return;
    }
    try { sessionStorage.setItem(key, "1"); } catch { /* This visit only. */ }
    set("manual");
    setReview(false);
    history.replaceState(history.state, "", location.pathname + location.search);
  }

  useEffect(() => {
    function navigate() {
      if (location.hash === "#first-words" && (state === "manual" || state === "open")) {
        setReview(true);
        set("checking");
      } else return;
      history.replaceState(history.state, "", location.pathname + location.search);
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [state]);

  async function accept() {
    set("saving");
    if (await checkNotice(owner, true).catch(() => false)) {
      set("open");
      setReview(false);
    } else set("error");
  }

  const inside = state === "open" || state === "manual";
  return (
    <>
      {(inside || review) && (
        <div hidden={!inside}>
          <NoticeOwner.Provider value={state === "open" ? owner : ""}>{children}</NoticeOwner.Provider>
        </div>
      )}
      {!inside && (
        <div className="tf auth" data-tempo-flow="" lang="en" dir="ltr">
          <main style={{ width: "min(100%, 38rem)", fontSize: "1.125rem", lineHeight: 1.5 }}>
            {state === "checking" ? <output>Checking your account…</output> : (
              <>
                <h1>Before you use AI</h1>
                <p>The Coach uses AI. It can be wrong. It is not a doctor or an emergency service.</p>
                <p>What you write to the Coach goes to DeepInfra in the United States, along with the tasks and pages it needs. DeepInfra runs the AI model.</p>
                <p><a href="https://deepinfra.com/terms" target="_blank" rel="noopener noreferrer" className="underline">{TERMS}</a></p>
                <p>If you use your own AI key, your words go to the company that issued it.</p>
                <p>You can write pages, manage tasks and plan your day without AI. If you continue without AI, you can turn it on later in Settings → Privacy.</p>
                <p>Read the <a href="/privacy" className="underline">privacy policy</a>. To delete your account and its contents, go to Settings → Privacy → Delete my account.</p>
                {state === "error" && (
                  <>
                    <p role="alert">We couldn’t confirm your choice.</p>
                    <Button onClick={() => set("checking")}>Try again</Button>
                  </>
                )}
                <Button className="primary" disabled={state === "saving"} disabledReason="Saving your choice" onClick={accept}>
                  {state === "saving" ? "Saving…" : "I understand"}
                </Button>
                {state !== "saving" && (
                  <Button onClick={manual}>{state === "error" ? "Continue to Tempo" : "Continue without AI"}</Button>
                )}
              </>
            )}
          </main>
        </div>
      )}
    </>
  );
}
