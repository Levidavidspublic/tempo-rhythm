"use client";

import { useRef, useState } from "react";
import { findDanger } from "@/lib/ai/help-scan";
import { PhoneSentence } from "../coach-crisis/HelpLines";
import { HelpNow } from "./HelpNow";

const LONGEST = 200;

/** The app's own check, at once and on this device. Digits beside a word do not hide it. */
function readDanger(text: string) {
  if (!/\p{L}/u.test(text)) return null;
  return findDanger(text) ?? (/\d/.test(text) ? findDanger(text.replace(/\d+/g, " ")) : null);
}

export function dangerous(text: string): boolean {
  return !!readDanger(text);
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
  const [found, find] = useState<string>();
  const check = (text: string) => {
    const danger = readDanger(text);
    if (danger) find(danger.line ?? "");
  };
  const [typed] = useState(lastTyped);
  const reader = useRef({
    read: check,
    readTyped: (event: Event) => {
      if (event instanceof InputEvent) check(typed(event));
    },
  });
  return { ...reader.current, help: found !== undefined ? <HelpFound line={found} /> : null };
}

function HelpFound({ line }: { line: string }) {
  return (
    <section role="alert">
      <h2>Help is available</h2>
      {line ? <PhoneSentence line={line} /> : <HelpNow />}
    </section>
  );
}
