"use client";

// The one writing field. Every box in which somebody writes is a WritingInput or a WritingArea, directly or through
// Input, Textarea, Field, Area and CommandInput. An editor that draws its own box puts useWriting on its root.
// The numbers beside the field come from WritingContacts, which stands once in LocaleProvider.
// tests/unit/help-once-screen.test.tsx finds every box in the code, and is red when one goes around this file.
import { type ComponentProps, type Ref, useCallback, useEffect, useRef } from "react";
import { awaitWords, judgeWriting, meantWriting, needHelp, watchWriting } from "./WritingContacts";

let reading: Promise<unknown> | undefined;
let again: ReturnType<typeof setTimeout> | undefined;
let pause = 5000;
/** The word lists come with the first visit to a field, so a page without one stays light. */
function readWords() {
  reading ??= import("@/lib/server/help-scan").then(({ concernIn }) => {
    judgeWriting(concernIn);
    return concernIn;
  }).catch(() => {
    reading = undefined;
    // Words that nobody could read keep the numbers. They are read as soon as the lists come.
    clearTimeout(again);
    again = setTimeout(readWords, pause);
    pause = Math.min(pause * 2, 60_000);
    window.addEventListener("online", readWords, { once: true });
  });
  return reading;
}
function loadWords() {
  awaitWords();
  void readWords();
}

/**
 * Hands over what somebody typed or pasted before a limit cuts it. The browser says it here, whole, and only then
 * shortens it to maxLength. Nothing in it is stored or sent, and nothing about the field changes.
 */
function bind(root: HTMLElement) {
  const before = (event: Event) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    const { data, dataTransfer, inputType } = event as InputEvent;
    const added = data ?? dataTransfer?.getData("text/plain");
    if (!added || !inputType.startsWith("insert")) return;
    const { value, maxLength } = field;
    const whole = meantWriting(field);
    // Number and email boxes do not tell where the caret stands.
    const start = field.selectionStart ?? value.length;
    const end = field.selectionEnd ?? value.length;
    const meant = whole === value ? value.slice(0, start) + added + value.slice(end) : whole + added;
    const room = maxLength < 0 ? Infinity : Math.max(0, maxLength - value.length + end - start);
    if (added.length > room) meantWriting(field, meant, value.slice(0, start) + added.slice(0, room) + value.slice(end));
    // A screen can cut a paste as well, and a box of one row takes no line breaks.
    if (added.length > 1 && inputType !== "insertCompositionText") setTimeout(() => {
      if (field.value.length < meant.length) meantWriting(field, meant);
    });
  };
  root.addEventListener("focusin", loadWords);
  root.addEventListener("beforeinput", before);
  // A field can have the focus before this runs.
  if (document.activeElement === root) loadWords();
  return () => {
    root.removeEventListener("focusin", loadWords);
    root.removeEventListener("beforeinput", before);
  };
}

const isBox = (root: HTMLElement) => /^(?:input|textarea)$/i.test(root.tagName);

/**
 * The ref of a writing box, or of the element around an editor. Words that come into a box without the person, like a
 * draft after a reload, are read too. A page with saved words stays quiet while that is being done. When the lists
 * cannot be loaded, or take long, the numbers come by themselves.
 */
export function useWriting<T extends HTMLElement>(ref?: Ref<T>, value?: unknown) {
  const box = useRef<T>(null);
  useEffect(() => {
    const root = box.current;
    // A box that a screen has emptied holds nothing to read.
    if (!root || value === "") return;
    let gone = false;
    const look = () => {
      const field = isBox(root) ? root : root.querySelector<HTMLElement>("[contenteditable=true]");
      if (!field || field.contains(document.activeElement) || !meantWriting(field).trim()) return;
      const show = (read?: unknown) => {
        clearTimeout(slow);
        if (gone) return;
        if (!read) awaitWords();
        watchWriting(field);
      };
      const slow = setTimeout(show, 3000);
      void readWords().then(show);
    };
    look();
    // An editor puts its text in later, and by itself.
    const editor = isBox(root) ? undefined : new MutationObserver(look);
    editor?.observe(root, { childList: true, subtree: true });
    return () => {
      gone = true;
      editor?.disconnect();
    };
  }, [value]);
  return useCallback((node: T | null) => {
    box.current = node;
    if (!node) return;
    const release = bind(node);
    const clean = typeof ref === "function" ? ref(node) : undefined;
    if (ref && typeof ref === "object") ref.current = node;
    return () => {
      release();
      if (typeof ref === "function") {
        if (typeof clean === "function") clean();
        else ref(null);
      } else if (ref) ref.current = null;
    };
  }, [ref]);
}

export function WritingInput({ ref, ...props }: Omit<ComponentProps<"input">, "key">) {
  return <input {...props} ref={useWriting(ref, props.value)} />;
}

export function WritingArea({ ref, ...props }: Omit<ComponentProps<"textarea">, "key">) {
  return <textarea {...props} ref={useWriting(ref, props.value)} />;
}

/** The browser's own question box. It closes with the answer, so the numbers come up where the person was. */
export function askWords(question: string, start?: string) {
  const said = window.prompt(question, start);
  if (said) {
    loadWords();
    // Without the word lists nobody knows what the words mean, so the numbers come.
    void reading?.then((concern) => { if (!concern || (concern as (text: string) => unknown)(said)) needHelp(); });
  }
  return said;
}
