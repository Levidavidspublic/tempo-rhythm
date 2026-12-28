"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { answerWords, type SourceChip } from "@/lib/sources/search";
import { MEDICINE_LINES, medicineWords } from "@/lib/ai/dose";
import { concern, emergencyAnswer, phoneLine } from "@/lib/ai/crisis";

const suffix = "\n" + MEDICINE_LINES;
const originalAnswer = (text: string) => text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;

function MedicineLines() {
  return <span lang="en" dir="ltr" style={{ display: "block", whiteSpace: "pre-line" }}>{MEDICINE_LINES}</span>;
}

const target = { minWidth: 44, minHeight: 44 };
const phoneStyle = { ...target, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "1.25rem", textDecoration: "underline" };

/** A model reply can follow a fixed line. Only the fixed line gets links. */
export function AnswerText({ text, sources }: { text?: string | null; sources?: readonly SourceChip[] }) {
  if (text === MEDICINE_LINES) return <MedicineLines />;
  return text && originalAnswer(text).split(/(\n)/).map((line, row) => {
    if (!phoneLine(line)) return sources?.length ? answerWords(line, sources) : line;
    return line.split(/\b(101|1201)\b/g).map((part, index) => index % 2
      ? <a key={row + "-" + index} href={`tel:${part}`} style={phoneStyle}>{part}</a>
      : part);
  });
}

export type Warning = { key: string; hint?: string };

/** A dismissal belongs to one draft. An emergency always blocks another send. */
export function useHelpGate() {
  const [allowed, allow] = useState<string>();
  function read(text: string, earlier: readonly string[] = [], other?: string): Warning | null {
    const parts = [concern(text, earlier)];
    if (other) parts.push(concern(other), concern(other + "\n" + text));
    const key = JSON.stringify([text, other]);
    if (parts.includes("clear")) return { key };
    if (!parts.includes("maybe") || allowed === key) return null;
    const hint = /[א-ת]/.test(key)
      ? "אם מדובר במשהו אחר, אפשר לסגור וללחוץ שוב."
      : "If this is about something else, close this and press again.";
    return { key, hint };
  }
  return {
    read,
    close: (warning: Warning | null) => allow(warning?.hint ? warning.key : undefined),
    reset: () => allow(undefined),
  };
}

type Actions = { hint?: string; close?: () => void; clear?: () => void; typing?: boolean; children?: ReactNode };

export function Help({ hint, close, clear, typing, children }: Actions) {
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
      {hint && <p dir="auto">{hint}</p>}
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
  if (!text || text === MEDICINE_LINES) return null;
  const original = originalAnswer(text);
  const urgent = emergencyAnswer(original, quoted);
  const medicine = text !== original || medicineWords(original) !== original;
  if (!urgent && !medicine) return null;
  return <>
    {urgent && <Help />}
    {medicine && <MedicineLines />}
  </>;
}
