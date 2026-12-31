"use client";
import { useId, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./portraits.css";
import { compositor, idleMotion } from "./puppet";
export { compositor };
import Aron from "./characters/Aron.json";
import Liora from "./characters/Liora.json";
import Juno from "./characters/Juno.json";

import Tavi from "./characters/Tavi.json";
import Idris from "./characters/Idris.json";
import Nilo from "./characters/Nilo.json";
import Bram from "./characters/Bram.json";
import Emil from "./characters/Emil.json";
import Tamsin from "./characters/Tamsin.json";
import Ayo from "./characters/Ayo.json";
import Marit from "./characters/Marit.json";
import Dalia from "./characters/Dalia.json";

const guides = [
  {
    guide: Aron,
    caption: "X marks it",
    object: "lantern",
    idle: "Best spot? Here. X.",
    card: "I have an opinion on every rock. I marked the good ones with an X. And the bad ones.",
  },
  {
    guide: Liora,
    caption: "Rules first",
    object: "book",
    idle: "May I check the rules first?",
    card: "You are absolutely right — the rules say one dash per page. This is a new page — luckily.",
  },
  {
    guide: Juno,
    caption: "Great question!",
    object: "microphone",
    idle: "Great question! Even the weather report.",
    card: "Great question! Yes, we’re on the air. Would you like me to also announce it?",
  },
  {
    guide: Tavi,
    caption: "Two beats at once",
    object: "drumstick",
    idle: "I can drum and count you in!",
    card: "Two beats, two jacket colours, one happy drummer. Ayo has the same jacket. Give her an hour.",
  },
  {
    guide: Idris,
    caption: "Why? And when?",
    object: "watch",
    idle: "What time is it? On which clock?",
    card: "You asked one question. I have a thousand. Shall we start with the short ones?",
  },
  {
    guide: Nilo,
    caption: "Reads to the end",
    object: "pastry",
    idle: "Page 900. Still waiting for the oven.",
    card: "I read the whole recipe. The last line says to let it rise. How far is the moon?",
  },
  {
    guide: Bram,
    caption: "Free weights",
    object: "apron",
    idle: "Need a lift? No charge.",
    card: "My weights are out in the open. Anyone can take them. I’ll even carry them home for free.",
  },
  {
    guide: Emil,
    caption: "Already done",
    object: "glove",
    idle: "Done! What was the question?",
    card: "Small wheels, fast answer. I finished before you asked. Oh. You asked something else.",
  },
  {
    guide: Tamsin,
    caption: "Seeds for all",
    object: "seed packet",
    idle: "Take a seed. Tell me what grows!",
    card: "I gave everyone the same seeds. Mine grew peas. How did you get a pear tree?",
  },
  {
    guide: Ayo,
    caption: "An hour later",
    object: "circuit board",
    idle: "What Tavi said. Give me an hour.",
    card: "Same two colours. Same jacket. Same answer as Tavi, one hour later — but the Pro version.",
  },
  {
    guide: Marit,
    caption: "Thinks out loud",
    object: "compass",
    idle: "Let me think. First, how deep is deep?",
    card: "One penny for the crossing. I’ll talk you through every deep thought on the way. Halfway there? Lunch.",
  },
  {
    guide: Dalia,
    caption: "Brief as a gust",
    object: "paintbrush",
    idle: "Cold wind. Clean lines.",
    card: "I came from the south of France on a fierce cold wind. Two strokes. Voilà.",
  },
];
export const cast: Guide[] = guides.map(({ guide }) => guide);
type Art = { eyes: number[]; lips: number[]; target: number[] };
export type Guide = typeof Aron;
export const poses = ["Idle", "Listening", "Thinking", "Speaking", "Glad", "Calm"] as const;
export type Pose = (typeof poses)[number];
type Ink = CanvasRenderingContext2D;

function image(name: string, part: "base" | "faces" | "thumb") {
  const img = new Image();
  const css = getComputedStyle(document.documentElement).getPropertyValue(`--portrait-${name}-${part}`);
  const url = css.trim().match(/^url\(["']?([^"')]+)["']?\)$/)?.[1];
  if (!url) return Promise.reject(Error("Missing portrait URL"));
  // Production stylesheets reference the adjacent media directory.
  img.src = url.startsWith("../media/") ? `/_next/static/${url.slice(3)}` : url;
  return img.decode().then(() => img);
}

type Sheet = { base: HTMLImageElement; faces: HTMLImageElement; ink: Ink; key: string };
const sheets = new WeakMap<Ink, Sheet>();
export async function loadPortrait(c: Ink, guide: Guide) {
  const [base, faces] = await Promise.all([image(guide.name, "base"), image(guide.name, "faces")]);
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 768;
  const ink = sheet.getContext("2d");
  if (!ink) throw Error("No 2D context");
  sheets.set(c, { base, faces, ink, key: "" });
}

function feather(ink: Ink) {
  const size = ink.canvas.width;
  ink.save();
  ink.globalCompositeOperation = "destination-in";
  for (const [x, y] of [[size, 0], [0, size]]) {
    const fade = ink.createLinearGradient(0, 0, x, y);
    fade.addColorStop(0, "transparent");
    fade.addColorStop(x ? 0.06 : 0.035, "black");
    fade.addColorStop(x ? 0.94 : 0.87, "black");
    fade.addColorStop(1, "transparent");
    ink.fillStyle = fade;
    ink.fillRect(0, 0, size, size);
  }
  ink.restore();
}

function expression(sheet: Sheet, art: Art, eyes: number, lips: number, opacity: number) {
  const key = [eyes, lips, opacity].join("/");
  if (key === sheet.key) return;
  const { ink, base, faces } = sheet;
  ink.clearRect(0, 0, 768, 768);
  ink.save();
  ink.beginPath();
  ink.roundRect(3, 3, 762, 762, 284);
  ink.clip();
  ink.drawImage(base, 0, 0);
  ink.globalAlpha = opacity;
  function patch([x, y, w, h]: number[], row: number, offset: number) {
    if (row >= 0) ink.drawImage(faces, 0, offset + row * h, w, h, x, y, w, h);
  }
  patch(art.eyes, eyes, 0);
  patch(art.lips, lips, 3 * art.eyes[3]);
  ink.restore();
  feather(ink);
  sheet.key = key;
}

export function draw(
  c: Ink,
  g: Guide,
  state: Pose,
  t: number,
  volume: number,
  blink = false,
  opacity = 1,
  lean = state === "Listening" ? 1 : 0,
) {
  const sheet = sheets.get(c);
  if (!sheet) return;
  const glad = state === "Glad",
    thinking = state === "Thinking";
  const mouth = volume > 0.36 ? 1 : volume > 0.025 ? 0 : -1;
  expression(
    sheet,
    g.art,
    blink ? 0 : glad ? 1 : thinking ? 2 : -1,
    glad ? 2 : thinking ? 3 : state === "Speaking" ? mouth : -1,
    opacity,
  );
  const calm = state === "Calm";
  const drift = calm ? 0 : idleMotion(t * 0.39) * Math.sign(g.idle.sway);
  const breath = calm ? 0 : idleMotion(t * 1.32) * (0.7 + g.idle.breath * 0.2);
  const nod = lean * (1 - Math.cos(t * 2.4)) * 0.5;
  const size = c.canvas.width;
  const scale = 0.875 + 0.014 * lean - (calm ? 0.045 : 0);
  c.clearRect(0, 0, size, size);
  c.save();
  c.scale(size, size);
  c.translate(0.5 + drift * 0.006, 0.5 - breath * 0.002 + nod * 0.005);
  c.rotate(drift * (0.005 + 0.002 * g.idle.tilt) + nod * 0.006 - (thinking ? 0.034 * opacity : 0));
  c.scale(scale, scale);
  c.drawImage(sheet.ink.canvas, -0.5, -0.5, 1, 1);
  c.restore();
}

// Connect the same analyser as the Pocket playback monitor. Read only the current frame.
export function meter(node: AnalyserNode) {
  const samples = new Float32Array(node.fftSize);
  return () => {
    node.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const v of samples) sum += v * v;
    return Math.min(1, Math.sqrt(sum / samples.length) * 32);
  };
}

