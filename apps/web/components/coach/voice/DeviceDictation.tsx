"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useVoiceCheck } from "../../../lib/first-words-client";

interface Recognition {
  processLocally: boolean;
  lang: string;
  onstart(): void;
  onresult(event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }): void;
  onend(): void;
  onerror(event: { error: string }): void;
  start(): void;
  stop(): void;
  abort(): void;
}

interface LocalRecognition {
  new (): Recognition;
  install?(options: { langs: string[]; processLocally: true }): Promise<boolean>;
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
  const statusId = useId();
  const check = useVoiceCheck();
  const [supported, support] = useState<boolean>();
  const [message, report] = useState(idle);
  const [pack, setPack] = useState<"offer" | "installing" | null>(null);
  const [active, activate] = useState(false);
  const current = useRef<AbortController | null>(null);
  const cancel = useCallback((message = "Dictation stopped. Your draft is unchanged.") => {
    const turn = current.current;
    if (!turn) return;
    current.current = null;
    turn.abort();
    setPack(state => state === "installing" ? null : state);
    activate(false);
    report(message);
  }, []);

  const previous = useRef({ draft, check });
  useLayoutEffect(() => {
    if (previous.current.draft !== draft || previous.current.check !== check) {
      setPack(null);
      cancel();
    }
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
    setPack(null);
    activate(true);
    report("Checking voice access…");
    try {
      const allowed = await check();
      if (turn.signal.aborted) return;
      if (!allowed) return cancel("Voice access is unavailable. You can still type.");
      // A download requires a separate click. Never use remote recognition.
      if (Speech.available) {
        report("Checking on-device English…");
        const state = await Speech.available({ langs: ["en-US"], processLocally: true });
        if (turn.signal.aborted) return;
        if (state === "downloadable") {
          if (Speech.install) setPack("offer");
          return cancel("On-device dictation needs the English (US) speech recognition pack. You can still type.");
        }
        if (state === "downloading") return cancel("English is still downloading on this device. Try again later or type.");
        if (state !== "available") return cancel(unavailable);
      }
      const mic = new Speech();
      mic.processLocally = true;
      if (!mic.processLocally) return cancel(unavailable);
      mic.lang = "en-US";
      const abortMic = () => {
        try { mic.abort(); } catch { /* Already stopped by the browser. */ }
      };
      turn.signal.addEventListener("abort", abortMic, { once: true });
      report("Waiting for the microphone…");
      mic.onstart = () => {
        if (turn.signal.aborted) return;
        report("Listening on this device…");
        const timeout = window.setTimeout(() => {
          if (turn.signal.aborted) return;
          report("Finishing dictation…");
          try { mic.stop(); } catch { /* Already ending. Wait for the final result. */ }
        }, 30000);
        turn.signal.addEventListener("abort", () => window.clearTimeout(timeout), { once: true });
      };
      mic.onresult = ({ results }) => {
        if (turn.signal.aborted) return;
        const parts = Array.from(results).filter(r => r.isFinal).map(r => r[0].transcript);
        if (!parts.some(part => part.trim())) return;
        turn.signal.removeEventListener("abort", abortMic);
        cancel("Added to your draft. Review before sending.");
        append(parts.reduce(appendWords, draft));
      };
      mic.onend = () => { if (!turn.signal.aborted) cancel("No speech detected. Try again or type."); };
      mic.onerror = ({ error }) => {
        if (turn.signal.aborted) return;
        if (error === "no-speech") return mic.onend();
        if (error === "audio-capture") return cancel("No microphone is available. Check your device or type.");
        if (error === "service-not-allowed") return cancel("On-device dictation is blocked. You can still type.");
        cancel(error === "not-allowed" ? "Microphone permission denied. You can still type." : unavailable);
      };
      mic.start();
    } catch {
      if (!turn.signal.aborted) cancel(unavailable);
    }
  }

  async function installPack() {
    const Speech = localSpeech();
    if (!Speech?.install || current.current) return;
    const turn = new AbortController();
    current.current = turn;
    setPack("installing");
    report("Installing English (US)…");
    const failed = "The English (US) speech recognition pack could not be installed. Try again or type.";
    try {
      const installed = await Speech.install({ langs: ["en-US"], processLocally: true });
      if (!turn.signal.aborted) cancel(installed ? "English (US) installed. Select Dictate a sentence to start." : failed);
    } catch {
      if (!turn.signal.aborted) cancel(failed);
    }
  }

  if (supported === undefined) return null;
  return (
    <section aria-label="Device dictation" style={{ fontSize: "max(18px, var(--coach-body, 1.125rem))", lineHeight: 1.5, paddingBlockEnd: "0.75em" }}>
      {supported && <button disabled={pack === "installing"} type="button" aria-describedby={statusId} className="text" style={{
        color: "var(--tp-accent)", fontSize: "inherit", textDecoration: "underline", minHeight: 48,
        background: "transparent", border: 0, paddingInline: 0, textUnderlineOffset: "0.24em",
      }} onClick={() => void dictate()}>{active ? "Cancel dictation" : "Dictate a sentence"}</button>}
      {pack === "offer" && <button type="button" className="tp-btn" aria-describedby={statusId}
        style={{ fontSize: "inherit", minHeight: 48 }} onClick={() => void installPack()}>
        Download and install English (US)
      </button>}
      <output id={statusId} aria-atomic="true" style={{ display: "block", fontSize: "inherit" }}>{supported ? message : unavailable}</output>
    </section>
  );
}
