"use client";

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { answerWords, type SourceChip } from "@/lib/sources/search";
import { MEDICINE_LINES, medicineWords } from "@/lib/ai/dose";
import { dismissWriting, judgeWriting } from "./WritingContacts";
import { emergencyLine, phoneLine } from "@/lib/ai/crisis";
import { findDanger } from "@/lib/ai/help-scan";
import { Advice, HelpLines, LinkedLine, PhoneSentence, specificHelp, target } from "./HelpLines";

export { HelpLines };

judgeWriting(text => findDanger(text)?.risk);

const suffix = "\n" + MEDICINE_LINES;
const originalAnswer = (text: string) => text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;

function MedicineLines({ repeat = false }: { repeat?: boolean }) {
  return <span lang="en" dir="ltr" style={{ display: "block", whiteSpace: "pre-line" }}><LinkedLine line={MEDICINE_LINES} repeat={repeat} /></span>;
}

/** A model reply can follow a fixed line. Only the fixed line gets links. */
export function AnswerText({ text, sources }: { text?: string | null; sources?: readonly SourceChip[] }) {
  if (text === MEDICINE_LINES) return <MedicineLines />;
  return text && originalAnswer(text).split(/(\n)/).map((line, row) => {
    if (!phoneLine(line)) return sources?.length ? answerWords(line, sources) : line;
    return <LinkedLine key={row} line={line} />;
  });
}

export type Warning = { key: string; line?: string; hint?: string };

