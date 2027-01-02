"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "../flow/ui";

function Wren() {
  return (
    <>
      <path d="M37 49l-2 8-5 1m16-9 2 8h6M10 60q31-3 62 0" />
      <g data-pose="" style={{ transformOrigin: "42px 51px" }}>
        <path
          fill="var(--tp-accent-wash)"
          d="M25 35 9 14q-1-3 3-2l18 13C38 5 64 7 63 28q0 26-21 25-16-1-21-19Z"
        />
        <path
          fill="var(--tp-paper)"
          stroke="none"
          d="M60 26q6 23-17 26-10 0-15-9 17 2 18-10 1-7 14-7"
        />
        <path fill="var(--tp-accent)" d="M44 31Q32 24 16 42q22 6 28-11Z" />
        <path stroke="var(--tp-paper)" strokeWidth="1.3" d="m25 40 7-5m0 5 5-4" />
        <path fill="var(--tp-seal)" d="m63 23 10 4-10 3Z" />
        <path d="m41 14-5-6m8 5-1-7" />
        <circle cx="54" cy="22" r="2.6" fill="currentColor" stroke="none" />
        <path stroke="var(--tp-sakura)" strokeWidth="3" d="m49 28 4 1" />
      </g>
    </>
  );
}

function Snail() {
  return (
    <>
      <path d="M7 59q29 2 65-1" />
      <path fill="var(--tp-paper)" d="M9 53q31-4 36-19 4-12 15-10 13 3 6 19-4 12-17 12Z" />
      <path d="m54 24-3-10m11 10 6-12m-12 26q3 4 6 0" />
      <path strokeWidth="5" d="M51 13h.1M68 11h.1" />
      <path strokeWidth="3.5" d="M53 33h.1M64 33h.1" />
      <path stroke="var(--tp-sakura)" strokeWidth="3" d="m49 38 3 1" />
      <g data-pose="" style={{ transformOrigin: "31px 48px" }}>
        <path fill="var(--tp-sakura-chip)" d="M16 48C-1 35 13 9 32 14c17 3 22 26 9 34Z" />
        <path d="M20 46C9 35 19 19 31 22c14 3 10 22-1 20-9-1-7-13 0-12q5 1 1 6" />
        <path
          stroke="var(--tp-seal)"
          d="M19 11q-5 0-8-7 8-1 8 7l4 4q0-8 7-10-1 7-7 10"
          fill="var(--tp-seal)"
        />
      </g>
    </>
  );
}

export function InkFriend({
  kind,
  reducedMotion,
}: {
  kind: "wren" | "snail";
  reducedMotion: boolean;
}) {
  const drawing = useRef<SVGSVGElement>(null);
  const [greeting, setGreeting] = useState(0);
  const restTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(restTimer.current), []);
  const bird = kind === "wren";

  useEffect(() => {
    if (reducedMotion) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const svg = drawing.current;
    const stop = () => {
      for (const animation of svg?.getAnimations({ subtree: true }) ?? []) animation.cancel();
    };
    media.addEventListener("change", stop);
    return () => {
      media.removeEventListener("change", stop);
      stop();
    };
  }, [reducedMotion]);

  function greet() {
    // Give each activation a fresh live-region update, even during a previous bow.
    window.clearTimeout(restTimer.current);
    setGreeting((previous) => previous + 1);
    restTimer.current = window.setTimeout(() => setGreeting(0), 1800);
    const pose = drawing.current?.querySelector("g[data-pose]");
    if (
      !pose ||
      reducedMotion ||
      pose.closest('[data-still="true"]') ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      pose.getAnimations().length
    )
      return;
    pose.animate(
      ["none", bird ? "rotate(13deg)" : "rotate(-16deg)", "none"].map((transform) => ({
        transform,
      })),
      { duration: bird ? 420 : 540, easing: "ease-in-out" }
    );
  }

  return (
    <div className="grid justify-items-center gap-2">
      <Button
        onClick={greet}
        onKeyDown={(event) => {
          if (event.repeat && event.key === "Enter") event.preventDefault();
        }}
      >
        <svg
          ref={drawing}
          aria-hidden="true"
          width="82"
          height="66"
          viewBox="0 0 82 66"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          {bird ? <Wren /> : <Snail />}
        </svg>
        Greet the {kind}
      </Button>
      <output aria-live="polite">
        <span key={greeting}>
          {greeting ? `The ${kind} says hello.` : `The ${kind} is resting.`}
        </span>
      </output>
    </div>
  );
}
