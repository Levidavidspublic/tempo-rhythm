"use client";

import { useEffect, useRef, useState } from "react";
import { createSpeechPlayer, type PlayerOptions } from "./player";

type Props = PlayerOptions & { sentences: readonly string[] };

// Mount per owner/source revision and voice. The parent owns consent and the source.
export function Listen({ sentences, ...options }: Props) {
  if (options.textOnly || !sentences.length) return null;
  return <Control key={JSON.stringify(sentences)} sentences={sentences} {...options} />;
}

function Control({ sentences, ...options }: Props) {
  const player = useRef<ReturnType<typeof createSpeechPlayer> | null>(null);
  const [state, setState] = useState<"playing" | "idle" | "unavailable">("idle");
  useEffect(() => {
    return () => {
      const previous = player.current;
      player.current = null;
      previous?.stop();
    };
  }, []);
  const playing = state === "playing";
  function toggle() {
    if (playing) return player.current?.stop();
    let index = 0;
    const instance = createSpeechPlayer({
      ...options,
      request: (sentence, signal) => options.request(sentence, signal),
      onState(next) {
        if (player.current !== instance) return;
        setState(next);
        options.onState?.(next);
      },
    });
    player.current = instance;
    for (const sentence of sentences) {
      if (index++ >= 30 || !sentence.trim() || sentence.length > 480) {
        instance.stop();
        setState("unavailable");
        break;
      }
      instance.speak(sentence);
    }
  }
  return (
    <>
      <button
        type="button"
        data-slot="listen"
        onClick={toggle}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          background: "var(--tp-accent)",
          color: "var(--tp-on-accent)",
          padding: "0 30px",
          gap: 12,
          border: 0,
          borderRadius: 99,
          minHeight: 60,
          fontFamily: "var(--sans, inherit)",
          fontSize: 20,
          fontStyle: "normal",
          lineHeight: "26px",
          fontWeight: 600,
          outlineOffset: 4,
          boxShadow:
            "inset 0 1px color-mix(in srgb,var(--tp-foam) 48%,transparent),1px 3px 4px var(--close,color-mix(in srgb,var(--tp-shade) 10%,transparent)),4px 14px 28px -8px color-mix(in srgb,var(--tp-shade) 38%,transparent)",
        }}
      >
        <svg
          width="22"
          height="23"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          fill="none"
          aria-hidden="true"
        >
          {playing ? (
            <rect x="5" y="5" width="14" height="14" rx="3" />
          ) : (
            <path d="M5 9.5v5M8.5 7v10M12 4.5v15M15.5 7v10M19 9.5v5" />
          )}
        </svg>
        {playing ? "Stop" : "Listen"}
      </button>
      {state === "unavailable" && (
        <output>Sound is unavailable. You can still read the text.</output>
      )}
    </>
  );
}
