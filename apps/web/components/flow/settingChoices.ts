import type { CSSProperties } from "react";
import type { Fields } from "@/lib/insforge/flow/contract";

export type Preferences = Fields["user_preferences"];
export const displaySwitches = [
  ["largerType", "Larger text", "Make the words on each page bigger."],
  ["friendlyLetters", "Reading mode", "Use a reading-friendly font with distinct letters."],
  ["extraSpacing", "Extra spacing", "Leave more room between words and lines."],
  ["lessMotion", "Reduce motion", "Keep transitions and animations still."],
  ["saveSound", "Sound on save", "Play a short tone when Tempo saves a setting."],
] as const;

export function displayChoices(
  prefs: Preferences,
  fallback: {
    theme: NonNullable<Preferences["theme"]>;
    largeText: boolean;
    readingMode: boolean;
    reducedMotion: boolean;
  }
) {
  const reading = prefs.friendlyLetters ?? fallback.readingMode;
  const spaced = prefs.extraSpacing ?? reading;
  return {
    theme: prefs.warmPaper ? ("light" as const) : (prefs.theme ?? fallback.theme),
    largeText: prefs.largerType ?? fallback.largeText,
    readingMode: reading,
    reducedMotion: prefs.lessMotion ?? fallback.reducedMotion,
    style: {
      ...(prefs.warmPaper && { "--tp-ground": "var(--tp-caution-wash)" }),
      ...(reading && {
        "--tp-font-sans": '"OpenDyslexic", "Assistant", system-ui, sans-serif',
        fontFamily: "var(--tp-font-sans)",
      }),
      ...(spaced !== reading &&
        (spaced
          ? { wordSpacing: "0.14em", letterSpacing: "0.02em", lineHeight: 1.9 }
          : { wordSpacing: "normal", letterSpacing: "normal", lineHeight: 1.6 })),
    } as CSSProperties,
  };
}

export function colour(value: string): Preferences {
  if (value === "warm") return { theme: "light", warmPaper: true };
  if (value === "system" || value === "dark" || value === "light")
    return { theme: value, warmPaper: false };
  throw new Error("Unknown colour");
}

export function matches(query: string, ...words: string[]) {
  const text = words.join(" ").toLowerCase();
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((part) => text.includes(part));
}

/** Start the audio context in the user gesture. A blocked sound must never block saving. */
export function prepareSound(enabled: boolean) {
  if (!enabled || typeof AudioContext === "undefined") return;
  try {
    const audio = new AudioContext();
    return (saved: boolean) => {
      if (!saved) return void audio.close().catch(() => {});
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.045, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.13);
      tone.connect(gain).connect(audio.destination);
      tone.onended = () => void audio.close().catch(() => {});
      tone.start();
      tone.stop(audio.currentTime + 0.14);
    };
  } catch {
    return;
  }
}
