"use client";

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { answerWords, type SourceChip } from "@/lib/sources/search";
import { MEDICINE_LINES, medicineWords } from "@/lib/ai/dose";
import { dismissWriting, judgeWriting } from "./WritingContacts";
import { concern, emergencyAnswer, phoneLine } from "@/lib/ai/crisis";

judgeWriting(text => concern(text));

const suffix = "\n" + MEDICINE_LINES;
const originalAnswer = (text: string) => text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;

function MedicineLines() {
  return <span lang="en" dir="ltr" style={{ display: "block", whiteSpace: "pre-line" }}>{MEDICINE_LINES}</span>;
}

const target = { minWidth: 44, minHeight: 44 };
// Above the words around it, whose line boxes can reach into the target.
// Square, also in focus: round corners take no tap.
const phoneStyle = { ...target, position: "relative" as const, borderRadius: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "1.25rem", textDecoration: "underline" };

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
    close: (warning: Warning | null) => {
      if (warning) dismissWriting(JSON.parse(warning.key));
      allow(warning?.hint ? warning.key : undefined);
    },
    reset: () => allow(undefined),
  };
}

// A page editor scrolls inside main. Give the phone sentence a separate
// grid row. Inside a task sheet it must stay within the dialog's focus trap.
function useAlertHost(typing?: boolean) {
  const section = useRef<HTMLElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const node = section.current!;
    if (!typing) return;
    const sheet = node.closest<HTMLElement>('[role="dialog"]');
    const quick = node.closest("form.quick-add");
    const page = (quick ?? node.closest(".capture, .self-plan"))?.closest("main");
    const parent = sheet?.querySelector('textarea[name="description"]') ? sheet : page;
    if (!parent) return;
    setHost(parent);
    const view = window.visualViewport;
    const pane = quick?.closest<HTMLElement>(".content");
    let touching = false;
    const touch = (event: TouchEvent) => { touching = event.touches.length > 0; };
    const fit = (event?: Event) => {
      const height = view?.height ?? innerHeight;
      if (quick) parent.setAttribute("data-quick-help", height < 320 ? "short" : "");
      const bottom = (view?.offsetTop ?? 0) + height;
      const inset = Math.max(0, parent.getBoundingClientRect().bottom - bottom);
      parent.style.setProperty("--help-inset", inset + "px");
      // Quick add replaces the input when a list starts. Never pull the
      // page back to a detached field or follow a manual scroll.
      if (!quick || touching || event?.type === "scroll") return;
      const field = quick.querySelector<HTMLElement>("input:focus, textarea:focus");
      if (pane && field) {
        const bounds = pane.getBoundingClientRect();
        // A horizontal scrollbar takes space inside the project list pane.
        const edge = bounds.top + pane.clientTop + pane.clientHeight;
        const top = Math.max(bounds.top, view?.offsetTop ?? 0);
        const box = field.getBoundingClientRect();
        pane.scrollTop += Math.min(box.top - top - 2, Math.max(0, box.bottom - edge + 2));
      }
    };
    // Moving the alert into the grid changes the available editor height.
    const observer = pane && new ResizeObserver(() => fit());
    pane?.addEventListener("touchstart", touch, { passive: true });
    pane?.addEventListener("touchend", touch);
    pane?.addEventListener("touchcancel", touch);
    quick?.addEventListener("focusin", fit);
    if (pane && observer) observer.observe(pane);
    fit();
    view?.addEventListener("resize", fit);
    view?.addEventListener("scroll", fit);
    return () => {
      observer?.disconnect();
      pane?.removeEventListener("touchstart", touch);
      pane?.removeEventListener("touchend", touch);
      pane?.removeEventListener("touchcancel", touch);
      quick?.removeEventListener("focusin", fit);
      if (quick) parent.removeAttribute("data-quick-help");
      view?.removeEventListener("resize", fit);
      view?.removeEventListener("scroll", fit);
      parent.style.removeProperty("--help-inset");
      setHost(null);
    };
  }, [typing]);
  // The card is never taller than what the keyboard leaves. Its numbers stand
  // first, the rest scrolls.
  useLayoutEffect(() => {
    if (!host) return;
    const node = section.current!;
    const view = window.visualViewport;
    const cap = () => {
      const height = view?.height ?? innerHeight;
      const tall = node.scrollHeight > height;
      node.style.maxHeight = tall ? height + "px" : "";
      node.style.overflowY = tall ? "auto" : "";
    };
    cap();
    view?.addEventListener("resize", cap);
    return () => view?.removeEventListener("resize", cap);
  });
  return { section, host };
}

function PhoneSentence({ phone }: { phone?: React.Ref<HTMLAnchorElement> }) {
  return (
    <p>
      In Israel, call{" "}
      <a ref={phone} href="tel:101" style={phoneStyle}>101</a> for an emergency or{" "}
      <a href="tel:1201" style={phoneStyle}>1201</a> for emotional support.
    </p>
  );
}

function Advice() {
  return (
    <p>
      If you are in danger or thinking of hurting yourself, contact your local emergency number
      now. Reach out to someone you trust.
    </p>
  );
}

export function HelpLines({ phone }: { phone?: React.Ref<HTMLAnchorElement> }) {
  return <><PhoneSentence phone={phone} /><Advice /></>;
}

type Actions = { hint?: string; close?: () => void; clear?: () => void; typing?: boolean; children?: ReactNode };

export function Help({ hint, close, clear, typing, children }: Actions) {
  const phone = useRef<HTMLAnchorElement>(null);
  const focus = !!close && !typing;
  // Don't steal the caret from an editable field or move focus through old replies.
  useEffect(() => {
    if (focus) phone.current?.focus();
  }, [focus]);
  const { section, host } = useAlertHost(typing);
  const title = close ? <h2>Help is available</h2> : <h3>Help is available</h3>;
  const details = (
    <>
      {host && title}
      <Advice />
      {hint && <p dir="auto">{hint}</p>}
      {children}
      {close && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button className="tp-btn" type="button" style={target} onClick={close}>Close</button>
          {clear && <button className="tp-btn" type="button" style={target} onClick={clear}>Clear text</button>}
        </div>
      )}
    </>
  );
  const alert = (
    <section ref={section} className={host ? "writing-phones" : undefined} role="alert" data-writing-help={typing || close ? "" : undefined} onKeyDown={(e) => {
      if (close && e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    }}>
      {!host && title}
      <PhoneSentence phone={phone} />
      {host ? <div>{details}</div> : details}
    </section>
  );
  return host ? createPortal(alert, host) : alert;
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