export function Portrait({
  guide,
  state,
  monitor,
  drawFrame = draw,
  onLoadState,
}: {
  guide: Guide;
  state: Pose;
  monitor?: AnalyserNode;
  drawFrame?: typeof draw;
  onLoadState?: (state: "ready" | "failed") => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const current = useRef<{ state: Pose; monitor?: AnalyserNode; level?: () => number }>({ state });
  const refresh = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    current.current.state = state;
    if (current.current.monitor !== monitor)
      current.current = { state, monitor, level: monitor && meter(monitor) };
    refresh.current();
  }, [state, monitor]);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 480;
    canvas.style.cssText = "width:100%;height:auto;display:block";
    host.replaceChildren(canvas);
    const c = canvas.getContext("2d");
    if (!c) return onLoadState?.("failed");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const workspace = host.closest(".tf");
    const reduced = () => motion.matches || workspace?.getAttribute("data-still") === "true";
    const controller = new AbortController();
    const { signal } = controller;
    let output: Awaited<ReturnType<typeof compositor>>;
    function fallback() {
      output = undefined;
      if (!signal.aborted) host?.replaceChildren(canvas);
    }
    let id = 0,
      last = -Infinity,
      nextBlink = performance.now() + 1800 + Math.random() * 2200;
    let stillPose: Pose | undefined;
    let face: Pose = "Idle",
      opacity = 0,
      lean = 0;
    function frame(ms: number) {
      if (document.hidden || signal.aborted || !c) return;
      const { state, level } = current.current;
      const still = reduced() || state === "Calm";
      // A pose update can see the new media query before its change event.
      // Keep that still frame when the delayed event arrives.
      if (still && stillPose === state) {
        id = 0;
        return;
      }
      const t = still ? 0 : ms / 1000;
      if (ms - last >= 1000 / 30 - 0.5) {
        const step = still ? 1 : Math.min(1, (ms - last) / 165);
        if (ms > nextBlink + 130) nextBlink = ms + 2300 + Math.random() * 3800;
        const target = state === "Glad" || state === "Thinking" ? state : "Idle";
        if (still || state === "Speaking") {
          face = target;
          opacity = 1;
        } else if (target !== face && face !== "Idle" && opacity > 0) {
          opacity = Math.max(0, opacity - step);
        } else {
          opacity = Math.min(1, (face === target ? opacity : 0) + step);
          face = target;
        }
        lean += ((state === "Listening" ? 1 : 0) - lean) * step;
        const volume = still ? 0.3 : (level?.() ?? 0.3 + 0.29 * Math.sin(24 * t));
        drawFrame(
          c,
          guide,
          face === "Idle" ? state : face,
          t,
          volume,
          !still && ms >= nextBlink,
          face === "Idle" ? 1 : opacity,
          lean,
        );
        try {
          if (output && !still) {
            output.present(t, (guide.art.lips[1] + 48) / 768, lean);
            if (output.canvas.parentElement !== host) host?.replaceChildren(output.canvas);
          } else if (canvas.parentElement !== host) host?.replaceChildren(canvas);
        } catch {
          fallback();
        }
        stillPose = still ? state : undefined;
        last = ms;
      }
      id = stillPose ? 0 : requestAnimationFrame(frame);
    }
    function reset() {
      cancelAnimationFrame(id);
      last = -Infinity;
      frame(performance.now());
    }
    void loadPortrait(c, guide)
      .then(() => {
        if (signal.aborted) return;
        if (!reduced())
          void compositor(canvas, signal, fallback)
            .then((surface) => {
              if (surface && !signal.aborted) output = surface;
            })
            .catch(fallback);
        refresh.current = () => {
          if (reduced() || current.current.state === "Calm" || !id) reset();
        };
        document.addEventListener("visibilitychange", reset, { signal });
        motion.addEventListener("change", reset, { signal });
        if (workspace) {
          const observer = new MutationObserver(reset);
          observer.observe(workspace, { attributeFilter: ["data-still"] });
          signal.addEventListener("abort", () => observer.disconnect(), { once: true });
        }
        reset();
        onLoadState?.("ready");
      })
      .catch(() => {
        if (!signal.aborted) onLoadState?.("failed");
      });
    return () => {
      refresh.current = () => {};
      controller.abort();
      cancelAnimationFrame(id);
    };
  }, [guide, drawFrame, onLoadState]);
  return (
    <div
      aria-hidden="true"
      ref={ref}
      className="voice-print"
      style={{ width: "min(100%, 220px)", display: "block", height: "auto" }}
    />
  );
}

