"use client";
import { useEffect, useRef, useState } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { currentlyReading, maybeAutoRead, stopSpeaking } from "../../chat/ReadAloudButton";
import { example, scenes, type Move, type Scene } from "../../../lib/parts/explainers/scenes";
import { draw, samples } from "../../../lib/parts/explainers/paint";
import { page, video } from "../../../lib/parts/explainers/save";
import { useStill, Widget } from "./Widget";
import "./print.css";

function Picture({ scene, index }: { scene: Scene; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) draw(ref.current, scene, index, 1);
  }, [scene, index]);
  return (
    <canvas ref={ref} width="900" height="540" role="img" aria-label={scene.steps[index].label} />
  );
}

function Lesson({ scene }: { scene: Scene }) {
  const [index, step] = useState(0);
  const [playing, play] = useState(false);
  const [ended, end] = useState(false);
  const [slow, pace] = useState(false);
  const [voice, say] = useState(false);
  const [message, tell] = useState("");
  const [saving, save] = useState(false);
  const job = useRef<AbortController | null>(null);
  const clock = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useStill();
  const cue = scene.steps[index];
  const duration = cue.seconds * (slow ? 1500 : 1000);
  const last = index === scene.steps.length - 1;
  useEffect(() => {
    try {
      pace(localStorage.getItem("tempo.explain.slow") === "yes");
    } catch {}
    function hide() {
      if (document.hidden) {
        play(false);
        job.current?.abort();
      }
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      job.current?.abort();
    };
  }, []);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    if (!playing) {
      draw(el, scene, index, still || !clock.current ? 1 : clock.current);
      return;
    }
    let id = 0;
    let active = true;
    const reading = "explainers-" + scene.move + index;
    const start = performance.now() - clock.current * duration;
    const pending = new AbortController();
    const synth = window.speechSynthesis;
    if (voice) {
      // Keep narration on the device. Share ownership and cancellation with chat.
      const silent = () => {
        if (active) tell("No device voice available. Follow the text below.");
      };
      const narrate = () => {
        if (!active) return;
        const voices = synth?.getVoices().filter(v => v.localService && /^en(-|$)/i.test(v.lang));
        if (voices?.length && window.SpeechSynthesisUtterance) {
          try {
            maybeAutoRead(voice, reading, cue.words, "en", {
              Utterance: window.SpeechSynthesisUtterance,
              synth: {
                getVoices: () => voices,
                cancel: () => synth.cancel(),
                speak(line) {
                  line.rate = slow ? 0.7 : 1;
                  const done = line.onerror;
                  line.onerror = (event) => {
                    done?.call(line, event);
                    silent();
                  };
                  synth.speak(line);
                },
              },
            });
          } catch {
            stopSpeaking();
            silent();
          }
        } else silent();
      };
      if (synth && !synth.getVoices().length) {
        const timeout = setTimeout(() => {
          pending.abort();
          silent();
        }, 1500);
        pending.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
        synth.addEventListener("voiceschanged", () => {
          clearTimeout(timeout);
          narrate();
        }, { once: true, signal: pending.signal });
      } else narrate();
    }
    function tick(now: number) {
      if (!active || !el) return;
      clock.current = Math.min(1, Math.max(0, (now - start) / duration));
      if (!still) draw(el, scene, index, clock.current);
      if (clock.current === 1 && currentlyReading() !== reading) {
        clock.current = 0;
        if (last) {
          play(false);
          end(true);
        } else step(index + 1);
      } else id = requestAnimationFrame(tick);
    }
    draw(el, scene, index, still ? 1 : clock.current);
    id = requestAnimationFrame(tick);
    return () => {
      active = false;
      pending.abort();
      cancelAnimationFrame(id);
      if (currentlyReading() === reading) stopSpeaking();
    };
  }, [cue, duration, scene, index, last, playing, voice, slow, still]);
  function seek(i: number) {
    clock.current = 0;
    play(false);
    end(false);
    step(i);
    tell("");
    if (canvas.current) draw(canvas.current, scene, i, 1);
  }
  async function record() {
    play(false);
    save(true);
    tell("Making a silent video with captions. Keep this page open.");
    const work = new AbortController();
    job.current = work;
    try {
      await video(scene, still === true, work.signal);
      tell(work.signal.aborted ? "Video cancelled." : "Video ready.");
    } catch {
      tell("This browser could not save a video. Try Save page.");
    } finally {
      save(false);
      job.current = null;
    }
  }
  return (
    <div className="ex-grid">
      <div>
        <canvas ref={canvas} width="1200" height="720" role="img" aria-label={cue.label} />
        <div className="ex-controls">
          <button disabled={saving} aria-disabled={!index} onClick={() => index && seek(index - 1)} type="button">
            Back
          </button>
          <button
            className="ex-main"
            disabled={saving}
            onClick={() => {
              if (ended) seek(0);
              play(!playing);
            }}
            type="button"
          >
            {playing ? "Pause" : ended ? "Replay" : "Play"}
          </button>
          <button disabled={saving} aria-disabled={last} onClick={() => !last && seek(index + 1)} type="button">
            Next
          </button>
        </div>
        <div className="ex-options">
          <label>
            <input
              type="checkbox"
              checked={slow}
              onChange={(e) => {
                const on = e.target.checked;
                pace(on);
                try {
                  localStorage.setItem("tempo.explain.slow", on ? "yes" : "no");
                } catch {
                  tell("Speed will reset when you leave.");
                }
              }}
            />{" "}
            Slower
          </label>
          <label>
            <input
              type="checkbox"
              checked={voice}
              onChange={(e) => {
                say(e.target.checked);
                tell("");
              }}
            />{" "}
            Read aloud
          </label>
        </div>
      </div>
      <div>
        <h2>Full text</h2>
        <p className="ex-current" aria-live="polite" aria-atomic="true">
          {index + 1} of 4 · {cue.words}
        </p>
        <ol>
          {scene.steps.map((item, i) => (
            <li key={item.label}>
              <button
                type="button"
                aria-current={i === index ? "step" : undefined}
                disabled={saving}
                onClick={() => seek(i)}
              >
                {still && <Picture scene={scene} index={i} />}
                {item.words}
              </button>
            </li>
          ))}
        </ol>
        <p>
          Source · <a href={scene.url}>{scene.source}</a>
        </p>
        <div className="ex-options">
          <button type="button" onClick={() => page(scene)}>
            Save page
          </button>
          <button type="button" onClick={() => (saving ? job.current?.abort() : record())}>
            {saving ? "Cancel video" : "Save video"}
          </button>
        </div>
        <output>{message}</output>
      </div>
    </div>
  );
}

