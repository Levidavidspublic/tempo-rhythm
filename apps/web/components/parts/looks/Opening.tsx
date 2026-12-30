// Tabs share the last palette to paint before the account request finishes. Never use
// this hint as a preference or carry any account data in it.
const hint = "tempo:looks:opening";

export function rememberPalette(theme: string) {
  try {
    if (theme === "light" || theme === "dark") localStorage.setItem(hint, theme);
    else localStorage.removeItem(hint);
  } catch { /* Storage is optional. */ }
}

export function openingTheme() {
  try {
    const saved = localStorage.getItem(hint);
    if (saved === "light" || saved === "dark") return saved;
  } catch { /* Use the device palette. */ }
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function Opening() {
  return (
    <output
      data-entry-frame=""
      ref={el => { if (el) el.style.colorScheme = openingTheme(); }}
      style={{
        display: "grid",
        placeItems: "center",
        colorScheme: "var(--looks-opening, light dark)",
        background: "light-dark(var(--tp-day-ground), var(--tp-night-ground))",
        color: "light-dark(var(--tp-day-ink), var(--tp-night-ink))",
      }}
    >
      {/* The server fallback may paint before hydration. Only fixed palette names are accepted. */}
      <script>{`try{const t=localStorage.getItem("${hint}");if(t==="light"||t==="dark")document.documentElement.style.setProperty("--looks-opening",t)}catch{}`}</script>
      Opening Tempo…
    </output>
  );
}
