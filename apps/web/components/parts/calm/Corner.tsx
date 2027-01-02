"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { elapsed, type Timer } from "@/components/flow/Life";
import { Button, useFlow } from "@/components/flow/ui";
import { useVoice } from "@/lib/guide/voice";
import { cue, guides, minutes, type Guide, type Minutes } from "@/lib/parts/calm/pause";
import { channels, mixer, type Mix } from "@/lib/parts/calm/sound";
import { Writing } from "./Writing";
import "./calm.css";

type Voice = Pick<ReturnType<typeof useVoice>, "enabled" | "canSpeak" | "say" | "stop" | "toggle" | "error">;
type Screen = "Guided pause" | "Wind down" | "Sensory plan" | "Sounds" | "Breathing";

function Pause({ voice }: { voice: Voice }) {
  const [guide, choose] = useState<Guide>("Settle");
  const [length, select] = useState<Minutes>(1);
  const [timer, set] = useState<Timer>();
  const [now, tick] = useState(Date.now);
  const { words, left } = cue(guide, length, timer ? elapsed(timer, now) / 1000 : 0);
  const playing = !!timer && timer.pausedAt === null && !!words;
  const { enabled, stop, say } = voice;
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => tick(Date.now()), 250);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => {
    if (playing && enabled && words) void say(words, "");
    return stop;
  }, [playing, enabled, words, say, stop]);

  function toggle() {
    const time = Date.now();
    tick(time);
    if (!timer || !words) {
      set({ startedAt: time, pausedAt: null, pausedMs: 0, label: null, taskId: null });
    } else if (timer.pausedAt === null) {
      set({ ...timer, pausedAt: time });
    } else {
      set({ ...timer, pausedMs: timer.pausedMs + time - timer.pausedAt, pausedAt: null });
    }
  }
  return <>
    {!timer && <>
      <label>What would help?
        <select value={guide} onChange={e => choose(e.target.value as Guide)}>
          {Object.keys(guides).map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <fieldset className="line" aria-label="Minutes">
        {minutes.map(n => <Button key={n} aria-pressed={length === n} onClick={() => select(n)}>{n} min</Button>)}
      </fieldset>
    </>}
    {timer && <p>{guide} · <bdi dir="ltr" role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</bdi></p>}
    <p className="calm-cue" aria-live="polite">{words ?? "Your pause is over. Take your time."}</p>
    <div className="line">
      <Button className="primary" onClick={toggle}>
        {!timer ? "Start pause" : !words ? "Start again" : playing ? "Pause" : "Resume"}
      </Button>
      {timer && <Button onClick={() => set(undefined)}>Finish</Button>}
      {voice.canSpeak && <Button aria-pressed={enabled} onClick={voice.toggle}>Read aloud</Button>}
    </div>
    {(!voice.canSpeak || voice.error) && <output>Voice is unavailable. You can read along here.</output>}
  </>;
}

function helpOpen() {
  return !!document.querySelector('[role="alert"] a[href="tel:101"]');
}

export default function Corner({ children }: { children: ReactNode }) {
  const { uid } = useFlow();
  const voice = useVoice(() => {});
  const [screen, open] = useState<Screen>();
  const [levels, change] = useState<Mix>({ Rain: 35, Leaves: 0, Surf: 0 });
  const audio = useRef<ReturnType<typeof mixer> | null>(null);
  const [playing, play] = useState(false);
  const [error, failed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [help, warn] = useState(false);
  const silence = useCallback(() => {
    audio.current?.stop();
    audio.current = null;
    play(false);
  }, []);
  async function listen() {
    if (helpOpen()) return;
    failed(false);
    try {
      const session = mixer(levels);
      audio.current = session;
      play(true);
      await session.ready;
    } catch {
      silence();
      failed(true);
    }
  }
  useEffect(() => {
    const quiet = () => { silence(); voice.stop(); };
    window.addEventListener("pagehide", quiet);
    return () => {
      window.removeEventListener("pagehide", quiet);
      quiet();
    };
  }, [voice.stop, silence]);
  // Help can also open in the shared coach panel beside this screen.
  useEffect(() => {
    if (!playing && !voice.enabled) return;
    const check = () => {
      if (helpOpen()) {
        silence();
        if (voice.enabled) voice.toggle();
      }
    };
    check();
    const watch = new MutationObserver(check);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [playing, silence, voice.enabled, voice.toggle]);
  function show(next?: Screen) {
    voice.stop();
    open(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  return <section className="calm">
    <h2 tabIndex={-1} ref={heading}>{screen ?? "The calm corner"}</h2>
    {!screen && <>
      <p>Take a moment for yourself. This is not medical treatment.</p>
      <Button className="primary" onClick={() => show("Guided pause")}>Guided pause</Button>
      {(["Wind down", "Sounds", "Sensory plan", "Breathing"] as const).map(name =>
        <Button key={name} onClick={() => show(name)}>{name}</Button>)}
    </>}
    {screen === "Breathing" && children}
    {screen === "Guided pause" && <Pause voice={voice} />}
    {screen === "Sounds" && <>
      {channels.map(name => <label key={name}>{name} · {levels[name]}%
        <input type="range" min="0" max="100" aria-label={name} value={levels[name]} onChange={e => {
          const value = Number(e.target.value);
          change({ ...levels, [name]: value });
          audio.current?.set(name, value);
        }} />
      </label>)}
      {!playing && <Button className="primary" onClick={listen}>Play sounds</Button>}
      {error && <p role="alert">Sound could not start. Try again or keep reading.</p>}
    </>}
    {(screen === "Wind down" || screen === "Sensory plan") &&
      <Writing key={uid + screen} plan={screen === "Sensory plan"} onHelp={active => {
        warn(active);
        if (active) { silence(); voice.stop(); }
      }} />}
    {playing && <Button onClick={silence}>Stop sounds</Button>}
    {screen && !help && <Button className="text" onClick={() => show()}>Back to calm</Button>}
  </section>;
}
