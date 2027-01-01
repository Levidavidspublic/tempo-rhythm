"use client";

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { answerWords, type SourceChip } from "@/lib/sources/search";
import { MEDICINE_LINES, medicineWords } from "@/lib/ai/dose";
import { emergencyAnswer, phoneLine } from "@/lib/ai/crisis";
import { findDanger } from "@/lib/ai/help-scan";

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
export function useHelpGate(also?: (text: string) => boolean) {
  const [allowed, allow] = useState<string>();
  // A screen draws more often than its words change, and a long text takes time to read.
  const last = useRef<{ of: string; risks: (string | undefined)[] }>(undefined);
  function read(text: string, earlier: readonly string[] = [], other?: string): Warning | null {
    const key = JSON.stringify([text, other]);
    const of = key + JSON.stringify(earlier.slice(-3));
    if (last.current?.of !== of) last.current = { of, risks: [findDanger(text, earlier),
      ...(other ? [findDanger(other), findDanger(other + "\n" + text)] : [])].map((danger) => danger?.risk) };
    const parts = last.current.risks;
    if (parts.includes("clear")) return { key };
    if (!(parts.includes("maybe") || also?.(text)) || allowed === key) return null;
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

/** Screens whose writing field shares a small window with the phone row. */
const writing = "form.quick-add, .self-plan, .page-coach, .guide, .beside, [data-help-first], [data-component=RoomComposer], " +
  ":is([data-screen=search], [data-screen=marketplace], [data-screen=command]) #flow-content";
/** These scroll as one sheet, with the row over their end. */
const sheets = "[data-help-sheet]";

// A page editor scrolls inside main. Give the phone sentence a separate
// grid row. Inside a task sheet or the welcome guide it must stay within the
// dialog's focus trap.
function useAlertHost(typing?: boolean, closable?: boolean) {
  const section = useRef<HTMLElement>(null);
  /** Where the alert was written. In its own row it no longer stands there. */
  const place = useRef<Element | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    place.current ??= section.current!.parentElement;
    const node = place.current!;
    const guide = node.closest<HTMLElement>(sheets);
    const quick = guide ?? node.closest<HTMLElement>(writing);
    // A pressed button moves the focus to the row, but the row stays where it was.
    if (!typing && !(closable && quick)) return;
    const sheet = node.closest<HTMLElement>('[role="dialog"]');
    const page = (quick ?? node.closest(".capture"))?.closest("main");
    const parent = guide ?? (sheet?.querySelector('textarea[name="description"]') ? sheet : page);
    if (!parent) return;
    setHost(parent);
    const view = window.visualViewport;
    const pane = guide ?? quick?.closest<HTMLElement>(".content");
    let touching = false;
    const touch = (event: TouchEvent) => { touching = event.touches.length > 0; };
    const fit = (event?: Event) => {
      const height = view?.height ?? innerHeight;
      if (quick) parent.setAttribute("data-quick-help", height < 320 ? "short" : "");
      const bottom = (view?.offsetTop ?? 0) + height;
      // A sheet moves above the keyboard by itself.
      const inset = guide ? 0 : Math.max(0, parent.getBoundingClientRect().bottom - bottom);
      parent.style.setProperty("--help-inset", inset + "px");
      if (guide) {
        parent.style.setProperty("--help-top", (view?.offsetTop ?? 0) + "px");
        parent.style.setProperty("--help-height", height + "px");
      }
      // Quick add replaces the input when a list starts. Never pull the
      // page back to a detached field or follow a manual scroll.
      if (!quick || touching || event?.type === "scroll") return;
      const field = quick.querySelector<HTMLElement>("input:focus, textarea:focus");
      if (pane && field) {
        const bounds = pane.getBoundingClientRect();
        // A horizontal scrollbar takes space inside the project list pane.
        // In the welcome guide the row lies over the end of the sheet.
        const row = section.current!.getBoundingClientRect();
        const edge = Math.min(bounds.top + pane.clientTop + pane.clientHeight, guide ? row.top : Number.POSITIVE_INFINITY);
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
      for (const name of ["--help-inset", "--help-top", "--help-height"]) parent.style.removeProperty(name);
      setHost(null);
    };
  }, [typing, closable]);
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

/** `folded`: the person closed the advice. Both numbers keep their row while the words stand there. */
type Actions = { folded?: boolean; hint?: string; close?: () => void; clear?: () => void; typing?: boolean; children?: ReactNode };

export function Help({ folded, hint, close, clear, typing: writing, children }: Actions) {
  const typing = writing || folded;
  const phone = useRef<HTMLAnchorElement>(null);
  const focus = !!close && !typing;
  const { section, host } = useAlertHost(typing, !!close);
  // Don't steal the caret from an editable field or move focus through old replies.
  useEffect(() => {
    // The row replaces the first alert, so the link is looked up where it stands now.
    if (focus) (host?.querySelector<HTMLElement>(":scope > .writing-phones a") ?? phone.current)?.focus();
  }, [focus, host]);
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
    <section ref={section} className={host ? "writing-phones" : undefined} role={folded ? "group" : "alert"} aria-label={folded ? "Help is available" : undefined} onKeyDown={(e) => {
      if (close && !folded && e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    }}>
      {!host && !folded && title}
      <PhoneSentence phone={phone} />
      {!folded && (host ? <div>{details}</div> : details)}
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
