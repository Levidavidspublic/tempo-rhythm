"use client";
import { useEffect, useRef, useState } from "react";
import { paint, widgetLabel, type WidgetData } from "../../../lib/parts/explainers/paint";

export function useStill() {
  const [still, set] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const root = document.documentElement;
    const sync = () => set(mq.matches || root.dataset.still === "true");
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-still"] });
    sync();
    mq.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      mq.removeEventListener("change", sync);
    };
  }, []);
  return still;
}

/** Pass a snapshot from the dashboard. No account or network access here. */
export function Widget({ data, paused = false }: { data: WidgetData; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useStill();
  const elapsed = useRef(0);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let id = 0,
      last = 0;
    function tick(now: number) {
      if (!canvas) return;
      if (last) elapsed.current += (now - last) / 1000;
      last = now;
      paint(canvas, { kind: "widget", data, time: still ? 20 : elapsed.current });
      if (!still && !paused && !document.hidden) id = requestAnimationFrame(tick);
    }
    function resume() {
      cancelAnimationFrame(id);
      last = 0;
      if (!document.hidden) tick(performance.now());
    }
    resume();
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [data, paused, still]);
  return (
    <figure>
      <canvas
        role="img"
        aria-label={widgetLabel(data)}
        width="900"
        height="540"
        ref={ref}
        style={{ width: "100%", display: "block" }}
      />
      <figcaption>{widgetLabel(data)}</figcaption>
    </figure>
  );
}
