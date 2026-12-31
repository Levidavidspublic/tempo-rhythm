"use client";

import { type ReactNode, useEffect, useState } from "react";
import { AGE_STATEMENT } from "@/components/auth/AgeStatement";
import { callAccess } from "@/lib/access/client";
import { Button } from "./ui";
import "./age-question.css";

const typing = "input:not([type=checkbox],[type=radio]), textarea, [contenteditable=true], [role=textbox]";

/**
 * Asks people who were here before sign-up asked. A strip under Today, never over it: the screen above stays whole,
 * with its help lines. Closing it is an answer too, and the question never comes back. When someone starts to write
 * it leaves by itself, for this visit only. If the server cannot be asked, nothing shows.
 */
export function AgeQuestion({ owner, path, children }: { owner: string; path: string; children: ReactNode }) {
  const [state, set] = useState<"quiet" | "ask" | "saving" | "error">("quiet");
  useEffect(() => {
    let active = true;
    void callAccess<{ ask?: boolean }>("age", { id: owner }).then(
      ({ ask }) => { if (active && ask === true && !document.activeElement?.matches(typing)) set("ask"); },
      () => {}
    );
    return () => { active = false; };
  }, [owner]);

  function done() {
    set("quiet");
    // The pressed button is gone. The keyboard goes on at the page.
    document.getElementById("flow-content")?.focus({ preventScroll: true });
  }
  async function confirm() {
    set("saving");
    await callAccess("age_confirm", { id: owner }).then(done, () => set("error"));
  }
  /** Closing always works at once. If it could not be kept, the question comes again another day. */
  function close() {
    done();
    void callAccess("age_close", { id: owner }).catch(() => {});
  }
  useEffect(() => {
    if (state !== "ask" && state !== "error") return;
    const writes = ({ target }: FocusEvent) => {
      if (target instanceof Element && target.matches(typing)) set("quiet");
    };
    document.addEventListener("focusin", writes);
    return () => document.removeEventListener("focusin", writes);
  }, [state]);

  const shown = state !== "quiet" && path === "/today";
  return (
    <div className={shown ? "age-room" : undefined}>
      {children}
      {shown && (
        <section className="age-ask" aria-labelledby="age-ask" lang="en" dir="ltr">
          <p id="age-ask">
            Tempo is made for adults, and you must be at least 13 years old to use it. Can you confirm that?
          </p>
          {state === "error" && <p role="alert">We couldn’t save that. Try again, or go on with your day.</p>}
          <div>
            <Button className="primary" disabled={state === "saving"} disabledReason="Saving your answer" onClick={confirm}>
              {AGE_STATEMENT.replace(/\.$/, "")}
            </Button>
            <Button aria-label="Close this question" onClick={close}>Close</Button>
          </div>
        </section>
      )}
    </div>
  );
}
