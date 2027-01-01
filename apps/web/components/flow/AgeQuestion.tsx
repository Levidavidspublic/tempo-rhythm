"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { AGE_STATEMENT } from "@/components/auth/AgeStatement";
import { callAccess } from "@/lib/access/client";
import { until } from "@/lib/self/client";
import { Button } from "./ui";
import "./age-question.css";

const typing = "input:not([type=checkbox],[type=radio]), textarea, [contenteditable=true], [role=textbox]";
type Answer = "age_confirm" | "age_close";

/** An answer that is not saved yet, kept on this device for its own person only, if the browser lets us. */
const place = (owner: string) => "tempo:age-answer:" + owner;
/** Only what the browser did not keep. This page alone knows it. */
const held = new Map<string, Answer>();
function keptAnswer(owner: string): Answer | null {
  const own = held.get(owner);
  if (own) return own;
  try {
    const kept = localStorage.getItem(place(owner));
    if (kept === "age_confirm" || kept === "age_close") return kept;
  } catch {
    // Then only this page can know of one.
  }
  return null;
}
function keep(owner: string, answer: Answer) {
  held.set(owner, answer);
  try {
    localStorage.setItem(place(owner), answer);
    if (localStorage.getItem(place(owner)) === answer) held.delete(owner);
  } catch {
    // It stays in this page.
  }
}
function forget(owner: string) {
  held.delete(owner);
  try {
    localStorage.removeItem(place(owner));
  } catch {
    // It is sent once more on the next visit, which changes nothing.
  }
}

/** After this long without a reply the answer counts as not saved, so that nobody waits for ever. */
const PATIENCE = 20_000;
/** The one answer of each person that is on its way from this page. It goes on while the page is covered. */
const sending = new Map<string, Promise<boolean>>();
/**
 * Brings the kept answer to the server, one tab after the other. True when nothing is left to save. Another tab may
 * have saved it by the time it is our turn, or kept a yes. So what is kept then is sent, not what was pressed here.
 */
function deliver(owner: string): Promise<boolean> {
  const now = sending.get(owner);
  if (now) return now;
  const signal = AbortSignal.timeout(PATIENCE);
  const work = async () => {
    for (let answer = keptAnswer(owner); answer; ) {
      await callAccess(answer, { id: owner }, until(signal));
      // A yes that came after a no is sent as well.
      const now = keptAnswer(owner);
      if (now === answer) forget(owner);
      answer = now === answer ? null : now;
    }
    return true;
  };
  const inTurn = async () => (navigator.locks ? await navigator.locks.request(place(owner), { signal }, work) : await work());
  const turn = inTurn()
    .catch(() => false)
    .finally(() => sending.delete(owner));
  sending.set(owner, turn);
  return turn;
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
  // The answer is neither saved nor kept in this browser. Only this page knows it.
  const [loose, setLoose] = useState(false);
  const strip = useRef<HTMLElement & HTMLDivElement>(null);
  // Answered, closed or written past: in this visit it does not come back, whatever arrives later.
  const over = useRef(false);
  // An answer was sent from this screen. What comes of it belongs to that one tap, also when the page was covered meanwhile.
  const answered = useRef(false);
  const shownOn = useRef(path);
  const [retrying, retry] = useState(false);

  async function send(answer?: Answer) {
    answered.current = true;
    // A yes that is still to be saved is never turned into a no.
    if (answer && !(answer === "age_close" && keptAnswer(owner) === "age_confirm")) keep(owner, answer);
    setLoose(held.has(owner));
    const saved = await deliver(owner);
    setLoose(held.has(owner));
    return saved;
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: one look for each person, not one for each drawing
  useEffect(() => {
    if (answered.current) return;
    let active = true;
    if (keptAnswer(owner)) {
      over.current = true;
      set("quiet");
      void send().then((saved) => note(!saved));
    } else if (!over.current)
      void callAccess<{ ask?: boolean }>("age", { id: owner }).then(
        ({ ask }) => {
          if (active && ask === true && !over.current) set(document.activeElement?.matches(typing) ? "wait" : "ask");
        },
        () => {}
      );
    return () => {
      active = false;
    };
  }, [owner]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new screen is the moment, and a page that comes back is none
  useEffect(() => {
    if (shownOn.current === path) return;
    shownOn.current = path;
    set((now) => (now === "wait" ? "ask" : now));
    if (!loose) note(false);
  }, [path]);
  /** The pressed button goes away. Only then the keyboard moves on to the page, never from a field or another button. */
  function leave() {
    const inside = strip.current?.contains(document.activeElement);
    over.current = true;
    set("quiet");
    note(false);
    if (inside) document.getElementById("flow-content")?.focus({ preventScroll: true });
  }
  // Another tab saved the answer that failed here. Then nothing is left to say or to try, also after a pause.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `leave` only reads what never changes
  useEffect(() => {
    if (state !== "error" && !unsaved) return;
    const settled = () => {
      if (!keptAnswer(owner) && !sending.has(owner)) leave();
    };
    settled();
    window.addEventListener("storage", settled);
    return () => window.removeEventListener("storage", settled);
  }, [owner, state, unsaved]);

  async function confirm() {
    if (state === "saving") return;
    set("saving");
    const saved = await send("age_confirm");
    if (over.current) note(!saved);
    else if (saved) leave();
    else set("error");
  }
  async function close() {
    leave();
    // A yes that is on its way, or was not saved, stays that yes. Closing sends nothing a second time.
    if (state === "error") note(true);
    else if (state === "ask") note(!(await send("age_close")));
  }
  async function again() {
    if (retrying) return;
    retry(true);
    const saved = await send();
    retry(false);
    if (saved) leave();
  }
  useEffect(() => {
    if (!loose) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [loose]);
  useEffect(() => {
    if (state !== "ask" && state !== "error") return;
    const writes = ({ target }: FocusEvent) => {
      if (!(target instanceof Element && target.matches(typing))) return;
      over.current = true;
      set("quiet");
      // What could not be saved is still said, with its button.
      if (state === "error") note(true);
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
            <p role="alert">
              We couldn’t save that.{" "}
              {loose
                ? "Your answer is not kept on this device either. Try again before you leave this page."
                : "Your answer is kept on this device. Try again, or go on with your day."}
            </p>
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
          <div ref={strip} className="age-ask" lang="en" dir="ltr">
            <output>
              We couldn’t save your answer about your age.{" "}
              {loose
                ? "It is not kept on this device either. Try again before you leave this page."
                : "It is kept on this device, and Tempo tries again next time."}
            </output>
            <Button aria-disabled={retrying} onClick={again}>{retrying ? "Saving…" : "Try again"}</Button>
          </div>
        )
      )}
    </div>
  );
}
