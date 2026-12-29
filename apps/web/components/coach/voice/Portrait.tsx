"use client";
import { useId, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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

export const cast = [Aron, Liora, Juno, Tavi, Idris, Nilo, Bram, Emil, Tamsin, Ayo, Marit, Dalia];
export type Guide = typeof Aron;
export const poses = ["Idle", "Listening", "Thinking", "Speaking", "Glad", "Calm"] as const;
type Pose = (typeof poses)[number];
type Ink = CanvasRenderingContext2D;
const paths = new Map<string, Path2D>();

// Each layer uses palette indices, paper (w), fine cuts (p) or a contour (n).
function layer(c: Ink, g: Guide, lines: string[]) {
  for (const line of lines) {
    const code = line[0];
    let path = paths.get(line);
    if (!path) {
      path = new Path2D(line.slice(1));
      paths.set(line, path);
    }
    c.fillStyle = g.palette[+code] ?? "white";
    if (code !== "n" && code !== "p") c.fill(path);
    c.strokeStyle = code === "p" ? "white" : g.palette[0];
    c.lineWidth = code === "p" ? 1 : 1.55;
    c.globalAlpha = code === "p" ? 0.6 : 1;
    c.stroke(path);
    c.globalAlpha = 1;
  }
}

// Deterministic short cuts in the ink, with no external texture.
const grain = Array.from({ length: 680 }, (_, i) => [(i * 73.37) % 200, (i * i * 1.173) % 200, 1 + (i % 6)]);
export function draw(c: Ink, g: Guide, state: Pose, t: number, volume: number) {
  const [lean, width, height, build] = g.pose;
  const { breath, tilt, sway } = g.idle;
  const wave = Math.sin(t * 1.65);
  const nod = state === "Listening" ? 6 : state === "Thinking" ? -8 : state === "Glad" ? -4 : 0;
  const smile = state === "Glad";
  const closed = state === "Calm" || (t + 1) % 4.1 < 0.14;
  c.save();
  c.scale(c.canvas.width / 200, c.canvas.height / 200);
  c.clearRect(0, 0, 200, 200);
  // Leave room for tilted hats, wide coats and breathing on the 200-unit sheet.
  c.translate(14, 14);
  c.scale(0.86, 0.86);
  c.lineCap = c.lineJoin = "round";
  const ink = (...lines: string[]) => layer(c, g, lines);
  c.translate(sway * Math.sin(t * 0.92), wave * breath);
  ink(...g.back);
  c.save();
  c.translate(100, 0);
  c.scale(build, 1);
  c.translate(-100, 0);
  ink(
    "1M81 93L79 130L62 145L104 177L135 135L117 125L117 96Z",
    "0M81 102L118 100L116 121L94 131L79 119Z",
    ...g.coat,
  );
  c.restore();
  c.save();
  c.translate(100, 114 + nod * 0.55);
  c.rotate(((lean + nod + tilt * wave) * Math.PI) / 180);
  c.scale(width, height);
  c.translate(-100, -114);
  ink(
    "1M72 74Q57 64 63 84L74 96L129 95Q149 66 128 74Z",
    "1M67 63Q70 28 103 31Q139 33 132 75L126 98Q120 111 103 119L95 119Q78 111 73 97Z",
  );
  c.fillStyle = g.palette[0];
  c.globalAlpha = 0.22;
  c.fill(
    new Path2D(
      "M69 68L83 75L76 87L96 115L103 118L94 118L74 100Z M109 67L126 66L128 73L111 73Z M99 79L93 94L104 96Z",
    ),
  );
  c.globalAlpha = 0.25;
  c.fill(new Path2D("M74 89L84 97L94 116L78 104Z M97 87L94 94L99 92Z"));
  c.globalAlpha = 1;
  ink("nM98 81L95 92L100 94L104 92M78 90l5 -2M113 88l5 2", ...g.hair, ...g.details);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(100 + side * 15, 79);
    c.scale(side, 1);
    if (closed || smile) ink(smile ? "0M-8 1Q1 -10 11 0Q1 -5 -8 1" : "nM-8 0Q1 6 10 -1");
    else {
      ink("wM-8 1Q0 -7 10 -2Q4 6 -8 1Z", "0M-8 1Q-1 -8 12 -4L9 -2Q0 -5 -8 1");
      c.save();
      c.translate(
        state === "Thinking" ? -2 * side : 0,
        state === "Listening" ? 1 : state === "Thinking" ? -1 : 0,
      );
      ink("0M-3 -3Q4 -6 3 1Q1 6 -3 2Z");
      c.fillStyle = "white";
      c.fillRect(-2, -2, 1.8, 1.8);
      c.restore();
    }
    c.translate(0, smile ? -3 : state === "Thinking" ? side * 3 : state === "Listening" ? -2 : 0);
    ink("0M-9 -9Q2 -14 12 -9L3 -11L-8 -8Z");
    c.restore();
  }
  c.translate(100, 104);
  const gap = state === "Speaking" ? volume * 10 : smile ? 4 : 0;
  const bend = smile ? 7 : state === "Thinking" ? -2 : 3;
  c.fillStyle = g.palette[0];
  c.strokeStyle = c.fillStyle;
  c.beginPath();
  c.moveTo(-10, 0);
  c.quadraticCurveTo(0, bend - gap, 10, 0);
  c.quadraticCurveTo(0, bend + gap, -10, 0);
  c.fill();
  c.stroke();
  if (gap > 3) ink("pM-4 0L4 0");
  c.restore();
  ink(...g.prop);
  c.restore();
  c.save();
  c.scale(c.canvas.width / 200, c.canvas.height / 200);
  c.beginPath();
  for (const [x, y, length] of grain) {
    c.moveTo(x, y);
    c.lineTo(x + length, y - 0.55);
  }
  c.lineWidth = 0.48;
  c.globalCompositeOperation = "source-atop";
  c.strokeStyle = "white";
  c.globalAlpha = 0.22;
  c.stroke();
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

// Keep a single 2D master for the paths. Present the same frame through the
// best available compositor, reverting to the master on device loss.
type Device = {
  queue: {
    writeTexture(
      target: { texture: unknown },
      data: Uint8ClampedArray,
      layout: { bytesPerRow: number },
      size: number[],
    ): void;
    copyExternalImageToTexture(
      source: { source: HTMLCanvasElement },
      target: { texture: unknown },
      size: number[],
    ): void;
  };
  lost: Promise<unknown>;
  destroy(): void;
};
type Surface = {
  configure(options: { device: Device; format: string; usage: number; alphaMode: string }): void;
  getCurrentTexture(): unknown;
};
type GPU = {
  requestAdapter(): Promise<{ requestDevice(): Promise<Device> } | null>;
};

export async function compositor(source: HTMLCanvasElement, signal: AbortSignal, onLoss: () => void) {
  const size = source.width;
  function target() {
    const node = source.cloneNode(false) as HTMLCanvasElement;
    node.width = node.height = size;
    return node;
  }
  const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
  if (gpu) {
    let device: Device | undefined;
    try {
      const adapter = await gpu.requestAdapter();
      if (adapter && !signal.aborted) {
        device = await adapter.requestDevice();
        if (signal.aborted) {
          device.destroy();
          return;
        }
        const canvas = target();
        const ctx = canvas.getContext("webgpu") as unknown as Surface | null;
        if (!ctx) throw Error("No GPU surface");
        // COPY_DST | RENDER_ATTACHMENT
        ctx.configure({ device, format: "rgba8unorm", usage: 18, alphaMode: "premultiplied" });
        void device.lost.then(() => {
          if (!signal.aborted) onLoss();
        });
        signal.addEventListener("abort", () => device?.destroy(), { once: true });
        const queue = device.queue;
        let direct = true;
        return {
          canvas,
          kind: "WebGPU",
          present() {
            const target = { texture: ctx.getCurrentTexture(), premultipliedAlpha: true };
            if (direct) {
              try {
                queue.copyExternalImageToTexture({ source }, target, [size, size]);
                return;
              } catch {
                // Some software adapters cannot import an accelerated canvas.
                direct = false;
              }
            }
            const pixels = source.getContext("2d")?.getImageData(0, 0, size, size);
            if (!pixels) throw Error("No source frame");
            // getImageData returns straight alpha. The surface expects premultiplied RGB.
            const data = pixels.data;
            for (let i = 0; i < data.length; i += 4) {
              const a = data[i + 3] / 255;
              if (a === 1) continue;
              data[i] *= a;
              data[i + 1] *= a;
              data[i + 2] *= a;
            }
            queue.writeTexture(target, pixels.data, { bytesPerRow: size * 4 }, [size, size]);
          },
        };
      }
    } catch {
      device?.destroy();
    }
  }
  if (signal.aborted) return;
  const canvas = target();
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false });
  if (!gl) return;
  const texture = gl.createTexture(),
    buffer = gl.createFramebuffer();
  signal.addEventListener(
    "abort",
    () => {
      gl.deleteFramebuffer(buffer);
      gl.deleteTexture(texture);
    },
    { once: true },
  );
  canvas.addEventListener("webglcontextlost", onLoss, { signal });
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return;
  return {
    canvas,
    kind: "WebGL2",
    present() {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.blitFramebuffer(0, 0, size, size, 0, size, size, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    },
  };
}