/** A dismissal belongs to one draft. An emergency always blocks another send. */
export function useHelpGate(also?: (text: string) => boolean, coachReply = false) {
  const [allowed, allow] = useState<string>();
  // A screen draws more often than its words change, and a long text takes time to read.
  const last = useRef<{ of: string; risks: ReturnType<typeof findDanger>[] }>(undefined);
  function read(text: string, earlier: readonly string[] = [], other?: string): Warning | null {
    const key = JSON.stringify([text, other]);
    const of = key + JSON.stringify(earlier.slice(-3));
    if (last.current?.of !== of) last.current = { of, risks: [findDanger(text, earlier, !coachReply),
      ...(other ? [findDanger(other, [], !coachReply), findDanger(other + "\n" + text, [], !coachReply)] : [])] };
    const parts = last.current.risks;
    const clear = parts.find(part => part?.risk === "clear");
    if (clear) return { key, line: clear.line };
    if (!(parts.some(part => part?.risk === "maybe") || also?.(text)) || allowed === key) return null;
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

/** Screens whose writing field shares a small window with the phone row. */
const writing = "form.quick-add, form.look-add, .self-plan, .page-coach, .guide, .beside, .brief-words, [data-help-first], [data-component=RoomComposer], " +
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
      // What is left of the page above the keyboard or the bar. The advice may take what the field does not need.
      parent.style.setProperty("--help-room", Math.max(0, Math.min(bottom, parent.getBoundingClientRect().bottom) - parent.getBoundingClientRect().top) + "px");
      if (guide) {
        parent.style.setProperty("--help-top", (view?.offsetTop ?? 0) + "px");
        parent.style.setProperty("--help-height", height + "px");
      }
      // How much of the page lies above what can be seen.
      if (pane) parent.style.setProperty("--help-over", Math.max(0, (view?.offsetTop ?? 0) - pane.getBoundingClientRect().top) + "px");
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
    // Moving the alert into the grid changes the available editor height. So does the row that the numbers beside a
    // field can take from the page. A page that was away and is attached again had no height meanwhile, so it is
    // measured anew, also where there is no pane.
    const observer = new ResizeObserver(() => fit());
    observer.observe(parent);
    pane?.addEventListener("touchstart", touch, { passive: true });
    pane?.addEventListener("touchend", touch);
    pane?.addEventListener("touchcancel", touch);
    quick?.addEventListener("focusin", fit);
    if (pane) observer.observe(pane);
    fit();
    view?.addEventListener("resize", fit);
    view?.addEventListener("scroll", fit);
    return () => {
      observer.disconnect();
      pane?.removeEventListener("touchstart", touch);
      pane?.removeEventListener("touchend", touch);
      pane?.removeEventListener("touchcancel", touch);
      quick?.removeEventListener("focusin", fit);
      if (quick) parent.removeAttribute("data-quick-help");
      view?.removeEventListener("resize", fit);
      view?.removeEventListener("scroll", fit);
      for (const name of ["--help-inset", "--help-top", "--help-height", "--help-room", "--help-over"]) parent.style.removeProperty(name);
      setHost(null);
    };
  }, [typing, closable]);
  // The card is never taller than what the keyboard leaves. Its numbers stand first and the rest scrolls below them, at
  // least as high as its largest button. Where that does not fit, the card scrolls as a whole.
  useLayoutEffect(() => {
    if (!host) return;
    const node = section.current!;
    const details = node.lastElementChild as HTMLElement;
    const view = window.visualViewport;
    const cap = () => {
      const start = view?.offsetTop ?? 0;
      const frame = host.getBoundingClientRect();
      const head = host.querySelector(":scope > .topbar")?.getBoundingClientRect().bottom ??
        frame.top + parseFloat(getComputedStyle(host).paddingTop);
      const room = Math.floor(Math.min(start + (view?.height ?? innerHeight), frame.bottom) - Math.max(start, head));
      const button = Math.max(44, ...Array.from(details.querySelectorAll("button"), el => el.offsetHeight));
      const { paddingTop, paddingBottom, rowGap } = getComputedStyle(node);
      const around = [paddingTop, paddingBottom, rowGap].reduce((sum, size) => sum + (parseFloat(size) || 0), 0);
      const whole = (node.firstElementChild as HTMLElement).offsetHeight + button + around > room;
      node.style.maxHeight = Math.max(0, room) + "px";
      node.style.overflowY = whole ? "auto" : "hidden";
      Object.assign(details.style, whole ? { flexShrink: "0", minHeight: "", maxHeight: "none", overflowY: "visible" }
        : { flexShrink: "1", minHeight: Math.min(button, details.scrollHeight) + "px", maxHeight: "", overflowY: "" });
    };
    cap();
    const observer = new ResizeObserver(cap);
    observer.observe(host);
    view?.addEventListener("resize", cap);
    view?.addEventListener("scroll", cap);
    return () => {
      observer.disconnect();
      view?.removeEventListener("resize", cap);
      view?.removeEventListener("scroll", cap);
    };
  });
  return { section, host };
}

/** `folded`: the person closed the advice. Both numbers keep their row while the words stand there. */
type Actions = { line?: string | null; folded?: boolean; hint?: string; close?: () => void; clear?: () => void; typing?: boolean; children?: ReactNode };

export function Help({ line, folded, hint, close, clear, typing: writing, children }: Actions) {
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
      {!specificHelp(line) && <Advice />}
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
    <section ref={section} className={host ? "writing-phones" : undefined} role={folded ? "group" : "alert"} aria-label={folded ? "Help is available" : undefined} data-writing-help={typing || close ? "" : undefined} onKeyDown={(e) => {
      if (close && !folded && e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    }}>
      {!host && !folded && title}
      <PhoneSentence phone={phone} line={line} />
      {!folded && (host ? <div>{details}</div> : details)}
    </section>
  );
  return host ? createPortal(alert, host) : alert;
}

export function ReplyHelp({ text, quoted }: { text?: string | null; quoted?: boolean }) {
  if (!text || text === MEDICINE_LINES) return null;
  const original = originalAnswer(text);
  const urgent = emergencyLine(original, quoted);
  const medicine = text !== original || medicineWords(original) !== original;
  if (!urgent && !medicine) return null;
  return <>
    {urgent && <Help line={urgent} />}
    {medicine && <MedicineLines repeat={original.split("\n").some(phoneLine)} />}
  </>;
}
