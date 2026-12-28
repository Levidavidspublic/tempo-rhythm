"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { speechApi } from "../../chat/ReadAloudButton";
import { Button } from "../../flow/ui";
import { useVoiceCheck } from "../../../lib/first-words-client";
import { devicePlan, prepareVoice, voiceModels, voiceTurn, type DevicePlan, type VoiceEngine } from "../../../lib/voice-device";

// Preview uses an installed English system voice only. Never fall through to a network voice.
const previewSpeak: VoiceEngine["speak"] = (text, signal, started) => new Promise((resolve, reject) => {
  const api = speechApi();
  const voice = api?.synth.getVoices?.().find(v => v.localService && /^en(-|$)/i.test(v.lang));
  if (!api || !voice || signal.aborted || window.speechSynthesis.speaking) return reject();
  const line = new api.Utterance(text);
  line.lang = voice.lang;
  line.voice = voice;
  line.onstart = started;
  const cancel = () => {
    api.synth.cancel();
    reject();
  };
  signal.addEventListener("abort", cancel, { once: true });
  line.onend = () => {
    signal.removeEventListener("abort", cancel);
    resolve();
  };
  line.onerror = () => {
    signal.removeEventListener("abort", cancel);
    reject();
  };
  api.synth.speak(line);
});

const prepare = prepareVoice(async () => { /* Model downloads disabled for this build. */ });
const control = {
  fontSize: "inherit", color: "var(--tp-accent)", background: "transparent",
  border: "none", paddingInline: "var(--tp-space-2)", textDecoration: "underline",
  textUnderlineOffset: "0.24em",
};
const sample = "I have ten minutes. Where do I start?";

export function DeviceVoice({ draft, earlier }: { draft: string; earlier: readonly string[] }) {
  const check = useVoiceCheck();
  const [plan, setPlan] = useState<DevicePlan>();
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [reply, setReply] = useState("");
  const active = useRef<AbortController | null>(null);
  const holding = useRef(false);
  const text = draft.trim() ? draft : sample;

  const stop = useCallback(() => {
    holding.current = false;
    active.current?.abort();
    active.current = null;
    setStatus("");
  }, []);

  const previous = useRef(draft);
  useLayoutEffect(() => {
    if (previous.current !== draft) {
      previous.current = draft;
      stop();
      setReply("");
    }
    return () => { active.current?.abort(); };
  }, [draft, stop]);

  useEffect(() => {
    void devicePlan().then(setPlan);
    const handleEscape = (event: KeyboardEvent) => { if (event.key === "Escape") stop(); };
    document.addEventListener("keydown", handleEscape);
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", stop);
    return () => {
      active.current?.abort();
      document.removeEventListener("keydown", handleEscape);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", stop);
    };
  }, [stop]);

  async function run(enable = false) {
    stop();
    if (!plan) return;
    const requested = performance.now();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setStatus("Checking voice access…");
    setReply("");
    try {
      const allowed = await check();
      if (signal.aborted) return;
      if (!allowed) {
        setStatus("Voice is unavailable. You can still type.");
        return;
      }
      await prepare(plan, enable || ready);
      if (signal.aborted) return;
      setReady(true);
      if (enable) return setStatus("");
      setStatus("Playing the example…");
      const setupMs = performance.now() - requested;
      const times = await voiceTurn({
        async hear() { return text; },
        async *think() {
          yield "Let’s start with one small step.";
          await new Promise(resolve => setTimeout(resolve, 320));
          yield "What would you like to finish first?";
        },
        speak: previewSpeak,
      }, signal, earlier, (_, answer) => setReply(answer));
      setStatus(`Preview · first sound in ${Math.round(setupMs + times.firstSoundMs)} ms`);
    } catch {
      if (!signal.aborted) setStatus("Audio unavailable. You can keep reading and typing.");
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  function begin() {
    stop();
    holding.current = true;
    setStatus("Release to play the example.");
  }
  function release() {
    if (holding.current) void run();
  }

  return (
    <section aria-label="Voice preview" style={{
      fontSize: "max(1.125rem, var(--coach-body))", lineHeight: 1.5, maxWidth: "56ch",
      color: "var(--tp-ink)", paddingBlock: "var(--tp-space-3)",
    }}>
      <h2 style={{ color: "var(--tp-accent)", display: "flex", alignItems: "center", gap: "0.4em" }}>
        <svg width="48" height="32" viewBox="0 0 48 32" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M2 17h4M11 12v10m6-16v20m7-23v26m7-19v12m6-9v7m5-3h4" />
        </svg>
        Voice preview
      </h2>
      <p style={{ color: "var(--tp-ink-muted)" }}>Hear an example in your device’s English voice. This preview uses text only. Your microphone stays off and nothing downloads.</p>
      {!ready && plan && <>
        <p>Planned download · {voiceModels.speak.name} about {voiceModels.speak.size}.
          {plan.hear === "webgpu" ? ` ${voiceModels.hear.name} about ${voiceModels.hear.size}.` :
            " Recognition would need Tempo’s server and separate permission."}</p>
        <Button className="text" style={control} onClick={() => void run(true)}>Enable preview</Button>
      </>}
      {ready && <>
        <p dir="auto" style={{ whiteSpace: "pre-wrap", borderInlineStart: "3px solid var(--tp-wave)", paddingInlineStart: "0.8em" }}>{text}</p>
        <div className="coach-row" style={{ fontSize: "inherit" }}>
          <Button className="text" style={{ ...control, touchAction: "none" }}
            onPointerDown={event => {
              if (event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              begin();
            }}
            onPointerUp={release} onPointerCancel={stop}
            onKeyDown={event => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              if (!event.repeat) begin();
            }}
            onKeyUp={event => { if (event.key === " " || event.key === "Enter") release(); }}
            onBlur={() => { if (holding.current) stop(); }}
            onClick={event => { if (event.detail === 0 && !active.current) void run(); }}>
            Hold to talk
          </Button>
          <Button className="text" style={control} onClick={() => void run()}>Hands free</Button>
          <Button className="text" style={control} onClick={stop}>Interrupt</Button>
        </div>
      </>}
      <output style={{ color: "var(--tp-ink-muted)" }}>{status}</output>
      {reply && <p dir="auto">{reply}</p>}
    </section>
  );
}
