"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { emergencyAnswer, phoneLine } from "@/lib/ai/crisis";

const target = { minWidth: 44, minHeight: 44 };
const phoneStyle = { ...target, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "1.25rem", textDecoration: "underline" };

/** A model reply can follow a fixed line. Only the fixed line gets links. */
export function AnswerText({ text }: { text?: string | null }) {
  return text?.split(/(\n)/).map((line, row) => {
    if (!phoneLine(line)) return line;
    return line.split(/\b(101|1201)\b/g).map((part, index) => index % 2
      ? <a key={row + "-" + index} href={`tel:${part}`} style={phoneStyle}>{part}</a>
      : part);
  });
}

type Actions = { close?: () => void; clear?: () => void; typing?: boolean; children?: ReactNode };

export function Help({ close, clear, typing, children }: Actions) {
  const phone = useRef<HTMLAnchorElement>(null);
  const focus = !!close && !typing;
  // Don't steal the caret from an editable field or move focus through old replies.
  useEffect(() => {
    if (focus) phone.current?.focus();
  }, [focus]);
  return (
    <section role="alert" onKeyDown={(e) => {
      if (close && e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    }}>
      {close ? <h2>Help is available</h2> : <h3>Help is available</h3>}
      <p>
        In Israel, call{" "}
        <a ref={phone} href="tel:101" style={phoneStyle}>101</a> for an emergency or{" "}
        <a href="tel:1201" style={phoneStyle}>1201</a> for emotional support.
      </p>
      <p>
        If you are in danger or thinking of hurting yourself, contact your local emergency number
        now. Reach out to someone you trust.
      </p>
      {children}
      {close && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button className="tp-btn" type="button" style={target} onClick={close}>Close</button>
          {clear && <button className="tp-btn" type="button" style={target} onClick={clear}>Clear text</button>}
        </div>
      )}
    </section>
  );
}

export function ReplyHelp({ text, quoted }: { text?: string | null; quoted?: boolean }) {
  return emergencyAnswer(text, quoted) ? <Help /> : null;
}
