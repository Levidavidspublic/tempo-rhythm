"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { AGE_STATEMENT } from "@/components/auth/AgeStatement";
import { callAccess } from "@/lib/access/client";
import { Button } from "./ui";
import "./age-question.css";

const typing = "input:not([type=checkbox],[type=radio]), textarea, [contenteditable=true], [role=textbox]";
type Answer = "age_confirm" | "age_close";

/** An answer that is not saved yet, kept on this device for its own person only. It is tried again at the next visit. */
const place = (owner: string) => "tempo:age-answer:" + owner;
const held = new Map<string, Answer>();
function keptAnswer(owner: string): Answer | null {
  try {
    const kept = localStorage.getItem(place(owner));
    if (kept === "age_confirm" || kept === "age_close") return kept;
  } catch {
    // Without storage this page remembers it.
  }
  return held.get(owner) ?? null;
}
function keep(owner: string, answer: Answer | null) {
  if (answer) held.set(owner, answer);
  else held.delete(owner);
  try {
    if (answer) localStorage.setItem(place(owner), answer);
    else localStorage.removeItem(place(owner));
  } catch {
    // As above.
  }
}

/**
 * Asks people who were here before sign-up asked, on the first screen they use. A strip under the screen, never over
 * it: what is above stays whole, with its help lines. Closing it is an answer too, and the question never comes back.
 * When someone starts to write it leaves by itself, for this visit only. If the server cannot be asked, nothing shows.
 */
export function AgeQuestion({ owner, path, children }: { owner: string; path: string; children: ReactNode }) {
  // wait: there is a question, and somebody writes just now. It comes with the next screen.
  const [state, set] = useState<"quiet" | "wait" | "ask" | "saving" | "error">("quiet");
  const [unsaved, note] = useState(false);
  const strip = useRef<HTMLElement>(null);
  // Each answer has a number. Only the reply to the newest one, on this screen, may change anything.
  const turn = useRef(0);
  // Answered, closed or written past: in this visit it does not come back, whatever arrives later.
  const over = useRef(false);

  function send(answer: Answer) {
    const mine = ++turn.current;
    keep(owner, answer);
    note(false);
    return callAccess(answer, { id: owner }).then(
      () => {
        // A newer answer of this person stays until it has its own reply.
        if (keptAnswer(owner) === answer) keep(owner, null);
        return mine === turn.current ? "saved" : "late";
      },
      () => (mine === turn.current ? "failed" : "late")
    );
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: one look for each person, not one for each drawing
  useEffect(() => {
    let active = true;
    const kept = keptAnswer(owner);
    if (kept) {
      over.current = true;
      set("quiet");
      void send(kept).then((reply) => { if (reply === "failed") note(true); });
    } else if (!over.current)
      void callAccess<{ ask?: boolean }>("age", { id: owner }).then(
        ({ ask }) => {
          if (active && ask === true && !over.current) set(document.activeElement?.matches(typing) ? "wait" : "ask");
        },
        () => {}
      );
    return () => {
      active = false;
      turn.current++;
    };
  }, [owner]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new screen is the moment
  useEffect(() => {
    set((now) => (now === "wait" ? "ask" : now));
    note(false);
  }, [path]);

  /** The pressed button goes away. Only then the keyboard moves on to the page, never from a field or another button. */
  function leave() {
    const inside = strip.current?.contains(document.activeElement);
    over.current = true;
    set("quiet");
    if (inside) document.getElementById("flow-content")?.focus({ preventScroll: true });
  }
  async function confirm() {
    if (state === "saving") return;
    set("saving");
    const reply = await send("age_confirm");
    if (reply === "saved") leave();
    else if (reply === "failed") set("error");
  }
  async function close() {
    // A yes that is on its way, or was not saved yet, stays a yes. This only takes the question away.
    const answer = state === "saving" || state === "error" ? "age_confirm" : "age_close";
    leave();
    if ((await send(answer)) === "failed") note(true);
  }
  useEffect(() => {
    if (state !== "ask" && state !== "error") return;
    const writes = ({ target }: FocusEvent) => {
      if (!(target instanceof Element && target.matches(typing))) return;
      over.current = true;
      set("quiet");
    };
    document.addEventListener("focusin", writes);
    return () => document.removeEventListener("focusin", writes);
  }, [state]);

  const shown = state === "ask" || state === "saving" || state === "error";
  return (
    <div className={shown || unsaved ? "age-room" : undefined}>
      {children}
      {shown ? (
        <section ref={strip} className="age-ask" aria-labelledby="age-ask" lang="en" dir="ltr">
          <p id="age-ask">
            Tempo is made for adults, and you must be at least 13 years old to use it. Can you confirm that?
          </p>
          {state === "error" && (
            <p role="alert">We couldn’t save that. Your answer is kept on this device. Try again, or go on with your day.</p>
          )}
          <div>
            {/* It stays reachable while it saves, so the focus is never lost. */}
            <Button className="primary" aria-disabled={state === "saving"} onClick={confirm}>
              {state === "saving" ? "Saving…" : state === "error" ? "Try again" : AGE_STATEMENT.replace(/\.$/, "")}
            </Button>
            <Button aria-label="Close this question" onClick={close}>Close</Button>
          </div>
        </section>
      ) : (
        unsaved && (
          <output className="age-ask" lang="en" dir="ltr">
            We couldn’t save your answer about your age yet. It is kept on this device, and Tempo tries again next time.
          </output>
        )
      )}
    </div>
  );
}
