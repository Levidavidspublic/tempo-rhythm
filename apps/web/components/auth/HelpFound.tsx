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
 * The last characters that were typed into a field that keeps no letters. In the memory of this page only: they are
 * never stored, sent or logged. A phone keyboard sends the word so far each time, so that part takes its own place.
 */
export function lastTyped() {
  let before = "";
  let word = "";
  return ({ data, inputType }: Typed) => {
    if (inputType === "insertCompositionText") {
      if (!(data ?? "").startsWith(word)) before += word;
      word = data ?? "";
    } else {
      before += word;
      word = "";
      if (inputType.startsWith("delete")) before = before.slice(0, -1);
      else before += data ?? "";
    }
    before = before.slice(-LONGEST);
    return before + word;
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
    readTyped: (event: Event) => {
      if (event instanceof InputEvent && dangerous(typed(event))) find(true);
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
