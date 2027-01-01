"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Help, useHelpGate, type Warning } from "../../coach-crisis/Help";
import {
  type Box,
  type Step,
  type Vision,
  exampleVision,
  fit,
  flatten,
  privateRows,
  readLocal,
} from "../../../lib/parts/screen/vision";
import css from "./screen.module.css";

type Phase = "start" | "choose" | "live" | "reading" | "review" | "waiting" | "answer";
type Session = {
  controller: AbortController;
  sharing?: boolean;
  stream?: MediaStream;
  timer?: number;
  pending?: () => void;
};

function displayOptions() {
  const options = { video: true, audio: false };
  const Controller = (window as Window & {
    CaptureController?: new () => { setFocusBehavior?: (mode: "no-focus-change") => void };
  }).CaptureController;
  if (!Controller) return options;
  const controller = new Controller();
  controller.setFocusBehavior?.("no-focus-change");
  return { ...options, controller };
}
const center = { x: 0.5, y: 0.5 };

function release(job: Session) {
  job.sharing = false;
  job.pending = undefined;
  window.clearTimeout(job.timer);
  for (const track of job.stream?.getTracks() ?? []) track.stop();
  job.stream = undefined;
}

export default function Screen({ vision = exampleVision }: { vision?: Vision }) {
  const [phase, setPhase] = useState<Phase>("start");
  const [desktop, setDesktop] = useState(false);
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState<Warning | null>(null);
  const gate = useHelpGate();
  const [step, setStep] = useState<Step>();
  const [cursor, setCursor] = useState(center);
  const [marks, setMarks] = useState<Box[][]>([]);
  const [ready, setReady] = useState(false);
  const [timed, setTimed] = useState(false);
  const active = useRef<Session | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const source = useRef<HTMLCanvasElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stroke = useRef<Box[] | null>(null);

  const dispose = useCallback(() => {
    const job = active.current;
    active.current = null;
    if (job) {
      job.controller.abort();
      release(job);
    }
    if (video.current) video.current.srcObject = null;
    if (source.current) source.current.width = 0;
    source.current = null;
    if (canvas.current) canvas.current.width = 0;
    stroke.current = null;
  }, []);

  const reset = useCallback(
    (note = "") => {
      dispose();
      setPhase("start");
      setReady(false);
      setTimed(false);
      setMessage(note);
      setStep(undefined);
      setCursor(center);
      setMarks([]);
    },
    [dispose]
  );

  const preview = useCallback((job: Session) => {
    const player = video.current;
    const track = job.stream?.getVideoTracks()[0];
    if (!player || !track) return;
    track.enabled = !document.hidden;
    setReady(false);
    // Detach while hidden so a delayed still cannot use the disabled track's black frame.
    player.srcObject = document.hidden ? null : job.stream!;
    if (document.hidden) return;
    void player.play().then(() => {
      if (job !== active.current || !job.sharing || document.hidden) return;
      setReady(true);
      job.pending?.();
    }, (error) => {
      if (error.name !== "AbortError" && job === active.current) reset("Sharing stopped.");
    });
  }, [reset]);

  useEffect(() => {
    const phone = matchMedia("(max-width: 640px)");
    const update = () => setDesktop(!phone.matches && typeof navigator.mediaDevices?.getDisplayMedia === "function");
    update();
    phone.addEventListener("change", update);
    function leave() {
      if (active.current) reset("Stopped. The picture was cleared.");
    }
    function visibility() {
      const job = active.current;
      if (!job?.sharing) {
        if (document.hidden) leave();
        return;
      }
      // The picker can switch tabs before or after it grants the stream.
      preview(job);
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    return () => {
      phone.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
      dispose();
    };
  }, [dispose, preview, reset]);

  useEffect(() => {
    if (phase === "live" || phase === "review" || phase === "answer") heading.current?.focus();
  }, [phase]);

  const review = phase === "review";
  const visible = review || phase === "answer" || phase === "waiting";
  useEffect(() => {
    const target = canvas.current;
    const original = source.current;
    if (!visible || !target || !original) return;
    target.width = original.width;
    target.height = original.height;
    const ctx = target.getContext("2d");
    if (!ctx) return reset("Try a smaller picture.");
    ctx.drawImage(original, 0, 0);
    for (const mark of marks) {
      for (const box of mark) ctx.fillRect(box.x, box.y, box.width, box.height);
    }
  }, [visible, marks, reset]);

  function current(job: Session) {
    return job === active.current && !document.hidden && !job.controller.signal.aborted;
  }

  function begin() {
    setMessage("");
    const job = { controller: new AbortController() };
    active.current = job;
    return job;
  }

  async function share() {
    const job: Session = begin();
    job.sharing = true;
    setPhase("choose");
    try {
      job.stream = await navigator.mediaDevices.getDisplayMedia(displayOptions());
      if (active.current !== job || !video.current) return release(job);
      const track = job.stream.getVideoTracks()[0];
      track.addEventListener(
        "ended",
        () => {
          if (job.stream && active.current === job) reset("Sharing stopped.");
        },
        { once: true }
      );
      setPhase("live");
      preview(job);
    } catch {
      if (active.current === job) reset("Sharing stopped. You can choose a picture instead.");
    }
  }

  async function capture(job: Session, input: File | HTMLVideoElement) {
    if (!current(job)) return;
    setPhase("reading");
    try {
      const image = input instanceof File ? await createImageBitmap(input) : input;
      const frame = document.createElement("canvas");
      try {
        if (!current(job)) return;
        const [width, height] =
          "videoWidth" in image
            ? fit(image.videoWidth, image.videoHeight)
            : fit(image.width, image.height);
        frame.width = width;
        frame.height = height;
        const draw = frame.getContext("2d", { alpha: false });
        if (!draw) throw Error();
        draw.drawImage(image, 0, 0, width, height);
      } finally {
        if ("close" in image) image.close();
        release(job);
        if (video.current && current(job)) video.current.srcObject = null;
      }
      source.current = frame;
      const words = await readLocal(frame);
      if (!current(job)) return;
      const risk = gate.read(words?.map((word) => word.rawValue).join(" ") ?? "");
      gate.reset();
      if (risk) {
        reset();
        setWarning(risk.hint ? risk : { key: JSON.stringify([]) });
        return;
      }
      const ctx = frame.getContext("2d")!;
      for (const box of privateRows(words ?? [], frame.width)) {
        ctx.fillRect(box.x, box.y, box.width, box.height);
      }
      setMessage(
        words?.length
          ? "I checked for private details. Please cover anything I missed."
          : "I couldn’t read the text here. Cover any private details."
      );
      setPhase("review");
    } catch {
      if (current(job)) reset("Try a smaller photo or screenshot.");
    }
  }

  async function ask() {
    const job = active.current;
    if (!job || !current(job) || !canvas.current) return;
    setPhase("waiting");
    try {
      const image = await flatten(canvas.current);
      if (!current(job)) return;
      const reply = await vision.look(image, job.controller.signal);
      if (!current(job)) return;
      if (!reply) throw Error();
      const risk = gate.read(reply.instruction);
      gate.reset();
      if (risk) {
        reset();
        setWarning(risk.hint ? risk : { key: JSON.stringify([]) });
        return;
      }
      setStep(reply);
      setPhase("answer");
    } catch {
      if (current(job)) {
        setMessage("I couldn’t find a step. Try again.");
        setPhase("review");
      }
    }
  }

  function cover(x: number, y: number) {
    const frame = canvas.current!;
    const size = Math.max(12, Math.round((frame.width * 36) / frame.clientWidth));
    const box = {
      x: Math.floor(frame.width * x - size / 2),
      y: Math.floor(frame.height * y - size / 2),
      width: size,
      height: size,
    };
    const line = stroke.current ?? [];
    const last = line.at(-1);
    if (last) {
      const count = Math.ceil(Math.hypot(box.x - last.x, box.y - last.y) / (size / 2));
      for (let i = 1; i < count; i++) {
        line.push({
          ...box,
          x: Math.round(last.x + ((box.x - last.x) * i) / count),
          y: Math.round(last.y + ((box.y - last.y) * i) / count),
        });
      }
    }
    line.push(box);
    setMarks((old) => [...(last ? old.slice(0, -1) : old), [...line]]);
  }

  const title = {
    start: "Show Tempo my screen",
    choose: "Choose a window",
    live: "Sharing · only on this device",
    reading: "Checking this picture",
    review: "Cover private details",
    waiting: "Looking at one picture",
    answer: "One next step",
  }[phase];

  return (
    <section className={css.screen} aria-label="Screen help">
      <h2 dir="auto" tabIndex={-1} ref={heading}>
        {title}
      </h2>
      {warning ? (
        <Help hint={warning.hint} close={() => { gate.close(warning); setWarning(null); }} />
      ) : (
        <>
          {phase === "start" && (
            <>
              <p dir="auto">Choose one window or picture. You’ll see it before you ask for help.</p>
              <div className={css.actions}>
                {desktop && (
                  <button type="button" className={css.main} onClick={share}>
                    Share a window
                  </button>
                )}
                <button
                  type="button"
                  className={desktop ? undefined : css.main}
                  onClick={() => file.current?.click()}
                >
                  Choose a photo or screenshot
                </button>
                <input
                  ref={file}
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    event.target.value = "";
                    if (!selected || document.hidden) return;
                    if (
                      !/^image\/(png|jpeg|webp)$/.test(selected.type) ||
                      selected.size > 20000000
                    ) {
                      setMessage("Choose a PNG, JPEG or WebP under 20 MB.");
                      return;
                    }
                    void capture(begin(), selected);
                  }}
                />
              </div>
              <p dir="auto">Practice mode. Nothing leaves this device. Only you can save a copy.</p>
            </>
          )}
          {phase === "live" && (
            <div className={css.actions}>
              <button type="button" className={css.main} onClick={() => reset("Sharing stopped.")}>
                Stop sharing
              </button>
              <button
                type="button"
                disabled={!ready || timed}
                onClick={() => void capture(active.current!, video.current!)}
              >
                Take one picture
              </button>
              <button
                type="button"
                disabled={!ready || timed}
                onClick={() => {
                  const job = active.current!;
                  setTimed(true);
                  job.timer = window.setTimeout(() => {
                    job.pending = () => {
                      if (current(job) && video.current) void capture(job, video.current);
                    };
                    if (!document.hidden && video.current && video.current.readyState >= 2) {
                      job.pending();
                    }
                  }, 5000);
                }}
              >
                {timed ? "Taking one picture soon…" : "Take in 5 seconds"}
              </button>
            </div>
          )}
          <video
            ref={video}
            hidden={phase !== "live"}
            muted
            playsInline
            aria-label="Local window preview"
          />
          <p dir="auto" aria-live="polite">
            {step ? step.instruction : message}
          </p>
          {visible && (
            <>
              {review && <p dir="auto">Brush over the picture, or use arrow keys and Space.</p>}
              <div className={css.frame} dir="ltr">
                <canvas
                  ref={canvas}
                  aria-label="Your picture"
                  onPointerDown={(event) => {
                    if (!review || !event.isPrimary) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    stroke.current = [];
                    const rect = event.currentTarget.getBoundingClientRect();
                    cover(
                      (event.clientX - rect.left) / rect.width,
                      (event.clientY - rect.top) / rect.height
                    );
                  }}
                  onPointerMove={(event) => {
                    if (
                      !review ||
                      !stroke.current ||
                      !event.currentTarget.hasPointerCapture(event.pointerId)
                    )
                      return;
                    const rect = event.currentTarget.getBoundingClientRect();
                    cover(
                      (event.clientX - rect.left) / rect.width,
                      (event.clientY - rect.top) / rect.height
                    );
                  }}
                  onLostPointerCapture={() => {
                    stroke.current = null;
                  }}
                />
                {review && (
                  <button
                    type="button"
                    aria-label="Cover here with Space. Move with arrows."
                    className={css.brush}
                    style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%` }}
                    onClick={() => cover(cursor.x, cursor.y)}
                    onKeyDown={(event) => {
                      if (!event.key.startsWith("Arrow")) return;
                      event.preventDefault();
                      const rect = canvas.current!.getBoundingClientRect();
                      const move = (n: number) => Math.min(1, Math.max(0, n));
                      setCursor({
                        x: move(
                          cursor.x +
                            ((Number(event.key === "ArrowRight") -
                              Number(event.key === "ArrowLeft")) *
                              12) /
                              rect.width
                        ),
                        y: move(
                          cursor.y +
                            ((Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp")) *
                              12) /
                              rect.height
                        ),
                      });
                    }}
                  />
                )}
                {step && (
                  <span
                    className={css.mark}
                    style={{ left: `${step.target.x * 100}%`, top: `${step.target.y * 100}%` }}
                  />
                )}
              </div>
            </>
          )}
          <div className={css.actions}>
            {review && (
              <>
                <button type="button" className={css.main} onClick={ask}>
                  Show example step
                </button>
                <button
                  type="button"
                  disabled={!marks.length}
                  onClick={() => setMarks((old) => old.slice(0, -1))}
                >
                  Undo brush
                </button>
              </>
            )}
            {step && (
              <button
                type="button"
                className={css.main}
                onClick={() => {
                  setStep(undefined);
                  setPhase("review");
                }}
              >
                Back to picture
              </button>
            )}
            {(review || step) && (
              <button
                type="button"
                onClick={() => {
                  const link = document.createElement("a");
                  link.href = canvas.current!.toDataURL("image/png");
                  link.download = "tempo-picture.png";
                  link.click();
                }}
              >
                Save a copy
              </button>
            )}
            {phase !== "start" && phase !== "live" && (
              <button type="button" onClick={() => reset("Cleared.")}>
                {visible ? "Clear picture" : "Cancel"}
              </button>
            )}
          </div>
          {step && <p dir="auto">Example only. The ring is always in the lower right.</p>}
        </>
      )}
    </section>
  );
}