export function Portrait({
  guide,
  state,
  monitor,
  drawFrame = draw,
}: {
  guide: Guide;
  state: Pose;
  monitor?: AnalyserNode;
  drawFrame?: typeof draw;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 480;
    canvas.style.cssText = "width:100%;height:auto;display:block";
    host.replaceChildren(canvas);
    const c = canvas.getContext("2d", { willReadFrequently: true });
    if (!c) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const level = monitor && meter(monitor);
    const controller = new AbortController();
    let output: Awaited<ReturnType<typeof compositor>>;
    function fallback() {
      output = undefined;
      if (!controller.signal.aborted) host?.replaceChildren(canvas);
    }
    if (!motion.matches)
      void compositor(canvas, controller.signal, fallback)
        .then((surface) => {
          if (!surface || controller.signal.aborted) return;
          output = surface;
        })
        .catch(fallback);
    let id = 0,
      last = -Infinity;
    function frame(ms: number) {
      if (document.hidden || !c) return;
      const t = motion.matches ? 0 : ms / 1000;
      if (ms - last >= 1000 / 30) {
        drawFrame(c, guide, state, t, motion.matches ? 0.5 : (level?.() ?? 0.5 + 0.45 * Math.sin(24 * t)));
        try {
          if (output) {
            output.present();
            if (output.canvas.parentElement !== host) host?.replaceChildren(output.canvas);
          }
        } catch {
          fallback();
        }
        last = ms;
      }
      if (!motion.matches) id = requestAnimationFrame(frame);
    }
    function reset() {
      cancelAnimationFrame(id);
      last = -Infinity;
      frame(performance.now());
    }
    reset();
    document.addEventListener("visibilitychange", reset);
    motion.addEventListener("change", reset);
    return () => {
      controller.abort();
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", reset);
      motion.removeEventListener("change", reset);
    };
  }, [guide, state, monitor, drawFrame]);
  return (
    <div
      aria-hidden="true"
      ref={ref}
      style={{ width: "min(100%, 220px)", display: "block", height: "auto" }}
    />
  );
}

