import { stopSpeaking } from "@/components/chat/ReadAloudButton";
import { registerSound } from "../livevoice/output";
import { addressOf, mouthLine, type Recording, type Recordings } from "./recordings";
import recordings from "./recordings.json";

// Plays what was recorded for him, or the voice of a person's own key. Never the device's own voice.
const { files }: Recordings = recordings;
export const recordingOf = (sentence: string): Recording | undefined =>
  Object.hasOwn(files, sentence) ? files[sentence] : undefined;

type Playing = { id: string; text: string; mouth: readonly number[] | null };
let now: Playing | null = null;
// One element for all: a phone that let it play after a tap lets it play again.
let player: HTMLAudioElement | undefined;
const loaded = new Map<string, string>();

export const playing = () => now;
export const recordingPlayer = () => now ? player : undefined;
export const moment = () => ({ time: player?.currentTime ?? 0, paused: player?.paused ?? true });

export function stopPlaying() {
  if (!now) return;
  now = null;
  player?.pause();
}

/** Only one voice at a time. False: the browser did not let it play, or it was stopped before it began. */
export async function play(id: string, text: string, address: string, mouth: readonly number[] | null): Promise<boolean> {
  stopPlaying();
  stopSpeaking();
  const mine: Playing = { id, text, mouth };
  now = mine;
  registerSound(stopPlaying);
  player ??= new Audio();
  const end = () => { if (now === mine) now = null; };
  player.onended = end;
  player.onerror = end;
  player.playbackRate = 1;
  player.src = loaded.get(address) ?? address;
  try {
    await player.play();
    return now === mine;
  } catch {
    end();
    return false;
  }
}
export const playRecording = (id: string, text: string, recording: Recording) =>
  play(id, text, addressOf(recording), mouthLine(recording));

/** When he is opened: all of his sentences, about 400 KB. From then on they play without a connection, until a reload. */
export async function loadRecordings(signal: AbortSignal) {
  for (const recording of Object.values(files)) {
    const address = addressOf(recording);
    if (loaded.has(address)) continue;
    try {
      const response = await fetch(address, { signal });
      if (!response.ok) return;
      loaded.set(address, URL.createObjectURL(await response.blob()));
    } catch {
      return; // The address itself is asked again when he speaks.
    }
  }
}
