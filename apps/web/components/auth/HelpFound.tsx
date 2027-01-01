"use client";

import { useRef, useState } from "react";
import { concern } from "@/lib/ai/crisis";
import { HelpNow } from "./HelpNow";

const LONGEST = 200;

/** The app's own check, at once and on this device. Digits beside a word do not hide it. */
export function dangerous(text: string): boolean {
  if (!/\p{L}/u.test(text)) return false;
  return concern(text) !== null || concern(text.replace(/\d+/g, " ")) !== null;
}

type Typed = Pick<InputEvent, "data" | "inputType">;
/**
 * The last characters that were typed or pasted into a field that keeps no letters. In the memory of this page only:
 * they are never stored, sent or logged. A phone keyboard sends the word so far each time, longer or shorter, so that
 * part takes its own place. What comes in is given back whole, so a long paste is read before it is cut.
 */
export function lastTyped() {
  let before = "";
  let word = "";
  return ({ data, inputType }: Typed) => {
    const text = data ?? "";
    if (inputType === "insertCompositionText") {
      if (!text.startsWith(word) && !word.startsWith(text)) before += word;
      before = before.slice(-LONGEST);
      word = text;
      return before + word;
    }
    before = (before + word).slice(1 - LONGEST);
    word = "";
    if (inputType === "deleteWordBackward") before = before.replace(/\S+\s*$/, "");
    else if (/^delete.*Backward$/.test(inputType)) before = before.slice(0, -1);
    else before += text;
    return before;
  };
}

/** `read` looks at raw text before anything is cut or refused. What it finds stays found while the form is open. */
export function useHelpFound() {
  const [found, find] = useState(false);
  const [typed] = useState(lastTyped);
  const reader = useRef({
    read: (text: string) => {
      if (dangerous(text)) find(true);
    },
    /** The same look at what came in just now, together with what came before it. */
    readTyped: (event: Typed) => {
      if (dangerous(typed(event))) find(true);
    },
  });
  return { ...reader.current, help: found ? <HelpFound /> : null };
}

function HelpFound() {
  return (
    <section role="alert">
      <h2>Help is available</h2>
      <HelpNow />
    </section>
  );
}