export default function Player() {
  const [choice, choose] = useState<Move>("split");
  const [previous, remember] = useState<Move>();
  const [widgets, show] = useState(false);
  const [paused, pause] = useState(false);
  const scene = example(choice);
  const gate = useHelpGate();
  if (gate.read([scene.title, ...scene.steps.flatMap((t) => [t.label, t.words])].join("\n")))
    return <Help />;
  return (
    <main className="ex-print">
      <a href="/study">Back to Study</a>
      <header>
        <h1>Small lessons</h1>
        <button type="button" onClick={() => show(!widgets)}>
          {widgets ? "Back to lessons" : "Try widgets"}
        </button>
      </header>
      {widgets ? (
        <>
          <div className="ex-options">
            <h2>Example week</h2>
            <button type="button" onClick={() => pause(!paused)}>
              {paused ? "Start widgets" : "Pause widgets"}
            </button>
          </div>
          <div className="ex-grid">
            {samples.map((data) => (
              <Widget key={data.kind} data={data} paused={paused} />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="ex-options">
            <label>
              Lesson{" "}
              <select
                value={choice}
                onChange={(e) => {
                  remember(choice);
                  choose(e.target.value as Move);
                }}
              >
                {scenes.map((s) => (
                  <option key={s.move} value={s.move}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            {previous && (
              <button
                type="button"
                onClick={() => {
                  choose(previous);
                  remember(undefined);
                }}
              >
                Undo
              </button>
            )}
          </div>
          <Lesson key={choice} scene={scene} />
        </>
      )}
    </main>
  );
}