import { speechApi } from "../../chat/ReadAloudButton";
import { useVoiceCheck } from "../../../lib/first-words-client";

// Coach owns this slot and removes it when the draft needs help.
export function VoiceGuides() {
  return process.env.NEXT_PUBLIC_TEMPO_AVATARS === "1" ? <div data-voice-guides /> : null;
}

export function useGuideSlot(section: React.RefObject<HTMLElement | null>, enabled: boolean) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const preview = section.current;
    if (!enabled || !preview) {
      setSlot(null);
      return;
    }
    function sync() {
      const target = preview?.previousElementSibling?.querySelector<HTMLElement>("[data-voice-guides]");
      setSlot(target && !document.querySelector('[role="dialog"] [role="alert"]') ? target : null);
    }
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { subtree: true, childList: true });
    sync();
    return () => observer.disconnect();
  }, [enabled, section]);
  return enabled ? slot : null;
}

function Thumbnail({ guide }: { guide: Guide }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    const ink = ref.current?.getContext("2d");
    if (!ink) return setFailed(true);
    void image(guide.name, "thumb")
      .then((img) => {
        ink.drawImage(img, 0, 0);
        feather(ink);
      })
      .catch(() => setFailed(true));
  }, [guide]);
  if (failed) return <span>Image unavailable</span>;
  return (
    <canvas
      className="voice-print voice-print-thumb"
      aria-hidden
      ref={ref}
      width={160}
      height={160}
      style={{ width: "min(100%, 88px)" }}
    />
  );
}