import { speechApi } from "../../chat/ReadAloudButton";
import { useVoiceCheck } from "../../../lib/first-words-client";

// The device preview owns consent, draft access and safety routing. Keep this
// optional tools slot mounted only alongside an enabled, unobstructed preview.
export function VoiceGuides() {
  const anchor = useRef<HTMLSpanElement>(null);
  const [preview, setPreview] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const tools = anchor.current?.parentElement;
    const panel = tools?.parentElement;
    if (!panel) return;
    function sync() {
      const region = tools?.nextElementSibling;
      setPreview(
        region instanceof HTMLElement &&
          region.matches('section[aria-label="Voice preview"]') &&
          region.querySelector("button") &&
          region.querySelector("p[dir]") &&
          !region.querySelector('[role="alert"]') &&
          !document.querySelector('[role="dialog"] [role="alert"]')
          ? region
          : null,
      );
    }
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { subtree: true, childList: true });
    sync();
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <span ref={anchor} hidden />
      {preview && <Chooser preview={preview} />}
    </>
  );
}

function Thumbnail({ guide }: { guide: Guide }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ink = ref.current?.getContext("2d");
    if (ink) draw(ink, guide, "Idle", 0, 0);
  }, [guide]);
  return <canvas aria-hidden ref={ref} width={192} height={192} style={{ width: "min(100%, 96px)" }} />;
}

const options = [
  { name: "", character: "Keep the words in view.", guide: undefined },
  ...cast.map(guide => ({ name: guide.name, character: guide.character, guide })),
  { name: "Metronome", character: "A steady beat.", guide: undefined },
];

