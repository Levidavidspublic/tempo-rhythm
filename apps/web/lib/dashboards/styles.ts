// Only the key travels with a layout. All paint and typography are local.
export const styles = {
  indigo: {
    name: "Indigo print", paper: "#ffffff", wash: "#eaf0fa", ink: "#192548", accent: "#303e91",
    letters: "var(--tp-font-serif)", radius: "1.25rem", line: "2px solid", light: "none",
    texture: "repeating-radial-gradient(ellipse at 100% 150%, transparent 0 7px, var(--wash) 8px 10px)",
    motion: "180ms",
  },
  night: {
    name: "Night city print", paper: "#101830", wash: "#202e50", ink: "#fff6dc", accent: "#83eaff",
    letters: "var(--tp-font-mono)", radius: ".25rem", line: "3px double", light: "0 0 18px #76dafa26",
    texture: "repeating-linear-gradient(90deg, transparent 0 10px, var(--paper) 10px 14px), repeating-linear-gradient(var(--wash) 0 6px, var(--paper) 6px 11px)",
    motion: "240ms",
  },
  ink: {
    name: "Paper and ink", paper: "#fff8e6", wash: "#f4e9cd", ink: "#261f14", accent: "#842a16",
    letters: "var(--tp-font-serif)", radius: "0", line: "5px double", light: "none",
    texture: "repeating-linear-gradient(transparent 0 25px, var(--wash) 25px 26px)",
    motion: "0s",
  },
  clay: {
    name: "Soft clay", paper: "#faeae4", wash: "#f6d2c8", ink: "#40213c", accent: "#752955",
    letters: "var(--tp-font-sans)", radius: "2rem", line: "0 solid",
    light: "inset 3px 4px 8px #ffffff90, 4px 6px 12px #75295527",
    texture: "radial-gradient(ellipse at right top, var(--wash), transparent 55%)",
    motion: "300ms",
  },
  arcade: {
    name: "Arcade pixels", paper: "#170b29", wash: "#32184f", ink: "#fffaff", accent: "#c5ff57",
    letters: "var(--tp-font-mono)", radius: "0", line: "4px dashed", light: "5px 5px var(--accent)",
    texture: "repeating-conic-gradient(var(--wash) 0 25%, transparent 0 50%) 0 0 / 24px 24px",
    motion: "100ms steps(2)",
  },
  plain: {
    name: "Quiet plain", paper: "#ffffff", wash: "#f6f6f6", ink: "#000000", accent: "#000000",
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
