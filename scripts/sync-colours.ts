// Run from the repository root. Without --write this is a read-only drift check.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const globals = "apps/web/app/globals.css";
const css = readFileSync(globals, "utf8");
const tokens = /(--tp-([\w-]+):\s*)(#[\da-f]{6}|rgba\([^)]+\));/gi;
const read = (selector: string): Record<string, string> =>
  Object.fromEntries([...css.split(selector)[1]!.split("}")[0]!.matchAll(tokens)].map((m) => [m[2], m[3]]));
const day = read(":root {");
const night = read('[data-theme="dark"] {');
function value(p: Record<string, string>, key: string) {
  if (!p[key]) throw Error("Unknown colour " + key);
  return p[key];
}
const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
function mirror(text: string, p: Record<string, string>) {
  return text.replace(tokens, (_, prefix, key) => prefix + value(p, key) + ";");
}
// Old browser fixtures use v3 font and size definitions. Substitute only the active colours.
export function waveFixtureColours(text: string) {
  const at = text.indexOf('[data-theme="dark"] {');
  if (at < 0) throw Error("Missing dark palette");
  return mirror(text.slice(0, at), day) + mirror(text.slice(at), night);
}
export function syncColours(write = false) {
  const stale: string[] = [];
  function update(file: string, fn: (s: string) => string) {
    const before = readFileSync(file, "utf8");
    const after = fn(before);
    if (before === after) return;
    stale.push(file);
    if (write) writeFileSync(file, after);
  }
  update(globals, (s) =>
    s
      .replace(/:root:not\(\[data-theme\]\) \{[^}]+\}/, (block) => mirror(block, night))
      .replace(
        /(--tp-(day|night)-([\w-]+): )[^;]+;/g,
        (_, prefix, mode, key) => prefix + value(mode === "day" ? day : night, key) + ";",
      )
      .replace(/--tp-empty-art:[^;]*?stroke='rgb\([^)]+\)'/g, (line, index) =>
        line.replace(
          /rgb\([^)]+\)/,
          "rgb(" +
            channels(value(index < s.indexOf('[data-theme="dark"] {') ? day : night, "ink-subtle")).join(
              " ",
            ) +
            ")",
        ),
      ),
  );

  const zen = "docs/design/zen/";
  update(zen + "assets/tokens.css", (s) => {
    const at = s.indexOf('[data-skin="sumi"]');
    return waveFixtureColours(s.slice(0, at)) + s.slice(at);
  });
  for (const path of ["DESIGN.md", "pack/DESIGN.md"])
    update(zen + path, (s) =>
      s
        .replace(/(- `--tp-([\w-]+)` · `)#\w+/g, (_, prefix, key) => prefix + value(day, key))
        .replace(
          /(\| `--tp-([\w-]+)` \| )`#\w+` \| `#\w+`/g,
          (_, prefix, key) => prefix + "`" + value(day, key) + "` | `" + value(night, key) + "`",
        ),
    );
  update("packages/ui/src/theme/tokens.ts", (s) =>
    s.replace(/export const tempoWaveColors(Dark)? = \{[^}]+\}/g, (obj, dark) =>
      obj.replace(
        /((\w+): ")#\w+/g,
        (_m: string, prefix: string, key: string) =>
          prefix +
          value(
            dark ? night : day,
            key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()),
          ),
      ),
    ),
  );
  const art = "apps/web/components/flow/art/";
  function paint(s: string) {
    return s
      .replace(/var\(--tp-([\w-]+), #\w+\)/g, (_, key) => "var(--tp-" + key + ", " + value(day, key) + ")")
      .replace(/(<feColorMatrix[^>]*values=")(?:0 0 0 0 [\d.]+\s+){3}/g, (match, prefix, index, source) => {
        // Only the foam filter lights the paper. Keep every alpha transform byte for byte.
        const light = source.slice(index + match.length).startsWith("0 0 0 0.55 -0.3");
        return (
          prefix +
          channels(value(day, light ? "foam" : "ink"))
            .map((c) => "0 0 0 0 " + (c / 255).toFixed(5) + "  ")
            .join("")
        );
      });
  }
  for (const file of [
    "paper",
    "fibre",
    "logo-a",
    "mascot-steady",
    "mascot-leaning",
    "mascot-resting",
    "tempo-wood",
    "tempo-seal",
    "mountains",
  ]) {
    update(art + file + ".svg", paint);
    if (file.startsWith("mascot") || file === "logo-a") update(zen + "assets/brand/" + file + ".svg", paint);
  }
  for (const platform of ["web", "mobile"])
    for (const page of ["pricing", "coming-soon"])
      update(zen + platform + "/public-" + page + ".html", paint);
  return stale;
}
if (import.meta.main) {
  const write = Bun.argv.includes("--write");
  const stale = syncColours(write);
  // Use the original grayscale ICO on every refresh so repeated runs cannot shift the edges.
  const original = Bun.argv
    .find((arg) => arg.startsWith("--favicon-source="))
    ?.slice("--favicon-source=".length);
  if (original) {
    const convert = (...args: string[]) => execFileSync("convert", args);
    const icon = "apps/web/app/favicon.ico";
    const bytes = convert(
      original,
      "-channel",
      "RGB",
      "+level-colors",
      value(day, "foam") + "," + value(day, "indigo"),
      "+channel",
      "ico:-",
    );
    const alpha = ["-alpha", "extract", "-depth", "8", "gray:-"];
    if (!execFileSync("convert", ["ico:-", ...alpha], { input: bytes }).equals(convert(original, ...alpha)))
      throw Error("Favicon transparency changed");
    if (!bytes.equals(readFileSync(icon))) {
      stale.push(icon);
      if (write) writeFileSync(icon, bytes);
    }
  }
  if (stale.length) console.log(stale.join("\n"));
  if (stale.length && !write) process.exitCode = 1;
}
