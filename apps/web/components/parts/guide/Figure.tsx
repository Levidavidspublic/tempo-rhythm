"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import tavi from "../../coach/voice/characters/Tavi.json";
import type { Shape } from "@/lib/parts/guide/lips";

export type Mood = "calm" | "glad" | "thinking" | "listening" | "proud";
type Stage = Awaited<ReturnType<typeof import("./stage.mjs")["createStage"]>>;
export type Aim = { element?: Element | null };

const Flat = lazy(() => import("../../coach/voice/Portrait").then(
  ({ Portrait }) => ({ default: Portrait }),
  () => ({ default: () => <strong>Tavi</strong> }),
));
const poses = { calm: "Idle", glad: "Glad", thinking: "Thinking", listening: "Listening", proud: "Glad" } as const;

/** No 3D here, little memory, or the person saves data: the drawn pictures do the same work. */
function weak() {
  try {
    const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    if ((device.deviceMemory ?? 8) <= 2 || device.connection?.saveData) return true;
    return !document.createElement("canvas").getContext("webgl2");
  } catch {
    return true;
  }
}

/** A test machine draws in software and would always get the drawn version. It asks for patience. */
function patience() {
  try {
    return localStorage.getItem("tempo:guide:patient") === "1";
  } catch {
    return false;
  }
}

/** The figure itself. It can fail in every way it likes: then the drawn version stands there. */
export function Figure({ mood, still, large, speaking, mouth, aim }: {
  mood: Mood;
  still: boolean;
  large: boolean;
  speaking: boolean;
  mouth: () => { level: number; shape: Shape };
  aim: React.RefObject<Aim>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [flat, goFlat] = useState(false);
  const [ready, setReady] = useState(false);
  const stage = useRef<Stage>(undefined);
  const now = useRef({ mood, still, large, mouth });
  useEffect(() => {
    now.current = { mood, still, large, mouth };
    stage.current?.set({ mood, still, large });
  }, [mood, still, large, mouth]);
  useEffect(() => {
    if (flat) return;
    if (weak()) return goFlat(true);
    const holder = box.current;
    if (!holder) return;
    const controller = new AbortController();
    const { signal } = controller;
    const canvas = document.createElement("canvas");
    holder.append(canvas);
    void import("./stage.mjs")
      .then(({ createStage }) => signal.aborted ? undefined : createStage(canvas, {
        url: "/guide/tavi.vrm", signal, patient: patience(), mouth: () => now.current.mouth(), lost: () => { if (!signal.aborted) goFlat(true); },
      }))
      .then((made) => {
        if (!made || signal.aborted) return;
        stage.current = made;
        made.set(now.current);
        setReady(true);
      })
      .catch(() => { if (!signal.aborted) goFlat(true); });
    let pointer: { x: number; y: number } | undefined;
    const aimNow = () => {
      if (!stage.current || document.hidden) return;
      const own = holder.getBoundingClientRect();
      const target = aim.current.element?.getBoundingClientRect();
      const spot = target ? { x: target.left + target.width / 2, y: target.top + target.height / 2 } : pointer;
      if (!spot) return stage.current.look(0, 0);
      // His eyes are in the upper half of his picture.
      const x = (spot.x - own.left - own.width / 2) / 420, y = (own.top + own.height * 0.4 - spot.y) / 420;
      stage.current.look(x, y, !!target);
    };
    const move = (event: PointerEvent) => { pointer = { x: event.clientX, y: event.clientY }; aimNow(); };
    window.addEventListener("pointermove", move, { passive: true, signal });
    const timer = window.setInterval(aimNow, 250);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      stage.current = undefined;
      setReady(false);
      canvas.remove();
    };
  }, [flat, aim]);
  return (
    <div ref={box} className="tavi-figure" aria-hidden="true" data-kind={flat ? "flat" : ready ? "living" : "coming"} data-mood={mood}>
      {flat && <Suspense fallback={null}><Flat guide={tavi} state={speaking ? "Speaking" : poses[mood]} /></Suspense>}
    </div>
  );
}
