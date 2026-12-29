"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useVoiceCheck } from "../../../lib/first-words-client";

interface Recognition {
  processLocally: boolean;
  lang: string;
  onstart(): void;
  onresult(event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }): void;
  onend(): void;
  onerror(event: { error: string }): void;
  start(): void;
  abort(): void;
}

interface LocalRecognition {
  new (): Recognition;
  available?(options: { langs: string[]; processLocally: true }): Promise<string>;
}

function localSpeech() {
  const { SpeechRecognition } = window as Window & { SpeechRecognition?: LocalRecognition };
  return SpeechRecognition && "processLocally" in SpeechRecognition.prototype ? SpeechRecognition : null;
}

function appendWords(draft: string, words: string) {
  const separate = draft && !/\s$/.test(draft) && !/^[\s,.!?:;]/.test(words);
  return draft + (separate ? " " : "") + words;
}

const unavailable = "On-device English dictation is unavailable. You can still type.";
const idle = "Dictate one sentence on this device. It will be added to your draft for review.";

export function DeviceDictation({ draft, append }: { draft: string; append(value: string): void }) {
  const check = useVoiceCheck();
  const [supported, support] = useState<boolean>();
  const [message, report] = useState(idle);
  const [active, activate] = useState(false);
  const current = useRef<AbortController | null>(null);
  const cancel = useCallback((message = "Dictation stopped. Your draft is unchanged.") => {
    const turn = current.current;
    if (!turn) return;
    current.current = null;
    turn.abort();
    activate(false);
    report(message);
  }, []);

  const previous = useRef({ draft, check });
  useLayoutEffect(() => {
    if (previous.current.draft !== draft || previous.current.check !== check) cancel();
    previous.current = { draft, check };
    return () => { current.current?.abort(); };
  }, [draft, check, cancel]);

  useEffect(() => {
    support(!!localSpeech());
    const handleEscape = (event: KeyboardEvent) => { if (event.key === "Escape") cancel(); };
    const hide = () => { if (document.hidden) cancel(); };
    const leave = () => cancel();
    document.addEventListener("keydown", handleEscape);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", leave);
    return () => {
      document.removeEventListener("keydown", handleEscape);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", leave);
    };
  }, [cancel]);

  async function dictate() {
    if (current.current) return cancel();
    const Speech = localSpeech();
    if (!Speech) return support(false);
    const turn = new AbortController();
    current.current = turn;
    activate(true);
    report("Checking voice access…");
    try {
      const allowed = await check();
      if (turn.signal.aborted) return;
      if (!allowed) return cancel("Voice access is unavailable. You can still type.");
      // Never install a language pack or fall back to remote recognition.
      if (Speech.available) {
        const state = await Speech.available({ langs: ["en-US"], processLocally: true });
        if (turn.signal.aborted) return;
        if (state !== "available") return cancel(unavailable);
      }
      const mic = new Speech();
      mic.processLocally = true;
      if (!mic.processLocally) return cancel(unavailable);
      mic.lang = "en-US";
      const timeout = window.setTimeout(() => cancel("Dictation timed out. Try again or type."), 30000);
      turn.signal.addEventListener("abort", () => {
        window.clearTimeout(timeout);
        try { mic.abort(); } catch { /* Already stopped by the browser. */ }
      }, { once: true });
      report("Waiting for the microphone…");
      mic.onstart = () => { if (!turn.signal.aborted) report("Listening on this device…"); };
      mic.onresult = ({ results }) => {
        if (turn.signal.aborted) return;
        const parts = Array.from(results).filter(r => r.isFinal).map(r => r[0].transcript);
        if (!parts.some(part => part.trim())) return;
        cancel("Added to your draft. Review before sending.");
        append(parts.reduce(appendWords, draft));
      };
      mic.onend = () => { if (!turn.signal.aborted) cancel("No speech detected. Try again or type."); };
      mic.onerror = ({ error }) => {
        if (turn.signal.aborted) return;
        if (error === "no-speech") return mic.onend();
        cancel(error === "not-allowed" ? "Microphone permission denied. You can still type." : unavailable);
      };
      mic.start();
    } catch {
      if (!turn.signal.aborted) cancel(unavailable);
    }
  }

  if (supported === undefined) return null;
  return (
    <section aria-label="Device dictation" style={{ fontSize: "max(18px, var(--coach-body, 1.125rem))", lineHeight: 1.5 }}>
      {supported && <button type="button" className="text" style={{
        color: "var(--tp-accent)", fontSize: "inherit", textDecoration: "underline", minHeight: 48,
        background: "transparent", border: 0, paddingInline: 0, textUnderlineOffset: "0.24em",
      }} onClick={() => void dictate()}>{active ? "Cancel dictation" : "Dictate a sentence"}</button>}
      <output style={{ display: "block", fontSize: "inherit" }}>{supported ? message : unavailable}</output>
    </section>
  );
}