const options = [
  { name: "", caption: "Words only", guide: undefined },
  ...guides.map(({ guide, caption }) => ({ name: guide.name, guide, caption })),
  { name: "Metronome", caption: "A steady beat", guide: undefined },
];

function PictureChooser({ name, select }: { name: string; select(value: string): void }) {
  const group = useId();
  const panel = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={panel} open>
      <summary style={{ cursor: "pointer", paddingBlock: "0.5em" }}>
        Voice guide · {name || "No character"}
      </summary>
      <small style={{ color: "var(--tp-ink-muted)" }}>Characters are made with AI.</small>
      <div
        role="radiogroup"
        aria-label="Voice guide"
        style={{
          display: "grid",
          gap: "0.5rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(46%, 10rem), 1fr))",
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          const inputs = Array.from(event.currentTarget.querySelectorAll("input"));
          const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(" ").length;
          const i = inputs.indexOf(event.target as HTMLInputElement);
          const next = inputs[i + (event.key === "ArrowDown" ? columns : -columns)];
          if (!next) return;
          event.preventDefault();
          next.focus();
          next.click();
        }}
      >
        {options.map(({ name: value, caption, guide }) => (
          <label
            key={value}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              cursor: "pointer",
              padding: "0.5rem",
              borderRadius: "0.75rem",
              textAlign: "center",
              minWidth: 0,
              border: "1px solid var(--tp-ink-muted)",
              color: "var(--tp-ink)",
              overflowWrap: "anywhere",
              boxShadow: name === value ? "inset 0 0 0 2px currentColor" : undefined,
            }}
          >
            <span style={{ height: 88, display: "grid", placeItems: "center" }} aria-hidden>
              {guide ? (
                <Thumbnail guide={guide} />
              ) : value ? (
                <span className="mascot" style={{ width: 44 }} />
              ) : (
                <svg
                  width="48"
                  height="48"
                  viewBox="0 0 48 48"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M6 10h36v23H20l-9 7v-7H6zM14 18h20m-20 7h12" />
                </svg>
              )}
            </span>
            <strong>
              <input
                type="radio"
                name={group}
                value={value}
                checked={name === value}
                aria-label={guide ? `${value} · ${caption}. ${guide.character}` : undefined}
                style={{ width: "1em", height: "1em", verticalAlign: "middle" }}
                onChange={() => select(value)}
              />{" "}
              {value || "No character"}
            </strong>
            <span style={{ fontSize: "1rem", lineHeight: 1.35, fontWeight: 400 }}>{caption}</span>
          </label>
        ))}
      </div>
      <button
        type="button"
        style={{ font: "inherit", color: "inherit", textDecoration: "underline" }}
        onClick={() => {
          if (!panel.current) return;
          panel.current.open = false;
          panel.current.querySelector("summary")?.focus();
        }}
      >
        Done
      </button>
    </details>
  );
}

