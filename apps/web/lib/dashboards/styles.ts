import { tempoWaveColors as day, tempoWaveColorsDark as night } from "@tempo/ui/theme";

// Only the key travels with a layout. All paint and typography are local.
export const styles = {
  indigo: {
    name: "Indigo print", paper: day.paper, wash: day.accentWash, ink: day.ink, accent: day.accent,
    letters: "var(--tp-font-serif)", radius: "1.25rem", line: "2px solid", light: "none",
    texture: "repeating-radial-gradient(ellipse at 100% 150%, transparent 0 7px, var(--wash) 8px 10px)",
    motion: "180ms",
  },
  night: {
    name: "Night city print", paper: night.ground, wash: night.hover, ink: night.ink, accent: night.accent,
    letters: "var(--tp-font-mono)", radius: ".25rem", line: "3px double", light: "0 0 18px color-mix(in srgb, var(--accent) 15%, transparent)",
    texture: "repeating-linear-gradient(90deg, transparent 0 10px, var(--paper) 10px 14px), repeating-linear-gradient(var(--wash) 0 6px, var(--paper) 6px 11px)",
    motion: "240ms",
  },
  ink: {
    name: "Paper and ink", paper: day.ground, wash: day.cautionWash, ink: day.ink, accent: day.caution,
    letters: "var(--tp-font-serif)", radius: "0", line: "5px double", light: "none",
    texture: "repeating-linear-gradient(transparent 0 25px, var(--wash) 25px 26px)",
    motion: "0s",
  },
  clay: {
    name: "Soft clay", paper: day.paper, wash: day.dangerWash, ink: day.ink, accent: day.danger,
    letters: "var(--tp-font-sans)", radius: "2rem", line: "0 solid",
    light: "inset 3px 4px 8px var(--paper), 4px 6px 12px color-mix(in srgb, var(--accent) 15%, transparent)",
    texture: "radial-gradient(ellipse at right top, var(--wash), transparent 55%)",
    motion: "300ms",
  },
  arcade: {
    name: "Arcade pixels", paper: night.sunken, wash: night.dangerWash, ink: day.paper, accent: night.done,
    letters: "var(--tp-font-mono)", radius: "0", line: "4px dashed", light: "5px 5px var(--accent)",
    texture: "repeating-conic-gradient(var(--wash) 0 25%, transparent 0 50%) 0 0 / 24px 24px",
    motion: "100ms steps(2)",
  },
  plain: {
    name: "Quiet plain", paper: day.paper, wash: day.ground, ink: night.sunken, accent: night.sunken,
    letters: "var(--tp-font-sans)", radius: "0", line: "2px solid", light: "none",
    texture: "none", motion: "0s",
  },
} as const;

export function dashboardStyle(board: { style?: unknown }) {
  const key = board.style;
  return typeof key === "string" && Object.hasOwn(styles, key)
    ? styles[key as keyof typeof styles]
    : styles.indigo;
}
