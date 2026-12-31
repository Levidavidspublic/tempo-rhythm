"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnswerText, ReplyHelp } from "../../coach-crisis/Help";
import { emergencyAnswer } from "../../../lib/ai/crisis";
import { speechApi } from "../../chat/ReadAloudButton";
import { Button } from "../../flow/ui";
import { useVoiceCheck } from "../../../lib/first-words-client";
import { createPortal } from "react-dom";
import { cast, Chooser, useGuideSlot, type Pose } from "./Portrait";
import { pocketStub } from "../../../lib/voice-stubs";
import { devicePlan, prepareVoice, voiceTurn, type DevicePlan, type VoiceEngine } from "../../../lib/voice-device";

// Preview uses an installed English system voice only. Never fall through to a network voice.
const speakLine: VoiceEngine["speak"] = (text, signal, started) => new Promise((resolve, reject) => {
  const api = speechApi();
  const voice = api?.synth.getVoices?.().find(v => v.localService && /^en(-|$)/i.test(v.lang));
  if (!api || !voice || signal.aborted || window.speechSynthesis.speaking) return reject();
  const line = new api.Utterance(text);
  line.lang = voice.lang;
  line.voice = voice;
  // Some devices grant access but never deliver an utterance event.
  const timeout = window.setTimeout(cancel, 30000);
  function cleanup() {
    window.clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
    line.onstart = null;
    line.onend = null;
    line.onerror = null;
  }
  function cancel() {
    cleanup();
    reject();
    api?.synth.cancel();
  }
  line.onstart = started;
  line.onend = () => { cleanup(); resolve(); };
  line.onerror = () => { cleanup(); reject(); };
  signal.addEventListener("abort", cancel, { once: true });
  try { api.synth.speak(line); } catch { cleanup(); reject(); }
});

// Keep the full reply intact for safety checks and display. Give each spoken
// sentence its own watchdog, bounding even a long list without punctuation.
const previewSpeak: VoiceEngine["speak"] = async (text, signal, started) => {
  const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
  for (const { segment } of sentences.segment(text)) {
    const words = segment.match(/\S+/g) ?? [];
    for (let i = 0; i < words.length; i += 30) {
      await speakLine(words.slice(i, i + 30).join(" "), signal, started);
    }
  }
};

const prepare = prepareVoice(async () => { /* Model downloads disabled for this build. */ });
const control = {
  fontSize: "inherit", color: "var(--tp-accent)", background: "transparent",
  border: "none", paddingInline: "var(--tp-space-2)", textDecoration: "underline",
  textUnderlineOffset: "0.24em",
};

function focusControl(node: HTMLElement | null) {
  node?.focus();
}

// Pocket sends its PCM to the supplied node. The same signal drives the
// portrait and the speakers. The offline build offers a labelled tone test.
type Pocket = (preset: string, audio: AudioContext, output: AnalyserNode) => VoiceEngine["speak"];
const testTone: Pocket = (_, audio, output) => pocketStub(audio, output, async () => {});