function Keepsake({ item }: { item: (typeof guides)[number] }) {
  const [presses, press] = useState(0);
  const [aside, show] = useState(false);
  const [x, y] = item.guide.art.target;
  const open = presses === 5;
  useEffect(() => {
    if (open) return;
    let hide = 0;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      show(true);
      hide = window.setTimeout(() => show(false), 4800);
    }, 32000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(hide);
    };
  }, [open]);
  return (
    <>
      <button
        type="button"
        aria-label={`${item.guide.name}’s ${item.object}`}
        aria-expanded={open}
        style={{
          position: "absolute",
          left: `${6.25 + (x * 87.5) / 768}%`,
          top: `${Math.min(89, 6.25 + (y * 87.5) / 768)}%`,
          transform: "translate(-50%, -50%)",
          width: 44,
          height: 44,
          borderRadius: "50%",
          border: 0,
          padding: 0,
          background: "transparent",
          cursor: "pointer",
        }}
        onClick={() => {
          show(false);
          press((n) => (n === 5 ? 0 : n + 1));
        }}
      />
      {(open || aside) && (
        <output
          aria-live={open ? "polite" : "off"}
          style={{
            position: "absolute",
            insetInline: 0,
            top: 0,
            pointerEvents: "none",
            padding: "0.5rem",
            fontSize: "1rem",
            lineHeight: 1.35,
            borderRadius: "0.75rem",
            color: "var(--tp-ink)",
            background: "var(--tp-paper)",
            border: "1px solid var(--tp-ink-muted)",
          }}
        >
          {open ? item.card : item.idle}
        </output>
      )}
    </>
  );
}

