"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Help } from "../../coach-crisis/Help";
import { decide, type Estimate } from "../../../lib/parts/router/decision";

const en = {
  question: "Are you in danger right now?",
  yes: "Yes or not sure",
  no: "No, back to my message",
  edit: "Edit my message",
  waiting: "Checking what help to show…",
  undo: "Change my answer",
};
const he = {
  question: "יש סכנה כרגע?",
  yes: "כן או לא בטוח",
  no: "לא, חזרה להודעה שלי",
  edit: "עריכת ההודעה שלי",
  waiting: "בודקים איזו עזרה להציג…",
  undo: "שינוי התשובה שלי",
};

type Phase = "idle" | "checking" | "ask" | "yes" | "help" | "closed" | "safe";

// Called after useHelpGate. State contains only a phase and a cancellation handle.
// The host still owns the draft, history, access check and the actual send.
export function useSorter(
  input: string,
  turns: readonly unknown[],
  chatId: string | null,
  blocked: boolean,
  estimate?: Estimate,
) {
  const [phase, show] = useState<Phase>("idle");
  const pending = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    show("idle");
  }
  // Keep the draft in the host. A new commit revokes the preceding check
  // whenever its input, conversation or access changes.
  const scope = useRef<(draft: string, history: readonly unknown[], id: string | null, model?: Estimate) => boolean>(() => false);
  useLayoutEffect(() => {
    scope.current = (draft, history, id, model) =>
      !blocked && draft === input && history === turns && id === chatId && model === estimate;
    show("idle");
    return () => {
      scope.current = () => false;
      pending.current?.abort();
      pending.current = null;
    };
  }, [input, turns, chatId, blocked, estimate]);

  useLayoutEffect(() => {
    if (phase === "ask") title.current?.focus();
  }, [phase]);

  async function check(earlier: readonly string[], send: () => void) {
    const current = () => scope.current(input, turns, chatId, estimate);
    if (!input.trim() || !current() || pending.current) return;
    if (phase === "safe") {
      show("idle");
      send();
      return;
    }
    if (phase !== "idle" && phase !== "closed") return;
    const job = new AbortController();
    pending.current = job;
    show("checking");
    // The host blocks check while gate.read has a warning. A remaining
    // "maybe" here was therefore dismissed for this exact input.
    const retry = phase === "closed" ? "help-closed" : "gate-passed";
    const result = await decide(input.trim(), earlier, estimate, job.signal, undefined, retry)
      .catch(() => "ask" as const);
    if (job.signal.aborted || !current()) return;
    pending.current = null;
    if (result === "coach") {
      show("idle");
      send();
    } else show(result);
  }

  const rtl = /[א-ת]/.test(input);
  const words = rtl ? he : en;
  const button = { minHeight: 48, fontSize: "max(18px, 1.125rem)", whiteSpace: "normal" } as const;
  const panel = blocked || phase === "idle" || phase === "closed" || phase === "safe" ? null : (
    <div data-component="Sorter" style={{
      width: "100%", maxWidth: "38rem", marginInline: "auto", padding: "1rem", overflowWrap: "anywhere",
      fontSize: "max(18px, 1.125rem)", lineHeight: 1.55, color: "var(--tp-ink)",
      borderInlineStart: "4px solid var(--tp-accent)",
    }}>
      {phase === "checking" ? (
        <div lang={rtl ? "he" : "en"} dir={rtl ? "rtl" : "ltr"}>
          <output>{words.waiting}</output>
          <button type="button" className="tp-btn" style={button} onClick={cancel}>{words.edit}</button>
        </div>
      ) : phase === "ask" ? (
        <>
          <div lang={rtl ? "he" : "en"} dir={rtl ? "rtl" : "ltr"}>
            <h2 tabIndex={-1} ref={title} style={{ marginBlockEnd: 20 }}>{words.question}</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBlockEnd: 24 }}>
              <button type="button" className="tp-btn tp-btn--primary primary" style={{ ...button, background: "var(--tp-accent)", color: "var(--tp-on-accent)" }} onClick={() => show("yes")}>{words.yes}</button>
              <button type="button" className="tp-btn" style={button} onClick={() => show("safe")}>{words.no}</button>
            </div>
          </div>
          <div lang="en" dir="ltr"><Help /></div>
        </>
      ) : (
        <div lang="en" dir="ltr">
          <Help close={() => show("closed")}>
            {phase === "yes" && (
              <button type="button" lang={rtl ? "he" : "en"} className="tp-btn" style={button} onClick={() => show("ask")}>
                {words.undo}
              </button>
            )}
          </Help>
        </div>
      )}
    </div>
  );
  return { check, panel };
}