function PictureChooser({ name, select }: { name: string; select(value: string): void }) {
  const group = useId();
  const panel = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={panel} open>
      <summary style={{ cursor: "pointer", paddingBlock: "0.5em" }}>Voice guide · {name || "No character"}</summary>
      <div role="radiogroup" aria-label="Voice guide" style={{
        display: "grid", gap: "0.5rem",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(46%, 10rem), 1fr))",
      }} onKeyDown={event => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const inputs = Array.from(event.currentTarget.querySelectorAll("input"));
        const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(" ").length;
        const i = inputs.indexOf(event.target as HTMLInputElement);
        const next = inputs[i + (event.key === "ArrowDown" ? columns : -columns)];
        if (!next) return;
        event.preventDefault();
        next.focus();
        next.click();
      }}>
        {options.map(({ name: value, character, guide }) => (
          <label key={value} style={{
            display: "flex", flexDirection: "column", alignItems: "center", cursor: "pointer",
            padding: "0.5rem", borderRadius: "0.75rem", textAlign: "center", minWidth: 0,
            border: "1px solid currentColor", color: "var(--tp-ink)", overflowWrap: "anywhere",
            boxShadow: name === value ? "inset 0 0 0 2px currentColor" : undefined,
          }}>
            <span style={{ height: 96, display: "grid", placeItems: "center" }} aria-hidden>
              {guide ? <Thumbnail guide={guide} /> : value ?
                <span className="mascot" style={{ width: 44 }} /> :
                <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 10h36v23H20l-9 7v-7H6zM14 18h20m-20 7h12" />
                </svg>}
            </span>
            <strong>
              <input type="radio" name={group} value={value} checked={name === value}
                style={{ width: "1em", height: "1em", verticalAlign: "middle" }}
                onChange={() => select(value)} /> {value || "No character"}
            </strong>
            <span style={{ fontSize: "1rem", lineHeight: 1.35 }}>{character}</span>
          </label>
        ))}
      </div>
      <button type="button" style={{ font: "inherit", color: "inherit", textDecoration: "underline" }}
        onClick={() => {
          if (!panel.current) return;
          panel.current.open = false;
          panel.current.querySelector("summary")?.focus();
        }}>Done</button>
    </details>
  );
}

function Chooser({ preview }: { preview: HTMLElement }) {
  const check = useVoiceCheck();
  const [name, choose] = useState("");
  const [state, pose] = useState<Pose>("Idle");
  const [message, tell] = useState("");
  const trial = useRef<AbortController | null>(null);
  const guide = cast.find((g) => g.name === name);
  const sample = guide?.sample ?? "Choose one small step to begin.";
  const cancel = useCallback(() => {
    trial.current?.abort();
    trial.current = null;
  }, []);
  useLayoutEffect(() => {
    let timer = 0;
    function stop() {
      cancel();
      pose("Idle");
      tell("");
      window.clearTimeout(timer);
    }
    function sync() {
      const text = preview.querySelector("output")?.textContent ?? "";
      if (trial.current) return;
      window.clearTimeout(timer);
      if (text.startsWith("Release")) pose("Listening");
      else if (text.startsWith("Checking")) pose("Thinking");
      else if (text.startsWith("Playing")) {
        pose(window.speechSynthesis?.speaking ? "Speaking" : "Thinking");
        timer = window.setTimeout(sync, 60);
      } else pose(text.startsWith("Preview") ? "Calm" : "Idle");
    }
    function onEscape(e: KeyboardEvent) {
      if (e.key === "Escape") stop();
    }
    const observer = new MutationObserver(sync);
    observer.observe(preview, { childList: true, subtree: true, characterData: true });
    preview.addEventListener("pointerdown", stop, true);
    preview.addEventListener("keydown", stop, true);
    document.addEventListener("keydown", onEscape);
    document.addEventListener("visibilitychange", stop);
    window.addEventListener("blur", stop);
    return () => {
      observer.disconnect();
      cancel();
      window.clearTimeout(timer);
      preview.removeEventListener("pointerdown", stop, true);
      preview.removeEventListener("keydown", stop, true);
      document.removeEventListener("keydown", onEscape);
      document.removeEventListener("visibilitychange", stop);
      window.removeEventListener("blur", stop);
    };
  }, [preview, cancel]);
  async function play() {
    if (trial.current) {
      cancel();
      pose("Idle");
      tell("");
      return;
    }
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
      <PictureChooser name={name} select={value => {
        cancel();
        choose(value);
        tell("");
        pose("Idle");
      }} />
      {name && (
        <div style={{ display: "flex", alignItems: "center", gap: "1em", flexWrap: "wrap" }}>
          {guide ? (
            <Portrait guide={guide} state={state} />
          ) : (
            <span
              aria-hidden
              className="mascot"
              data-pose={state === "Listening" ? "leaning" : state === "Calm" ? "resting" : "steady"}
            />
          )}
          <div style={{ flex: "1 1 11em" }}>
            <strong>
              {name} · {state}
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
            {guide && <details style={{ fontSize: "1rem", overflowWrap: "anywhere" }}>
              <summary>Voice credit</summary>
              {guide.voice} · {guide.license}
            </details>}
          </div>
        </div>
      )}
    </div>
  );
}