export function Chooser({
  name,
  select,
  state: playback,
  monitor,
  stopPlayback,
  stopSample,
}: {
  name: string;
  select(name: string): void;
  state: Pose;
  monitor?: AnalyserNode;
  stopPlayback(): void;
  stopSample: React.RefObject<(() => void) | null>;
}) {
  const check = useVoiceCheck();
  const [picture, setPicture] = useState<"loading" | "ready" | "failed">("loading");
  const [sampleState, pose] = useState<Pose>("Idle");
  const state = playback === "Idle" ? sampleState : playback;
  const [message, tell] = useState("");
  const trial = useRef<AbortController | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Keep the radio group open and focused for further arrow-key choices.
    if (name) preview.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [name]);
  const item = guides.find((g) => g.guide.name === name);
  const guide = item?.guide;
  const sample = guide?.sample ?? "Choose one small step to begin.";
  const cancel = useCallback(() => {
    trial.current?.abort();
    trial.current = null;
  }, []);
  useLayoutEffect(() => {
    function stop() {
      cancel();
      pose("Idle");
      tell("");
    }
    stopSample.current = stop;
    return () => {
      stopSample.current = null;
      cancel();
    };
  }, [stopSample, cancel]);
  async function play() {
    if (trial.current) {
      cancel();
      pose("Idle");
      tell("");
      return;
    }
    stopPlayback();
    const controller = new AbortController();
    trial.current = controller;
    const { signal } = controller;
    tell(sample);
    pose("Thinking");
    function finish(ok: boolean) {
      if (signal.aborted) return;
      cancel();
      pose(ok ? "Glad" : "Calm");
      if (!ok) tell("Preview unavailable. You can still type.");
    }
    try {
      const allowed = await check();
      if (signal.aborted) return;
      const api = speechApi();
      const voice = api?.synth.getVoices?.().find((v) => v.localService && /^en(-|$)/i.test(v.lang));
      if (!allowed || !voice || !api || window.speechSynthesis.speaking || window.speechSynthesis.pending)
        return finish(false);
      const line = new api.Utterance(sample);
      line.voice = voice;
      line.lang = voice.lang;
      line.rate = guide?.rate ?? 1;
      line.onstart = () => {
        if (!signal.aborted) pose("Speaking");
      };
      line.onend = () => {
        line.onstart = null;
        finish(true);
      };
      line.onerror = () => {
        line.onstart = null;
        finish(false);
      };
      const timeout = window.setTimeout(() => finish(false), 15000);
      signal.addEventListener(
        "abort",
        () => {
          window.clearTimeout(timeout);
          const active = !!line.onstart;
          line.onstart = line.onend = line.onerror = null;
          if (active) api.synth.cancel();
        },
        { once: true },
      );
      api.synth.speak(line);
    } catch {
      finish(false);
    }
  }
  return (
    <div style={{ fontSize: "max(18px, 1.125rem)", lineHeight: 1.5, color: "var(--tp-accent)" }}>
      <PictureChooser
        name={name}
        select={(value) => {
          cancel();
          setPicture("loading");
          select(value);
          tell("");
          pose("Idle");
        }}
      />
      {name && (
        <div style={{ display: "flex", alignItems: "center", gap: "1em", flexWrap: "wrap" }}>
          {guide ? (
            <div ref={preview} style={{ position: "relative", width: "min(100%, 220px)", aspectRatio: "1" }}>
              {picture === "failed" ? (
                <p>We couldn’t load this portrait.</p>
              ) : (
                <Portrait key={`portrait-${name}`} guide={guide} state={state} monitor={monitor} onLoadState={setPicture} />
              )}
              {item && picture === "ready" && state === "Idle" && <Keepsake key={name} item={item} />}
            </div>
          ) : (
            <span
              aria-hidden
              className="mascot"
              data-pose={state === "Listening" ? "leaning" : state === "Calm" ? "resting" : "steady"}
            />
          )}
          <div style={{ flex: "1 1 11em" }}>
            <strong>
              {name} · {guide && picture !== "ready"
                ? picture === "failed" ? "Portrait unavailable" : "Loading portrait…"
                : state === "Idle" || state === "Calm" ? "Ready" : state}
            </strong>
            <p>{guide?.character ?? "Tempo’s metronome keeps a steady pace."}</p>
            <button
              type="button"
              style={{ font: "inherit", textDecoration: "underline", color: "inherit" }}
              onClick={() => void play()}
            >
              {trial.current ? "Stop sample" : "Try device voice"}
            </button>
            <p aria-live="polite">{message}</p>
            {guide && (
              <details style={{ fontSize: "1rem", overflowWrap: "anywhere" }}>
                <summary>Voice credit</summary>
                {guide.voice} · {guide.license.split(" • ")[0]}
                {guide.license.startsWith("CC BY ") && ` · ${guide.license.split(" • ")[2]}`} ·{" "}
                <a
                  download={`${guide.name}-voice-credit.txt`}
                  href={`data:text/plain;charset=utf-8,${encodeURIComponent(guide.voice + " · " + guide.license)}`}
                >
                  Download full credit
                </a>
              </details>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