export function DeviceVoice({ draft, earlier, ask, pocket }: {
  draft: string;
  earlier: readonly string[];
  pocket?: Pocket;
  ask: (signal: AbortSignal) => Promise<string | undefined>;
}) {
  const check = useVoiceCheck();
  const [plan, setPlan] = useState<DevicePlan>();
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [reply, setReply] = useState("");
  const preview = useRef<HTMLElement>(null);
  const host = useGuideSlot(preview, ready);
  const slot = emergencyAnswer(reply) ? null : host;
  const [name, choose] = useState("");
  const [pose, setPose] = useState<Pose>("Idle");
  const [monitor, setMonitor] = useState<AnalyserNode>();
  const guide = slot && cast.find(g => g.name === name);
  const answer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (emergencyAnswer(reply)) answer.current?.scrollIntoView({ block: "start" });
  }, [reply]);
  const stopSample = useRef<(() => void) | null>(null);
  const active = useRef<AbortController | null>(null);
  const holding = useRef(false);
  const text = draft.trim();

  const stop = useCallback(() => {
    stopSample.current?.();
    holding.current = false;
    active.current?.abort();
    active.current = null;
    setStatus("");
    setPose("Idle");
    setMonitor(undefined);
  }, []);

  useLayoutEffect(() => {
    if (!host && name) {
      stop();
      choose("");
    }
  }, [host, name, stop]);

  const previous = useRef({ draft, check });
  useLayoutEffect(() => {
    if (previous.current.draft !== draft || previous.current.check !== check) {
      if (previous.current.check !== check) setReady(false);
      previous.current = { draft, check };
      stop();
      setReply("");
    }
    return () => { active.current?.abort(); };
  }, [draft, check, stop]);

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

  async function run(enable = false, output = pocket) {
    stop();
    if (!plan) return;
    const requested = performance.now();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    let audio: AudioContext | undefined;
    const close = () => {
      if (audio && audio.state !== "closed") void audio.close();
      audio = undefined;
    };
    signal.addEventListener("abort", close, { once: true });
    setPose("Thinking");
    setStatus("Checking voice access…");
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
      if (!text && output !== testTone) return setStatus("Type or dictate a message first.");
      setReply("");
      setStatus(output === testTone ? "Playing a test tone…" : "Waiting for Coach…");
      let play = previewSpeak;
      if (guide && output) {
        audio = new AudioContext();
        await audio.resume();
        signal.throwIfAborted();
        const node = audio.createAnalyser();
        node.fftSize = 512;
        node.connect(audio.destination);
        setMonitor(node);
        play = output(guide.voice, audio, node);
      }
      const setupMs = performance.now() - requested;
      const times = await voiceTurn({
        async hear() { return output === testTone ? "Test tone" : text; },
        async *think(_words, _setting, turn) {
          const answer = output === testTone ? "Test tone" : await ask(turn);
          turn.throwIfAborted();
          if (answer) yield answer;
        },
        async speak(sentence, turn, started) {
          await play(sentence, turn, () => {
            if (turn.aborted) return;
            started();
            setPose("Speaking");
          });
        },
      }, signal, earlier, (_, text) => { if (text) setReply(text); });
      setStatus(output === testTone
        ? "Tone test complete · simulated audio"
        : `Preview · browser reported speech start in ${Math.round(setupMs + times.firstSoundMs)} ms`);
    } catch {
      if (!signal.aborted) setStatus("Audio unavailable. You can keep reading and typing.");
    } finally {
      signal.removeEventListener("abort", close);
      close();
      if (active.current === controller) {
        active.current = null;
        setMonitor(undefined);
        setPose("Idle");
      }
    }
  }

  function begin() {
    stop();
    holding.current = true;
    setPose("Listening");
    setStatus("Release to play the reply and send your draft to Coach.");
  }
  function release() {
    if (holding.current) void run();
  }

  return (
    <section ref={preview} aria-label="Voice preview" style={{
      fontSize: "max(18px, var(--coach-body, 1.125rem))", lineHeight: 1.5, maxWidth: "56ch",
      color: "var(--tp-ink)", paddingBlock: "var(--tp-space-3)",
    }}>
      {slot && createPortal(
        <Chooser name={name} select={value => { stop(); choose(value); }}
          state={pose} monitor={monitor} stopPlayback={stop} stopSample={stopSample} />, slot,
      )}
      <h2 tabIndex={-1} ref={focusControl} style={{ color: "var(--tp-accent)", display: "flex", alignItems: "center", gap: "0.4em" }}>
        <svg width="48" height="32" viewBox="0 0 48 32" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M2 17h4M11 12v10m6-16v20m7-23v26m7-19v12m6-9v7m5-3h4" />
        </svg>
        Voice preview
      </h2>
      <p style={{ color: "var(--tp-ink-muted)" }}>Both playback buttons send your draft to Coach. Your device reads the reply in English. Your microphone stays off.</p>
      {!ready && plan && <>
        {plan.hear !== "webgpu" && <p>Speech recognition would need Tempo’s server and separate permission.</p>}
        <Button className="text" style={control} onClick={() => void run(true)}>Enable preview</Button>
      </>}
      {ready && <>
        <p dir="auto" style={{ whiteSpace: "pre-wrap", borderInlineStart: "3px solid var(--tp-wave)", paddingInlineStart: "0.8em" }}>{text}</p>
        <div className="coach-row" style={{ fontSize: "inherit" }}>
          <Button ref={focusControl} className="text" style={{ ...control, touchAction: "none" }}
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
          {guide && !pocket && <Button className="text" style={control}
            onClick={() => void run(false, testTone)}>Test mouth movement with a tone</Button>}
          <Button className="text" style={control} onClick={stop}>Interrupt</Button>
        </div>
      </>}
      <output aria-atomic="true" style={{ color: "var(--tp-ink-muted)" }}>{status}</output>
      {reply && <div ref={answer}>
        <p dir="auto"><AnswerText text={reply} /></p>
        <ReplyHelp text={reply} />
      </div>}
    </section>
  );
}
