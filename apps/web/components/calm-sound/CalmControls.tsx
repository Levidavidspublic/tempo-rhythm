"use client";

import { type ComponentType, useSyncExternalStore } from "react";
import { Field, Select } from "../flow/ui";
import type { Noise } from "./noise";
import type { createCalmSound } from "./sound";

type Props = {
  sound: ReturnType<typeof createCalmSound>;
  Action: ComponentType<{ playing: boolean; toggle: () => void }>;
};

export function CalmControls({ sound, Action }: Props) {
  const state = useSyncExternalStore(sound.subscribe, sound.getSnapshot, sound.getSnapshot);
  if (state.unavailable) return <p role="status">This browser can’t play calm sounds.</p>;
  return (
    <>
      <Select
        label="Sound"
        className="min-h-12 text-base"
        items={{ brown: "Brown noise", pink: "Pink noise", rain: "Rain" }}
        value={state.kind}
        onChange={(event) => sound.choose(event.target.value as Noise)}
      />
      <Field
        type="range"
        label={`Volume ${state.volume}%`}
        className="min-h-12"
        min={0}
        max={100}
        value={state.volume}
        onChange={(event) => sound.setVolume(Number(event.target.value))}
      />
      <Select
        label="Stop after"
        className="min-h-12 text-base"
        items={{ 0: "No timer", 5: "5 minutes", 15: "15 minutes", 25: "25 minutes", 60: "1 hour" }}
        value={String(state.minutes)}
        onChange={(event) => sound.setMinutes(Number(event.target.value))}
      />
      <Action playing={state.playing} toggle={state.playing ? sound.stop : sound.play} />
    </>
  );
}
