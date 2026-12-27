"use client";

import { type ComponentType, useEffect, useRef, useState } from "react";
import { createSpeechPlayer, type PlayerOptions } from "./player";

export type ListenControl = { playing: boolean; toggle: () => void; unavailable: boolean };
type Props = PlayerOptions & {
  sentences: readonly string[];
  control: ComponentType<ListenControl>;
};

// Mount per owner/source revision and voice. The parent owns consent and the source.
export function Listen({ sentences, ...options }: Props) {
  const session = options.replay?.session;
  const source = options.replay?.source;
  const id = source?.id;
  const revision = source?.revision;
  useEffect(() => {
    if (!session || !id || !revision) return;
    if (options.textOnly) session.forget(id);
    return () => session.forget(id);
  }, [session, id, revision, options.textOnly]);
  if (options.textOnly || !sentences.length) return null;
  return <Control key={JSON.stringify([source, sentences])} sentences={sentences} {...options} />;
}

function Control({ sentences, control: SharedControl, ...options }: Props) {
  const session = options.replay?.session;
  const player = useRef<ReturnType<typeof createSpeechPlayer> | null>(null);
  const [state, setState] = useState<"playing" | "idle" | "unavailable">("idle");
  useEffect(() => {
    if (session) setState("idle");
    return () => {
      const previous = player.current;
      player.current = null;
      previous?.stop();
    };
  }, [session]);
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
  return <SharedControl playing={playing} toggle={toggle} unavailable={state === "unavailable"} />;
}
