"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { emergencyAnswer } from "@/lib/ai/dose";

type Actions = { close?: () => void; clear?: () => void; typing?: boolean; children?: ReactNode };

export function Help({ close, clear, typing, children }: Actions) {
  const phone = useRef<HTMLAnchorElement>(null);
  const focus = !!close && !typing;
  // Don't steal the caret from an editable field or move focus through old replies.
  useEffect(() => {
    if (focus) phone.current?.focus();
  }, [focus]);
  const contents = (
    <>
      {close ? <h2>Help is available</h2> : <h3>Help is available</h3>}
      <p>
        If you are in danger or thinking of hurting yourself, contact your local emergency number
        now. Reach out to someone you trust. In Israel, call <a ref={phone} href="tel:101">101</a> for
        an emergency or <a href="tel:1201">1201</a> for emotional support.
      </p>
      {children}
      {clear && <button className="tp-btn" type="button" onClick={clear}>Clear text</button>}
    </>
  );
  return (
    <section role="alert" onKeyDown={(e) => {
      if (close && e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    }}>
      {close && clear ? (
        <details open onToggle={(event) => { if (!event.currentTarget.open) close(); }}>
          <summary>Close</summary>
          {contents}
        </details>
      ) : (
        <>
          {contents}
          {close && <button className="tp-btn" type="button" onClick={close}>Close</button>}
        </>
      )}
    </section>
  );
}

export function ReplyHelp({ text, quoted }: { text?: string | null; quoted?: boolean }) {
  return emergencyAnswer(text, quoted) ? <Help /> : null;
}
